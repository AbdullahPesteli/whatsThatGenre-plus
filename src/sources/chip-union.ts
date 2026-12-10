import {
  normalizeText,
  refineTrackGenre,
  refreshTrackGenre,
  deezerTrackOpinion,
  rememberTrackGenre,
  sourceAllowed,
  type GenreResult,
  type LookupDeps,
  type TrackQuery,
} from "../utils";
import { canonicalGenreNames } from "./deezer-genre-names";
import { genreKey } from "./family-evidence";
import { isOnline } from "./resilience";
import { createWireLedger, noteWireSkip } from "./wire-verdict";
import {
  queuedJson,
  readSeedTags,
  seedArtistIdentity,
  writeSeedTags,
} from "./genre-info";
import { mbArtistDetailUrl, parseArtistTags } from "./artist-identity";
import {
  consensusGenre,
  isKnownGenre,
  keepConsensus,
  readConsensusDecision,
  readProvisionalDecision,
  widestSafeGenre,
  writeConsensusDecision,
  writeProvisionalDecision,
  type ConsensusDecision,
  type ConsensusVote,
} from "./genre-consensus";

export type ChipEvidence = { name: string; result: GenreResult };

/**
 * 2.93 — a row decided by consensus carries what each *name* was backed by, not
 * only what the title was. `GenreResult` stays the wire shape (it is what the
 * track cache stores); this is the same object with the provenance attached.
 */
export type ConsensusGenreResult = GenreResult & {
  nameProviders?: Record<string, string[]>;
  /**
   * 2.94 — drawn before the vote settled: the widest safe bucket, not a
   * decision. Never written to the track or the consensus store.
   */
  provisional?: true;
};
type ChipTrack = TrackQuery & { albumUri?: string };
const rendition =
  /\b(?:dj mix(?:ed)?|continuous mix|live at|live from|recorded live)\b|(?:[([{]|\s[-–—]\s)\s*(?:live\b|remix\b|acoustic\b|demo\b)/i;

/** Session-only presentation evidence; never write sibling genres into a track cache. */
export function createChipUnion() {
  const groups = new Map<string, Map<string, GenreResult>>();
  return (track: ChipTrack, result: GenreResult): ChipEvidence[] => {
    const own = result.genres.map((name) => ({ name, result }));
    if (
      !track.artistId ||
      !/^[A-Za-z0-9]{22}$/.test(track.artistId) ||
      !track.albumUri ||
      !/^spotify:album:[A-Za-z0-9]{22}$/.test(track.albumUri) ||
      !track.uri ||
      !/^spotify:track:[A-Za-z0-9]{22}$/.test(track.uri) ||
      !track.album.trim() ||
      !track.title.trim() ||
      rendition.test(track.album) ||
      rendition.test(track.title)
    )
      return own;
    const key = `${track.artistId}/${track.albumUri}`;
    const group = groups.get(key);
    if (
      result.source === "manual" ||
      result.source === "local" ||
      result.confidence < 0.85
    ) {
      group?.delete(track.uri);
      return own;
    }
    if (!group && groups.size >= 64) groups.delete(groups.keys().next().value!);
    const entries = group ?? new Map<string, GenreResult>();
    groups.delete(key);
    groups.set(key, entries);
    entries.delete(track.uri);
    if (entries.size >= 100) entries.delete(entries.keys().next().value!);
    entries.set(track.uri, result);
    const chips = new Map(own.map((chip) => [normalizeText(chip.name), chip]));
    for (const evidence of entries.values()) {
      for (const name of evidence.genres) {
        const label = normalizeText(name);
        if (label && !chips.has(label))
          chips.set(label, { name, result: evidence });
      }
    }
    return [...chips.values()];
  };
}

export const ARTIST_GENRES_KEY = "wtg:artist-genres:v1";
const artistTtl = 7 * 86400000;
const artistLimit = 64;
const trackLimit = 24;
const trackUri = /^spotify:track:[A-Za-z0-9]{22}$/;
const automatic = new Set<string>([
  "Discogs",
  "MusicBrainz",
  "Apple Music",
  "Deezer",
  "deezer-album",
  "deezer-artist",
  "album",
  "artist",
]);
const explicitRendition =
  /\b(?:remix(?:ed)?|dj mix(?:ed)?|continuous mix|live (?:at|from|version)|recorded live)\b|(?:[([{]|\s[-–—]\s)[^\])}]*\blive\b(?=\s*(?:[\])}]|$))/i;
export const isChipRendition = (track: TrackQuery) =>
  [track.title, track.album].some(
    (value) => rendition.test(value) || explicitRendition.test(value),
  );

function artistKey(track: TrackQuery) {
  if (
    !track.artistId ||
    !/^[A-Za-z0-9]{22}$/.test(track.artistId) ||
    !track.uri ||
    !trackUri.test(track.uri) ||
    !track.title.trim() ||
    isChipRendition(track)
  )
    return;
  return { id: track.artistId, uri: track.uri };
}

type ArtistDeps = Pick<LookupDeps, "storage" | "now">;
type Observation = { at: number; result: GenreResult };
type ArtistStore = Map<string, Map<string, Observation>>;

function shareable(result: GenreResult) {
  return (
    automatic.has(result.source) &&
    Number.isFinite(result.confidence) &&
    result.confidence >= 0.85 &&
    result.confidence <= 1 &&
    Array.isArray(result.genres) &&
    result.genres.length > 0 &&
    result.genres.length <= 32 &&
    result.genres.every(
      (name) => typeof name === "string" && name.length <= 120,
    ) &&
    (result.corroboratedBy === undefined ||
      (Array.isArray(result.corroboratedBy) &&
        result.corroboratedBy.length <= 8 &&
        result.corroboratedBy.every((source) => automatic.has(source))))
  );
}

function readArtistStore(
  storage: ArtistDeps["storage"],
  now: number,
): ArtistStore {
  const artists: ArtistStore = new Map();
  try {
    const parsed = JSON.parse(storage?.getItem(ARTIST_GENRES_KEY) ?? "null");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return artists;
    for (const [id, rows] of Object.entries(parsed).slice(-artistLimit)) {
      if (
        !/^[A-Za-z0-9]{22}$/.test(id) ||
        !rows ||
        typeof rows !== "object" ||
        Array.isArray(rows)
      )
        continue;
      const tracks = new Map<string, Observation>();
      for (const [uri, row] of Object.entries(
        rows as Record<string, Observation>,
      ).slice(-trackLimit)) {
        if (
          trackUri.test(uri) &&
          row &&
          Number.isFinite(row.at) &&
          row.at <= now &&
          now - row.at < artistTtl &&
          row.result &&
          shareable(row.result)
        )
          tracks.set(uri, row);
      }
      if (tracks.size) artists.set(id, tracks);
    }
  } catch {}
  return artists;
}

/** Counts observed recordings, not the artist’s entire catalog. */
export function artistGenreObservations(id: string, deps: ArtistDeps) {
  const tracks = readArtistStore(deps.storage, (deps.now ?? Date.now)()).get(
    id,
  );
  const counts = new Map<string, number>();
  for (const { result } of tracks?.values() ?? []) {
    for (const name of new Set(canonicalGenreNames(result.genres)))
      counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

/**
 * 2.93 — the first paint's chips: the artist's other recordings only.
 *
 * Nothing has been asked about those yet, so they are evidence (they were the
 * 2.88 sibling path's whole point); this recording's own stored record *has*
 * been asked, and one provider answered — it waits for the vote.
 */
export function siblingChips(
  track: TrackQuery,
  deps: ArtistDeps,
  observedAt?: number,
): ChipEvidence[] {
  return artistChips(track, undefined, deps, observedAt, { ownRecord: false });
}

/**
 * 2.93 — this recording's own stored record, and nothing else.
 *
 * Read only to keep it *out* of the seed before a decision exists: it is the
 * single provider's ladder answer (the live row's iTunes «Ambient»).
 */
export function ownRecordChips(
  track: TrackQuery,
  deps: ArtistDeps,
): ChipEvidence[] {
  const key = artistKey(track);
  if (!key || !deps.storage) return [];
  const tracks = readArtistStore(deps.storage, (deps.now ?? Date.now)()).get(
    key.id,
  );
  const observed = tracks?.get(key.uri);
  if (!observed) return [];
  return observed.result.genres.map((name) => ({
    name,
    result: observed.result,
  }));
}

/** The fast lookup path only applies when a different recording supplied evidence. */
export function hasArtistSiblingEvidence(track: TrackQuery, deps: ArtistDeps) {
  const key = artistKey(track);
  if (!key) return false;
  const tracks = readArtistStore(deps.storage, (deps.now ?? Date.now)()).get(
    key.id,
  );
  return Boolean(tracks && [...tracks.keys()].some((uri) => uri !== key.uri));
}

/** Merge for display only; sibling evidence never becomes a track-cache result. */
export function artistChips(
  track: TrackQuery,
  result: GenreResult | undefined,
  deps: ArtistDeps,
  observedAt?: number,
  options?: {
    /**
     * 2.93 — `false` reads the artist's *other* recordings only. The first paint
     * uses it: this recording's own stored record is one provider's ladder
     * answer, and before the vote it is not a title.
     */
    ownRecord?: boolean;
  },
): ChipEvidence[] {
  const ownRecord = options?.ownRecord !== false;
  const own = result?.genres.map((name) => ({ name, result })) ?? [];
  const key = artistKey(track);
  if (!key || !deps.storage) return own;
  const now = (deps.now ?? Date.now)();
  const artists = readArtistStore(deps.storage, now);
  const tracks = artists.get(key.id) ?? new Map<string, Observation>();
  const exclusive = result?.source === "manual" || result?.source === "local";
  const previous = tracks.get(key.uri);
  const fresh =
    observedAt !== undefined &&
    observedAt <= now &&
    now - observedAt < artistTtl &&
    (!previous || observedAt >= previous.at);
  const observed =
    result && shareable(result) ? canonicalGenreNames(result.genres) : [];
  if ((exclusive && previous) || (fresh && observed.length)) {
    tracks.delete(key.uri);
    if (!exclusive && result && observedAt !== undefined) {
      tracks.set(key.uri, {
        at: observedAt,
        result: {
          genres: observed,
          source: result.source,
          confidence: result.confidence,
          corroboratedBy: result.corroboratedBy,
        },
      });
    }
    if (tracks.size > trackLimit) tracks.delete(tracks.keys().next().value!);
    artists.delete(key.id);
    if (tracks.size) artists.set(key.id, tracks);
    if (artists.size > artistLimit)
      artists.delete(artists.keys().next().value!);
    try {
      deps.storage.setItem(
        ARTIST_GENRES_KEY,
        JSON.stringify(
          Object.fromEntries(
            [...artists].map(([id, evidence]) => [
              id,
              Object.fromEntries(evidence),
            ]),
          ),
        ),
      );
    } catch {}
  }
  if (exclusive || (!tracks.size && !own.length)) return own;
  const chips = new Map<string, ChipEvidence>();
  const add = (evidence: GenreResult) => {
    for (const name of canonicalGenreNames(evidence.genres)) {
      const label = normalizeText(name);
      if (label && !chips.has(label))
        chips.set(label, { name, result: evidence });
    }
  };
  // A background refinement may be newer than the separate track cache.
  if (
    ownRecord &&
    previous &&
    observedAt !== undefined &&
    previous.at > observedAt
  )
    add(previous.result);
  else if (result) add(result);
  for (const [uriKey, { result: evidence }] of tracks) {
    // 2.93 — this recording's own stored record is what the *ladder* answered
    // for it last time (one provider, no vote). Before the row has an answer it
    // is not a title: the live Roosevelt opening drew it («Ambient») with the
    // decision's source line under it. `ownRecord: false` (the first paint)
    // keeps the artist's *other* recordings, which nothing has asked about yet.
    if (!ownRecord && uriKey === key.uri) continue;
    add(evidence);
  }
  return [...chips.values()];
}

/**
 * 2.94 — the hard budget: after this the row stops waiting.
 *
 * The live defect (Jack, 2.93 row, installed `72d525a`): the consensus closed
 * after a 2.5 s soft window with whoever had answered — iTunes, at 50 ms — and
 * the Deezer and MusicBrainz answers that arrived at three and five seconds
 * changed nothing: the row stayed «Ambient · iTunes etiketi», its TÜR column
 * drew the ambient fine page, and the one-provider decision was written down
 * for a week. 2.95 removed the soft window altogether: the widest safe bucket
 * is drawn the moment one provider names it, and the wait ends at the arrival
 * that settles the vote, never later than this budget.
 */
const CONSENSUS_HARD_MS = 8000;

/** 2.94 — the row may be drawn before the vote settles, never with a lone fine title. */
export type ConsensusHooks = {
  onProvisional?: (result: GenreResult) => void;
};

/**
 * 2.91 — the title is a decision, not a race.
 *
 * `refreshTrackGenre` stops at the first provider that answers, which is the
 * right shape for "what is this track" but the wrong shape for "what is this
 * row called": the same recording is «Ambient» to the first iTunes entry and
 * «Electronic» to the second, and which one a reader sees used to depend on
 * latency. Here the row is decided by `consensusGenre` over every provider
 * answer the client can get without going broke:
 *
 *   - the ladder's own answer (`track` scope),
 *   - Deezer's answer when the ladder never asked it (`track` scope),
 *   - the playing artist's MusicBrainz identity tags, via 2.85/2.88's cached
 *     path (`artist` scope — this is what carries Roosevelt to synth-pop).
 *
 * One extra provider answer can be three reads; the artist's identity and tags
 * are cached for 30 days under the same keys the TÜR column writes. A cached
 * decision only gives way to a decision proved on *more* providers
 * (`keepConsensus`), so a provider that times out on today's opening can never
 * re-shuffle tomorrow's title.
 *
 * 2.94 — three changes, all of them the live defect:
 *
 *   1. **A settled record answers immediately.** Re-deciding it buys nothing.
 *   2. **The vote is not closed early.** A decision only counts when two
 *      providers back it (`settled`); a single voice keeps the row waiting to
 *      the hard budget instead of being written down as a title.
 *   3. **Late answers re-decide.** Each arrival after the soft window recomputes
 *      the decision and repaints through `onProvisional` (title, source line and
 *      — via the caller's paint — the TÜR column's seed together), so «Ambient»
 *      can never be an intermediate frame and «Electronic» can still arrive at
 *      second five.
 *
 * 2.95 — the four P2s of the 2.94 review:
 *
 *   1. **Every arrival wakes the wait.** The 2.94 loop raced `Promise.all` (all
 *      providers) against a sleep, so a provider landing at 3.5 s drew nothing
 *      until the 8 s budget expired (qa/genre-294: a single frame at 8057 ms).
 *      The safe bucket is now drawn the moment it exists and a settling answer
 *      ends the wait at its own arrival.
 *   2. **An identity-less recording votes too.** The early return on a missing
 *      22-char `artistId` (a local file: `app.tsx` writes `""`) kept 2.93's
 *      defect intact for exactly those rows — «Ambient · iTunes» with no vote.
 *      Deezer and MusicBrainz are asked by name when there is no Spotify id.
 *   3. **The MB reads are queued.** They go through `genre-info.ts`'s per-host
 *      queue (1 s/host, 429 backoff) instead of the raw fetch.
 *   4. **One vote per recording, remembered for an hour.** The row, the first
 *      paint and the background refinement all ask the same question; the vote
 *      is shared in flight and an unsettled answer is kept for
 *      `CONSENSUS_PROVISIONAL_TTL_MS` instead of being re-run on every opening.
 */
export async function consensusLookup(
  track: TrackQuery,
  primary: GenreResult | undefined,
  deps: LookupDeps,
  hooks?: ConsensusHooks,
): Promise<GenreResult | undefined> {
  if (!primary || !primary.genres?.length) return primary;
  if (primary.source === "manual" || primary.source === "local") return primary;
  // 2.95 — an identity-less recording (a local file) is still a recording. What
  // is required is a name to ask about and a title to key the record by.
  if (!track.artist?.trim() || !track.title?.trim()) return primary;
  /**
   * 2.97.1 — the vote writes the same short negative record the ladder writes,
   * so it obeys the same rule: only providers that really answered count as
   * silence. A caller that arrives without a ledger (the background refinement)
   * gets its own (hakem 2.97 #4b).
   */
  const wire = deps.wire ?? createWireLedger();
  const scoped: LookupDeps = deps.wire ? deps : { ...deps, wire };
  const now = (deps.now ?? Date.now)();
  const cached = readConsensusDecision(
    deps.storage,
    track.artist,
    track.title,
    now,
  );
  // 2.94 — a settled decision is the answer; the wire may not hold the row for
  // a vote that was already counted.
  if (cached) {
    const result: ConsensusGenreResult = consensusResultOf(
      cached,
      primary.confidence,
    );
    if (!result.source) result.source = primary.source;
    return result;
  }
  // 2.95 — the same recording was voted on within the hour and never settled:
  // draw the safe bucket it reached instead of buying the whole vote again.
  // An explicit refresh (`force`) is the user asking for a new answer, so it
  // always votes.
  const remembered = deps.force
    ? undefined
    : readProvisionalDecision(deps.storage, track.artist, track.title, now);
  if (remembered) return provisionalResult(remembered, primary);
  /**
   * 2.97.4 — 2.96/2.97 answered an opening of such a recording from a short
   * negative record («it produced nothing a minute ago») instead of voting.
   * The record is gone (Jack's closure decision, see `consensusEmptyKey`): the
   * vote runs again, and a row that has no genre is simply asked again.
   */
  /**
   * 2.95 — in-flight dedupe: the row, its first paint and the background
   * refinement all ask about the same recording on the same opening. One vote
   * answers them all; the second caller joins the first one's promise instead of
   * casting its own.
   */
  const key = `${genreKey(track.artist)}|${genreKey(track.title)}`;
  const running = inflightVotes.get(key);
  if (running) return running;
  const task = decideConsensus(track, primary, scoped, hooks, now).finally(
    () => {
      if (inflightVotes.get(key) === task) inflightVotes.delete(key);
    },
  );
  inflightVotes.set(key, task);
  return task;
}

/** One vote per recording in flight (2.95). */
const inflightVotes = new Map<string, Promise<GenreResult | undefined>>();

/** A safe bucket drawn before the vote settled — never a decision (2.94). */
function provisionalResult(
  decision: ConsensusDecision,
  primary: GenreResult,
): ConsensusGenreResult {
  const result = consensusResultOf(
    decision,
    primary.confidence,
  ) as ConsensusGenreResult;
  result.provisional = true;
  if (!result.source) result.source = primary.source;
  return result;
}

async function decideConsensus(
  track: TrackQuery,
  primary: GenreResult,
  deps: LookupDeps,
  hooks: ConsensusHooks | undefined,
  now: number,
): Promise<GenreResult | undefined> {
  /**
   * 2.97.3 — one ledger per vote: the same one the caller's ladder used when it
   * handed its deps over (`consensusLookup`), so the vote's own requests and the
   * ladder's requests add up to ONE search-level decision.
   */
  const wire = deps.wire ?? createWireLedger();
  const signal =
    typeof AbortSignal.timeout === "function"
      ? deps.signal
        ? AbortSignal.any([deps.signal, AbortSignal.timeout(CONSENSUS_HARD_MS)])
        : AbortSignal.timeout(CONSENSUS_HARD_MS)
      : deps.signal;
  const gather = { ...deps, signal, wire };
  /** `album` and `artist` are iTunes' own album/artist rungs (see `sourceMark`). */
  const voteProvider = (source: string) =>
    source === "album" || source === "artist" ? "Apple Music" : source;
  const votes: ConsensusVote[] = [
    {
      provider: voteProvider(primary.source),
      scope: "track",
      genres: primary.genres,
    },
  ];
  const askDeezer =
    voteProvider(primary.source) !== "Deezer" &&
    primary.source !== "deezer-album" &&
    primary.source !== "deezer-artist";
  const deezer = askDeezer
    ? deezerTrackOpinion(track, gather).catch(() => undefined)
    : Promise.resolve(undefined);
  const tags = (async () => {
    if (!(deps.isOnline ?? isOnline)()) return [];
    if (!sourceAllowed(deps.storage, "MusicBrainz", now)) {
      // 2.97.1 — an open breaker is not «MusicBrainz knows no genre».
      noteWireSkip(wire, "MusicBrainz");
      return [];
    }
    const request = async (url: string) => {
      try {
        // 2.95 — the column's own per-host queue (1 s / host, 429 backoff),
        // not the raw fetch: a cold opening made three MB reads here *next to*
        // the ladder's and the column's, all inside the same second.
        const reply = await queuedJson(url, signal, gather.fetch, gather.wire);
        return reply ?? undefined;
      } catch {
        return undefined;
      }
    };
    /**
     * The artist's own labels — the 2.85/2.88 identity path, minus the
     * column's fine-genre filter: the vote needs what the artist *is* named,
     * not the two pages the TÜR ladder would draw from it. Both reads are
     * cached for 30 days by the same keys the column uses, so a seed the
     * column already resolved costs no request here.
     */
    try {
      const identity = await seedArtistIdentity(
        track.artist,
        track.artistId,
        request,
      );
      if (!identity) return [];
      const cachedTags = readSeedTags(deps.storage, identity.mbid, now);
      const tags =
        cachedTags ??
        parseArtistTags(await request(mbArtistDetailUrl(identity.mbid)));
      if (!cachedTags) writeSeedTags(deps.storage, identity.mbid, tags, now);
      return tags.filter((name) => isKnownGenre(name));
    } catch {
      return [];
    }
  })();
  // Each provider's answer joins the vote the moment it lands: that is what
  // makes a late arrival able to change the row instead of arriving too late.
  let arrived = 0;
  /**
   * 2.95 — every arrival wakes the wait (live defect #1). The 2.94 loop raced
   * `Promise.all` against a sleep: `all` only resolves when *every* provider is
   * in, so a provider that never answers held the safe frame back to the 8 s
   * budget («Deezer 3,5 s, MB asılı» → a single frame at 8057 ms). Each arrival
   * now resolves whatever waits, so the loop re-decides at the moment the answer
   * exists.
   */
  const wakeups = new Set<() => void>();
  const waitForArrival = (ms: number) =>
    new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        wakeups.delete(finish);
        resolve();
      };
      const timer = setTimeout(finish, Math.max(0, ms));
      wakeups.add(finish);
    });
  const arrivals = [
    deezer.then((answer) => {
      if (answer?.genres?.length)
        votes.push({
          provider: voteProvider(answer.source),
          scope: "track",
          genres: answer.genres,
        });
    }),
    tags.then((names) => {
      if (names.length)
        votes.push({ provider: "MusicBrainz", scope: "artist", genres: names });
    }),
  ].map((pending) =>
    pending
      .catch(() => undefined)
      .then(() => {
        arrived++;
        for (const wake of [...wakeups]) wake();
      }),
  );
  let emitted = "";
  const emit = (result: ConsensusGenreResult | undefined) => {
    if (!result || !hooks?.onProvisional) return;
    const signature = JSON.stringify([
      result.genres,
      result.source,
      result.corroboratedBy,
    ]);
    if (signature === emitted) return;
    emitted = signature;
    hooks.onProvisional(result);
  };
  /** 2.94/2.95 — the widest safe bucket, drawn the moment it exists. */
  let safe: ConsensusDecision | undefined;
  const drawSafe = () => {
    const next = widestSafeGenre(votes);
    if (!next) return;
    safe = next;
    emit(provisionalResult(next, primary));
  };
  const startedAt = Date.now();
  const deadline = startedAt + CONSENSUS_HARD_MS;
  let fresh = consensusGenre(votes);
  // Still one voice: draw the widest safe bucket (never a lone fine name) and
  // let every further answer re-decide it until the hard budget runs out.
  while (!fresh?.settled && arrived < arrivals.length) {
    drawSafe();
    const left = deadline - Date.now();
    if (left <= 0) break;
    await waitForArrival(left);
    fresh = consensusGenre(votes);
  }
  if (!fresh?.settled) drawSafe();
  const decision = fresh?.settled ? keepConsensus(undefined, fresh) : undefined;
  if (!decision) {
    // No decision and no safe bucket: the row keeps its skeleton. A lone
    // provider's fine name («Ambient») is a chip, never a title.
    if (!safe) {
      /**
       * 2.97.4 — 2.96 wrote the empty opening into a short negative record here
       * and the next opening was answered from it (hakem #4). The record is
       * removed: the referee's four rounds showed that no rule could tell «the
       * recording has no genre» from «this search did not finish», and a wrong
       * record left the row blank for 15 minutes. The next opening votes again
       * and, if the wire still knows nothing, costs the same few requests.
       */
      return undefined;
    }
    // 2.95 — remember the settled-as-possible bucket for an hour: the next
    // openings of this recording draw it instead of voting again (#3/#5).
    writeProvisionalDecision(
      deps.storage,
      track.artist,
      track.title,
      safe,
      now,
    );
    return provisionalResult(safe, primary);
  }
  writeConsensusDecision(
    deps.storage,
    track.artist,
    track.title,
    decision,
    now,
  );
  // One shape for a decided row: the helper, so the first paint from the cache
  // and the network answer cannot drift (title, sources and per-name provenance).
  const result: ConsensusGenreResult = consensusResultOf(
    decision,
    primary.confidence,
  );
  if (!result.source) result.source = primary.source;
  // The next opening reads this record instead of re-deciding; `consensusLookup`
  // still refuses to downgrade it.
  rememberTrackGenre(track, result, deps);
  return result;
}

/**
 * 2.93 — FIRST PAINT: what may be drawn before the vote is in.
 *
 * The live defect (Jack, 2.93): the cold opening painted the track cache's
 * single-provider record — iTunes' «Ambient» — as the row's title, and the
 * «Deezer + MusicBrainz» source line arrived with the decision a moment later.
 * A title drawn from one provider's record is a race result, not a decision, so
 * the row now paints *nothing* until either
 *
 *   - the decision is already cached (`readConsensusDecision`), in which case it
 *     is drawn on the first frame, title and source line together, or
 *   - the decision arrives (`lookupChipGenre` → `consensusLookup`).
 *
 * A saved record backed by two providers is itself a decision-shaped answer and
 * may paint; the host's own offline dictionary (`local`) is not a provider race
 * and paints as it always did. `manual` is applied by the caller.
 */
export function firstPaintGenre(input: {
  storage?: LookupDeps["storage"];
  artist: string;
  title: string;
  now?: number;
  /** The track cache's record for this recording, if any. */
  saved?: GenreResult;
  /** The host's own dictionary answer (offline preview), if any. */
  local?: GenreResult;
}): GenreResult | undefined {
  const now = input.now ?? Date.now();
  const decided = readConsensusDecision(
    input.storage,
    input.artist,
    input.title,
    now,
  );
  if (decided)
    return consensusResultOf(
      decided,
      Number.isFinite(input.saved?.confidence)
        ? (input.saved as GenreResult).confidence
        : 0.9,
    );
  const saved = input.saved as ConsensusGenreResult | undefined;
  // A record that carries both corroboration and per-name provenance is a
  // decision already (written by 2.93's row); anything older — the single
  // provider's title, or a 2.91 record that cannot say which provider named
  // which chip — waits for the vote instead of being drawn as the title.
  // 2.94 — a `provisional` record is a safe bucket drawn mid-vote, never a title.
  if (
    saved &&
    !saved.provisional &&
    (saved.corroboratedBy?.length ?? 0) > 0 &&
    saved.nameProviders &&
    Object.keys(saved.nameProviders).length
  )
    return saved;
  return input.local;
}

/** A cached decision as the row's result: the same shape `consensusLookup` returns. */
export function consensusResultOf(
  decision: ConsensusDecision,
  confidence = 0.9,
): ConsensusGenreResult {
  const [winner, ...rest] = decision.sources;
  return {
    genres: [...decision.order],
    source: (providerWord(winner) as GenreResult["source"]) ?? "Discogs",
    confidence,
    ...(rest.length
      ? { corroboratedBy: rest.map((source) => providerWord(source)) }
      : {}),
    nameProviders: Object.fromEntries(
      Object.entries(decision.nameProviders ?? {}).map(([key, providers]) => [
        key,
        providers.map((source) => providerWord(source)),
      ]),
    ),
  };
}

/**
 * A provider's word for the badge: the rung a name was reached through is not a
 * provider («album» and «artist» are iTunes, `deezer-*` are Deezer).
 */
export function providerWord(source: string): string {
  if (source === "album" || source === "artist") return "Apple Music";
  if (source === "deezer-album" || source === "deezer-artist") return "Deezer";
  return source;
}

/** Providers whose answer is a vote; anything else (host metadata) is not. */
const VOTING_PROVIDERS = new Set([
  "Apple Music",
  "Deezer",
  "MusicBrainz",
  "Discogs",
  "album",
  "artist",
  "deezer-album",
  "deezer-artist",
]);

/**
 * 2.93 — each chip's badge tells *its own* provider.
 *
 * `artistChips` hands every name the row's single result, so a chip the title
 * did not rest on was drawn with the title's badge: the live row showed
 * «Ambient · Deezer + MusicBrainz etiketi» while neither of those two providers
 * had said «Ambient» — only iTunes had. The decision's `nameProviders` is the
 * fix: a chip keeps its own provider (and its own corroboration), the title
 * keeps the providers it was decided on.
 */
export function provenanceChips(
  chips: readonly ChipEvidence[],
  result: GenreResult | undefined,
): ChipEvidence[] {
  const providers = (result as ConsensusGenreResult | undefined)?.nameProviders;
  if (!providers) return [...chips];
  // The title keeps the decision's own source line: the providers that back the
  // *family* are what the line under the title says («Deezer + MusicBrainz»).
  const titleKey = genreKey(result?.genres?.[0] ?? "");
  return chips.map((chip) => {
    const key = genreKey(chip.name);
    const own = providers[key];
    if (!own?.length || key === titleKey) return chip;
    const [head, ...rest] = own;
    const next: GenreResult = {
      ...chip.result,
      source: head as GenreResult["source"],
    };
    if (rest.length) next.corroboratedBy = [...rest];
    else delete next.corroboratedBy;
    return { name: chip.name, result: next };
  });
}

/**
 * 2.93 — the TÜR column's seed: the names the row's own decision backs.
 *
 * Live defect: the seed carried iTunes' lone «Ambient», the column picked the
 * `ambient` fine page, and the row's related genres became Drone / Sound Art /
 * Compositional Ambient. A name only one provider gave, while the title rests on
 * another family, is a chip — never a seed. Host metadata is not a vote and is
 * kept; if the decision backs no name at all the full list is returned (an
 * empty seed would be worse than a broad one).
 */
export function seedGenreNames(
  entries: readonly { name: string; source: string }[],
  row: GenreResult | undefined,
  options?: {
    /**
     * 2.93 — names from *this recording's own* stored record. Before a decision
     * exists they are exactly what the row refused to draw, so they are not a
     * seed either (the live path: Ambient → the `ambient` fine page → Drone).
     */
    stale?: readonly string[];
  },
): string[] {
  const names = entries.map((entry) => entry.name);
  if (!entries.length) return [];
  const stale = new Set((options?.stale ?? []).map(genreKey));
  const live = (entry: { name: string }) => !stale.has(genreKey(entry.name));
  if (!row) {
    const kept = entries.filter(live);
    return [
      ...new Set((kept.length ? kept : entries).map((entry) => entry.name)),
    ];
  }
  const backed = new Set([
    providerWord(row.source),
    ...(row.corroboratedBy ?? []).map((source) => providerWord(source)),
  ]);
  const kept = entries.filter(
    (entry) =>
      live(entry) &&
      (!VOTING_PROVIDERS.has(entry.source) ||
        backed.has(providerWord(entry.source))),
  );
  if (!kept.length) return [...new Set(names)];
  return [...new Set(kept.map((entry) => entry.name))];
}

/** Cold and explicit retries retain the full ladder; warm siblings probe only the recording. */
export async function lookupChipGenre(
  track: TrackQuery,
  deps: LookupDeps,
  hooks?: ConsensusHooks,
) {
  /**
   * 2.97.1 — this tournament asks ONE ledger what the wire did: «answered and
   * had nothing» is a fact about the recording, «cancelled / refused / timed
   * out / never asked» is a fact about this attempt (hakem 2.97 #4b). The
   * ledger travels with the spawned deps so every rung — ladder, vote, queued
   * MusicBrainz reads — books its outcome in the same place.
   */
  const wire = deps.wire ?? createWireLedger();
  const scoped: LookupDeps = deps.wire ? deps : { ...deps, wire };
  /**
   * 2.97.4 — 2.97 answered a recording whose whole ladder came back with
   * nothing WITHOUT the wire on the next opening, from a 15-minute negative
   * record. The record is removed (Jack's closure decision, hakem 2.97.3): the
   * ladder came back empty for «no genre», for a skipped track, for a 503 then
   * a 404 and for a 404 then a 408 alike, so the record could not be told apart
   * from a wrong one — and a wrong one kept the row blank. The next opening
   * asks again; `force` is the user asking again either way.
   */
  /**
   * 2.97.1 — the recording-only sibling probe asks MusicBrainz alone, so a
   * silent answer there says nothing about the other providers: it is not a
   * full sweep of the search.
   */
  const siblingOnly = !deps.force && hasArtistSiblingEvidence(track, deps);
  const result = siblingOnly
    ? await refineTrackGenre(track, undefined, scoped, true)
    : await refreshTrackGenre(track, scoped);
  if (!deps.consensus) return result;
  return consensusLookup(track, result, scoped, hooks).catch(() => result);
}

/* --- end of the full-entry ladder (2.97 scope marker) --- */
