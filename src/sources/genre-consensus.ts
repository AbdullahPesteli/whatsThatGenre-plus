import { canonicalGenreNames } from "./deezer-genre-names";
import { genreKey, isBroadGenre } from "./family-evidence";

/**
 * 2.91 — which genre a row is *titled* by.
 *
 * The live defect (Jack, 2.90.0, «Roosevelt – Moving On»): the TÜR row was
 * titled «Ambient · iTunes etiketi». iTunes Search really does answer
 * `Roosevelt | Moving On | Ambient` — for the *first* record it returns; the
 * same search also carries the same recording as «Electronic»
 * (`qa/genre-291/fixtures/roosevelt-moving-on.json`, captured 2026-12-10).
 * Deezer says Electronic, MusicBrainz's identity tags say synth-pop. The row
 * honoured whichever provider the ladder happened to finish first, so the same
 * track was titled «Electronic · Deezer etiketi», then «Downtempo ·
 * MusicBrainz etiketi», then «Ambient · iTunes etiketi» — three openings, three
 * titles, none of them a decision.
 *
 * This module is the decision, and it is pure: names in, a title out. It never
 * asks who answered first. Each provider casts one vote (its own label list,
 * normalized through `canonicalGenreNames` and folded into a *family* by
 * `genreFamily`), and the title is the family with the most distinct providers
 * behind it. A family only one provider names can be a chip — it cannot be the
 * title when another family has two providers behind it.
 *
 * Turning a fine label into a family is the same question the TÜR column
 * already asks (`family-evidence.ts`: `isBroadGenre` / `isProviderBucket`): a
 * provider shelf («Electronic», «Hip-Hop/Rap», «Downtempo») *is* a family, an
 * unknown name is its own family (never merged on a guess), and the fine names
 * the providers and the artist's MusicBrainz identity use are folded into the
 * family they belong to. «Ambient» is deliberately *not* folded into Electronic:
 * an ambient record's own row must stay «Ambient».
 */

/**
 * Bumped when the rule changes: a cached decision of another revision is dropped.
 * 2 — decisions now carry per-name provenance (`nameProviders`), so a chip's
 * badge and the TÜR column's seed can tell which provider said *that* name.
 * A 2.91 record has the title right but no provenance; re-deciding is cheaper
 * than reading a name's provider off the title's.
 * 3 — 2.94: a decision says whether it is `settled`, and a single provider's
 * title is never a decision. The live 2.93 record for «Roosevelt – Moving On»
 * was exactly a one-provider decision («Ambient · iTunes») stored for 7 days,
 * so every revision-2 record must be re-decided rather than trusted.
 * 4 — 2.95: an *unsettled* opening is remembered for an hour (so the next two
 * openings of the same recording do not re-run the whole vote), the vote waits
 * for each provider's arrival instead of for all of them, and an identity-less
 * recording votes too. Re-deciding every revision-3 record is the point: the
 * 2.94 row could only ever be one 8 s vote.
 */
export const CONSENSUS_REVISION = 4;
export const CONSENSUS_KEY = "wtg:genre-consensus:v1";
export const CONSENSUS_TTL_MS = 7 * 864e5;
const CONSENSUS_LIMIT = 200;

export type ConsensusScope = "track" | "artist";

/** One provider's answer. `artist` = the artist's own identity (MB tags, 2.85/2.88). */
export type ConsensusVote = {
  provider: string;
  scope: ConsensusScope;
  genres: readonly string[];
};

export type ConsensusDecision = {
  /** The row's title. */
  title: string;
  /** The family key the title belongs to. */
  bucket: string;
  /** How many distinct providers back the title's family (1..n). */
  support: number;
  /** Providers behind the title, in the fixed order of `PROVIDER_ORDER`. */
  sources: string[];
  /** Every name the row may draw as a chip, title first. */
  order: string[];
  /**
   * Names a single provider gave while a better-attested family existed: they
   * stay chips, they never become the title.
   */
  minority: string[];
  /**
   * 2.93 — every name's own providers, keyed by `genreKey(name)`, in the fixed
   * provider order. The title's providers are `sources`; a name that only one
   * provider gave carries only that provider, which is how a chip's badge and
   * the TÜR column's seed stop borrowing the title's provenance. Live defect
   * this answers: the «Ambient» chip was drawn with the *title's* badge
   * («Deezer + MusicBrainz») and fed the ambient fine page that nobody voted for.
   */
  nameProviders: Record<string, string[]>;
  /** 2.94 — distinct providers that named any known genre. */
  voters: number;
  /**
   * 2.94 — is this a *decision* or one provider talking alone?
   *
   * The live defect (Jack, 2.93): the row closed on iTunes' «Ambient» while
   * Deezer and MusicBrainz were still on the wire, and nothing recomputed the
   * choice when they answered. A family one provider names, with no second
   * voice behind it, is evidence — a chip — and never the row's title, whether
   * or not the others ever answer. Only a family two providers (or a provider
   * plus the artist's own identity evidence) name is `settled`.
   */
  settled: boolean;
};

type Family = { label: string; names: readonly string[] };

/**
 * Fine genre → the family it belongs to. Deliberately conservative: a name that
 * is not listed stays its own family (a wrong merge costs more than a missed
 * one), and «ambient» is its own family even though it sits under the same
 * umbrella as electronic music.
 */
const FAMILIES: readonly Family[] = [
  {
    label: "Ambient",
    names: [
      "ambient",
      "ambient music",
      "ambient dub",
      "dark ambient",
      "drone",
      "drone ambient",
      "drone music",
      "field recording",
      "lowercase",
      "new age",
      "soundscape",
      "space music",
    ],
  },
  {
    label: "Electronic",
    names: [
      "electronic",
      "electronica",
      "electro",
      "electrofox",
      "idm",
      "intelligent dance music",
      "glitch",
      "wonky",
      "abstract beats",
      "indietronica",
      "jazztronica",
      "synth-pop",
      "synth pop",
      "synthwave",
      "nu-disco",
      "nu disco",
      "disco",
      "italo disco",
      "downtempo",
      "trip hop",
      "big beat",
      "breakbeat",
      "chillout",
      "balearic",
      "house",
      "deep house",
      "tech house",
      "progressive house",
      "chicago house",
      "acid house",
      "electro house",
      "garage house",
      "filter house",
      "techno",
      "minimal techno",
      "dub techno",
      "hardcore techno",
      "ambient techno",
      "trance",
      "progressive trance",
      "psytrance",
      "drum and bass",
      "jungle",
      "dubstep",
      "garage",
      "uk garage",
      "future bass",
      "hardstyle",
    ],
  },
  {
    label: "Hip-Hop/Rap",
    names: [
      "hip hop",
      "hip hop rap",
      "rap",
      "jazz rap",
      "instrumental hip hop",
      "abstract hip hop",
      "alternative hip hop",
      "boom bap",
      "underground boom bap",
      "drumless hip hop",
      "trap",
      "drill",
      "grime",
      "gangsta rap",
      "gangster rap",
      "hardcore hip hop",
      "east coast hip hop",
      "west coast hip hop",
      "queens hip hop",
      "southern hip hop",
      "upstate ny rap",
      "pop rap",
      "conscious hip hop",
      "g-funk",
      "g funk",
    ],
  },
  {
    label: "Jazz",
    names: [
      "jazz",
      "acid jazz",
      "nu jazz",
      "future jazz",
      "smooth jazz",
      "modal jazz",
      "jazz fusion",
      "hard bop",
      "bebop",
      "cool jazz",
      "free jazz",
      "spiritual jazz",
      "jazz funk",
      "jazz-funk",
      "swing",
      "vocal jazz",
    ],
  },
  {
    label: "Pop",
    names: [
      "pop",
      "dance-pop",
      "dance pop",
      "alt-pop",
      "indie pop",
      "dream pop",
      "electropop",
      "art pop",
      "k-pop",
      "chamber pop",
      "bedroom pop",
      "baroque pop",
      "city pop",
      "j-pop",
      "hyperpop",
      "power pop",
      "turkish pop",
    ],
  },
  {
    label: "Rock",
    names: [
      "rock",
      "indie rock",
      "alternative rock",
      "alt-rock",
      "psychedelic rock",
      "punk",
      "pop punk",
      "post-punk",
      "shoegaze",
      "garage rock",
      "hard rock",
      "folk rock",
      "blues rock",
      "math rock",
      "post-rock",
      "grunge",
      "emo",
      "noise rock",
      "art rock",
      "krautrock",
      "stoner rock",
    ],
  },
  {
    label: "R&B/Soul",
    names: [
      "r&b",
      "r&b/soul",
      "soul",
      "neo soul",
      "neo-soul",
      "motown",
      "contemporary r&b",
      "quiet storm",
      "indie soul",
      "blue-eyed soul",
    ],
  },
  {
    label: "Folk",
    names: [
      "folk",
      "indie folk",
      "singer-songwriter",
      "americana",
      "bluegrass",
      "acoustic",
    ],
  },
  { label: "Funk", names: ["funk", "p-funk", "afrobeat"] },
  {
    label: "Metal",
    names: [
      "metal",
      "heavy metal",
      "black metal",
      "death metal",
      "doom metal",
      "thrash metal",
    ],
  },
  {
    label: "Classical",
    names: [
      "classical",
      "modern classical",
      "contemporary classical",
      "orchestral",
    ],
  },
  {
    label: "Reggae",
    names: ["reggae", "dub", "dancehall", "ska", "roots reggae", "rocksteady"],
  },
  { label: "Blues", names: ["blues", "chicago blues", "delta blues"] },
  { label: "Country", names: ["country", "country pop", "outlaw country"] },
  {
    label: "Latin",
    names: [
      "latin",
      "latin music",
      "salsa",
      "bossa nova",
      "cumbia",
      "reggaeton",
    ],
  },
  {
    label: "World",
    names: ["world", "afro", "afro soul", "celtic", "flamenco"],
  },
  {
    label: "Soundtrack",
    names: [
      "soundtrack",
      "film/games",
      "films/games",
      "score",
      "video game music",
    ],
  },
];

const FAMILY_BY_KEY = new Map<string, Family>();
for (const family of FAMILIES)
  for (const name of family.names) FAMILY_BY_KEY.set(genreKey(name), family);

/**
 * Shelf names that are the same family however the provider spells them:
 * Deezer says «Rap/Hip Hop», iTunes «Hip-Hop/Rap», Spotify «Hip Hop» — one row,
 * one family. (`canonicalGenreNames` already lands most of these on one
 * spelling; this is the key they all fold to.)
 */
const SHELF_KEYS = new Map<string, string>([
  ["electronic", "electronic"],
  // «Electronica» and «Electronic» are one family however the provider spells it.
  ["electronica", "electronic"],
  ["hip hop", "hip-hop-rap"],
  ["rap", "hip-hop-rap"],
  ["hip hop rap", "hip-hop-rap"],
  ["hip hop/rap", "hip-hop-rap"],
  ["r&b", "r&b-soul"],
  ["soul", "r&b-soul"],
  ["r&b/soul", "r&b-soul"],
  ["dance", "dance"],
  ["alternative", "alternative"],
  ["soundtrack", "soundtrack"],
  ["film/games", "soundtrack"],
  ["films/games", "soundtrack"],
]);

/**
 * The fixed provider order. A decision may not depend on who answered first —
 * the ladder's timings change from opening to opening — so every tie is broken
 * here, and this list is the only place the order is written down.
 */
export const PROVIDER_ORDER = [
  "manual",
  "local",
  "Apple Music",
  "album",
  "artist",
  "Deezer",
  "deezer-album",
  "deezer-artist",
  "MusicBrainz",
  "Discogs",
] as const;

const providerRank = (provider: string) => {
  const at = (PROVIDER_ORDER as readonly string[]).indexOf(provider);
  return at < 0 ? PROVIDER_ORDER.length : at;
};

/** A name's family: the bucket key and the label the row may show for it. */
export function genreFamily(
  name: string,
): { key: string; label: string } | undefined {
  const canonical = canonicalGenreNames([name])[0] ?? String(name ?? "").trim();
  const key = genreKey(canonical);
  if (!key) return undefined;
  const shelf = SHELF_KEYS.get(key);
  if (shelf) return { key: shelf, label: canonical };
  // A provider shelf or a measured-wide name is a family of its own: the row it
  // draws is the shelf's own list, so it is not a sub-label of something finer.
  if (isBroadGenre(canonical)) return { key, label: canonical };
  const family = FAMILY_BY_KEY.get(key);
  if (family) return { key: familyKey(family.label), label: family.label };
  return { key, label: canonical };
}

/** A family's bucket key must equal the key its shelf spelling gets, or one family splits in two. */
function familyKey(label: string): string {
  const key = genreKey(label);
  return SHELF_KEYS.get(key) ?? key;
}

/**
 * Is this name a genre the rule knows — a shelf the providers use or a name the
 * family table adopts? MusicBrainz tags carry places and moods alongside genres
 * («japan», «favourite»); those are evidence of nothing and never become a chip.
 */
export function isKnownGenre(name: string): boolean {
  const canonical = canonicalGenreNames([name])[0] ?? String(name ?? "").trim();
  const key = genreKey(canonical);
  if (!key) return false;
  return (
    SHELF_KEYS.has(key) || isBroadGenre(canonical) || FAMILY_BY_KEY.has(key)
  );
}

type NameTally = {
  name: string;
  providers: Set<string>;
  rank: number;
  /** Named by a provider about the recording itself (not only by the artist's identity). */
  track: boolean;
};
type Bucket = {
  key: string;
  label: string;
  providers: Set<string>;
  artistProviders: Set<string>;
  names: Map<string, NameTally>;
};

function tally(votes: readonly ConsensusVote[]): {
  buckets: Bucket[];
  voters: number;
} {
  const buckets = new Map<string, Bucket>();
  const seenProviders = new Set<string>();
  for (const vote of votes) {
    const provider = String(vote?.provider ?? "").trim();
    if (!provider || seenProviders.has(provider)) continue;
    const genres = canonicalGenreNames(
      (vote.genres ?? []).filter(
        (name): name is string =>
          typeof name === "string" && Boolean(name.trim()),
      ),
    );
    if (!genres.length) continue;
    seenProviders.add(provider);
    for (const name of genres) {
      const family = genreFamily(name);
      if (!family) continue;
      const bucket =
        buckets.get(family.key) ??
        ({
          key: family.key,
          label: family.label,
          providers: new Set<string>(),
          artistProviders: new Set<string>(),
          names: new Map<string, NameTally>(),
        } as Bucket);
      bucket.providers.add(provider);
      if (vote.scope === "artist") bucket.artistProviders.add(provider);
      const nameKey = genreKey(name);
      const entry = bucket.names.get(nameKey);
      if (entry) {
        entry.providers.add(provider);
        if (vote.scope !== "artist") entry.track = true;
      } else
        bucket.names.set(nameKey, {
          name,
          providers: new Set([provider]),
          rank: providerRank(provider),
          track: vote.scope !== "artist",
        });
      buckets.set(family.key, bucket);
    }
  }
  return { buckets: [...buckets.values()], voters: seenProviders.size };
}

const byLabel = (a: Bucket, b: Bucket) => a.label.localeCompare(b.label);
const bestRank = (bucket: Bucket) =>
  Math.min(...[...bucket.providers].map(providerRank));

/** Buckets in decision order: providers first, then artist evidence, then the fixed order. */
function rankedBuckets(buckets: Bucket[]): Bucket[] {
  return [...buckets].sort(
    (a, b) =>
      b.providers.size - a.providers.size ||
      Number(b.artistProviders.size > 0) - Number(a.artistProviders.size > 0) ||
      bestRank(a) - bestRank(b) ||
      byLabel(a, b),
  );
}

/** The name a bucket is titled by: shared first, then the best provider's own, then the family label. */
function titleName(bucket: Bucket): string {
  const shared = [...bucket.names.values()]
    .filter((entry) => entry.providers.size >= 2)
    .sort(
      (a, b) =>
        b.providers.size - a.providers.size ||
        a.rank - b.rank ||
        (a.name < b.name ? -1 : 1),
    )[0];
  if (shared) return shared.name;
  const own = [...bucket.names.values()].sort(
    (a, b) => a.rank - b.rank || (a.name < b.name ? -1 : 1),
  )[0];
  return own?.name ?? bucket.label;
}

/**
 * The decision. Returns `undefined` only when nothing was voted at all.
 *
 * Order-independence is the contract: the same set of provider answers, in any
 * order, produces the same title, the same sources and the same chip order.
 *
 * 2.94 — the title is computed the same way, but the caller may only *draw* it
 * when `settled` is true. The live 2.93 defect was a caller that treated any
 * answer as a decision: iTunes' lone «Ambient», drawn a quarter of a second
 * before Deezer and MusicBrainz could speak.
 */
export function consensusGenre(
  votes: readonly ConsensusVote[],
): ConsensusDecision | undefined {
  const { buckets: all, voters } = tally(votes);
  const buckets = rankedBuckets(all);
  if (!buckets.length) return undefined;
  const winner = buckets[0];
  return buildDecision(buckets, winner, voters, titleName(winner));
}

/**
 * 2.94 — the widest safe bucket, for an opening that never settled.
 *
 * The rule (Jack): if the budget runs out and still only one provider has
 * spoken, the row falls to «the widest safe bucket» — a *shelf* name the
 * providers themselves use as a class word («Electronic», «Hip-Hop/Rap»,
 * «Downtempo») — or to nothing at all. It never falls to a fine name one
 * provider invented: a lone «Ambient» is exactly the title the live row must
 * not show, and `isBroadGenre` is the one measure of «widest» the row already
 * owns (2.84/2.89). The returned decision is *not* settled: it may be drawn as
 * a temporary line, it is never stored as the row's decision.
 */
export function widestSafeGenre(
  votes: readonly ConsensusVote[],
): ConsensusDecision | undefined {
  const { buckets: all, voters } = tally(votes);
  const ranked = rankedBuckets(all);
  if (!ranked.length) return undefined;
  const winner = ranked.find((bucket) => isBroadGenre(bucket.label));
  // No broad family was named: there is no safe line to draw. «Ambient» is one
  // of these — a family whose own row must stay narrow, never a fallback.
  if (!winner) return undefined;
  return buildDecision(ranked, winner, voters, winner.label);
}

function buildDecision(
  buckets: Bucket[],
  winner: Bucket,
  voters: number,
  title: string,
): ConsensusDecision {
  const sources = [...winner.providers].sort(
    (a, b) => providerRank(a) - providerRank(b) || (a < b ? -1 : 1),
  );
  const order: string[] = [];
  const seen = new Set<string>();
  const push = (name: string) => {
    const key = genreKey(name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    order.push(name);
  };
  push(title);
  const byRank = (a: NameTally, b: NameTally) =>
    b.providers.size - a.providers.size ||
    a.rank - b.rank ||
    (a.name < b.name ? -1 : 1);
  // The chips are what the providers said about the *recording*, in decision
  // order; the artist's own tags only join the row when they are what the title
  // rests on (otherwise they flood it with a dozen labels nobody asked for).
  for (const bucket of buckets)
    for (const entry of [...bucket.names.values()]
      .filter((entry) => entry.track)
      .sort(byRank))
      push(entry.name);
  for (const entry of [...winner.names.values()].sort(byRank)) push(entry.name);
  const minority = buckets
    .filter(
      (bucket) =>
        bucket !== winner && bucket.providers.size < winner.providers.size,
    )
    .flatMap((bucket) => [...bucket.names.values()].map((entry) => entry.name));
  // 2.93 — a name's providers travel with the name, not with the title.
  const nameProviders: Record<string, string[]> = {};
  for (const bucket of buckets)
    for (const entry of bucket.names.values()) {
      const key = genreKey(entry.name);
      if (!key) continue;
      nameProviders[key] = [...entry.providers].sort(
        (a, b) => providerRank(a) - providerRank(b) || (a < b ? -1 : 1),
      );
    }
  return {
    title,
    bucket: winner.key,
    support: winner.providers.size,
    sources,
    order,
    minority,
    nameProviders,
    voters,
    // 2.94 — two providers behind the title is the bar. One is a chip.
    settled: winner.providers.size >= 2,
  };
}

/* ------------------------------------------------------------------ */
/* The decision survives the next opening (stability, not luck)        */
/* ------------------------------------------------------------------ */

type ConsensusRecord = {
  revision: number;
  at: number;
  until: number;
  decision: ConsensusDecision;
};

export const consensusStorageKey = (artist: string, title: string) =>
  `${CONSENSUS_KEY}:${genreKey(artist)}|${genreKey(title)}`;

type Store = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  /** Present in the browser's localStorage; a short-lived record is then really deleted. */
  removeItem?(key: string): void;
};

/**
 * A decision is reused until it expires. New evidence may only *strengthen* it
 * (more providers behind the title); a provider that timed out on this opening
 * can never silently downgrade a row that was already decided on more evidence
 * — that is exactly how the 2.90 defect read a poisoned record for 30 days, so
 * the rule is "never fewer providers than the record", not "whatever the
 * network answered today".
 *
 * 2.94 — an *unsettled* record is not a decision and is never read back: the
 * live 2.93 row stored iTunes' lone «Ambient» here and served it for a week.
 */
export function readConsensusDecision(
  storage: Store | undefined,
  artist: string,
  title: string,
  now: number,
): ConsensusDecision | undefined {
  if (!storage || !genreKey(artist) || !genreKey(title)) return undefined;
  try {
    const parsed = JSON.parse(
      storage.getItem(consensusStorageKey(artist, title)) ?? "null",
    ) as ConsensusRecord | null;
    if (
      !parsed ||
      parsed.revision !== CONSENSUS_REVISION ||
      !(parsed.until > now) ||
      !parsed.decision ||
      parsed.decision.settled !== true ||
      typeof parsed.decision.title !== "string" ||
      !parsed.decision.title.trim() ||
      !Array.isArray(parsed.decision.order)
    )
      return undefined;
    return parsed.decision;
  } catch {
    return undefined;
  }
}

export function writeConsensusDecision(
  storage: Store | undefined,
  artist: string,
  title: string,
  decision: ConsensusDecision,
  now: number,
): void {
  if (!storage || !genreKey(artist) || !genreKey(title)) return;
  // One provider's answer is a chip, not a decision: nothing to remember.
  if (!decision.settled) return;
  const key = consensusStorageKey(artist, title);
  const record: ConsensusRecord = {
    revision: CONSENSUS_REVISION,
    at: now,
    until: now + CONSENSUS_TTL_MS,
    decision,
  };
  try {
    const index = JSON.parse(storage.getItem(CONSENSUS_KEY) ?? "[]") as unknown;
    const keys = Array.isArray(index)
      ? index.filter(
          (entry): entry is string =>
            typeof entry === "string" && entry !== key,
        )
      : [];
    keys.push(key);
    for (const expired of keys.slice(
      0,
      Math.max(0, keys.length - CONSENSUS_LIMIT),
    ))
      storage.setItem(expired, "");
    storage.setItem(key, JSON.stringify(record));
    storage.setItem(
      CONSENSUS_KEY,
      JSON.stringify(keys.slice(-CONSENSUS_LIMIT)),
    );
    /**
     * 2.96 — the record is a decision now: drop any short-lived record that
     * pointed at the same recording (the empty answer and the safe bucket), and
     * keep the decision's key out of the temporary directory so the eviction
     * policy can never collect it.
     */
    unregisterProvisional(storage, key);
    forgetEmptyConsensus(storage, artist, title);
  } catch {
    /* storage is optional */
  }
}

/**
 * 2.95 — how long an *unsettled* opening is remembered.
 *
 * Live defect (#3/#5, qa/genre-294): a recording whose vote never settles (one
 * provider is silent) is not written down, so every opening of that recording
 * ran the whole vote again — 5–6 requests and 4–8 s, every time. One hour is
 * the compromise: the user does not pay the vote twice in a session, and a
 * provider that comes back tomorrow is still asked again.
 */
export const CONSENSUS_PROVISIONAL_TTL_MS = 3600e3;

/**
 * 2.96 — how long an opening that produced *nothing* is remembered.
 *
 * Hakem #4: the 2.95 record only covers openings that found a safe bucket. A
 * recording whose sources are all silent (the row keeps its skeleton) still ran
 * the whole 3-request vote on every opening — measured on base `d44371c`:
 * two openings, 3/3 requests, both empty. A short negative record answers the
 * second opening without the wire; 15 minutes is short enough that a provider
 * that comes back is asked again the same evening.
 */
export const CONSENSUS_EMPTY_TTL_MS = 15 * 60e3;

/**
 * 2.96 — the directory of the short-lived records (hakem #5).
 *
 * `writeProvisionalDecision` wrote its record under the decision's own key and
 * never registered it anywhere, so 230 synthetic openings left 230 keys behind
 * and nothing could ever collect them. Every temporary record now goes through
 * this directory: bounded at `PROVISIONAL_LIMIT`, the oldest evicted first, and
 * an expired record is deleted by the read that refuses it. Only keys this
 * extension wrote and recorded here are ever removed — `clear()` is never
 * called and no key outside `wtg:` is touched.
 */
export const PROVISIONAL_INDEX_KEY = "wtg:genre-consensus:v1:provisional";
export const PROVISIONAL_LIMIT = 200;

/** A record that is not a decision: no title, no provenance, only a lifetime. */
type TemporaryRecord = { revision: number; at: number; until: number };

/** The directory's own list of keys — only keys this extension registered. */
const provisionalDirectory = (storage: Store): string[] => {
  try {
    const parsed = JSON.parse(storage.getItem(PROVISIONAL_INDEX_KEY) ?? "[]");
    return Array.isArray(parsed)
      ? parsed.filter(
          (entry): entry is string =>
            typeof entry === "string" && entry.startsWith(`${CONSENSUS_KEY}:`),
        )
      : [];
  } catch {
    return [];
  }
};

const saveProvisionalDirectory = (storage: Store, keys: string[]): void => {
  try {
    storage.setItem(
      PROVISIONAL_INDEX_KEY,
      JSON.stringify(keys.slice(-PROVISIONAL_LIMIT)),
    );
  } catch {
    /* storage is optional */
  }
};

/** Keep `key` out of the short-lived directory (it is a decision now). */
const unregisterProvisional = (storage: Store, key: string): void => {
  const keys = provisionalDirectory(storage);
  if (!keys.includes(key)) return;
  saveProvisionalDirectory(
    storage,
    keys.filter((entry) => entry !== key),
  );
};

/**
 * Register a short-lived key and keep the directory bounded: the oldest key is
 * evicted first, and only keys the directory itself lists are ever removed
 * (`clear()` is never called).
 */
function registerTemporary(storage: Store, key: string): void {
  try {
    const keys = provisionalDirectory(storage).filter((entry) => entry !== key);
    keys.push(key);
    for (const evicted of keys.slice(
      0,
      Math.max(0, keys.length - PROVISIONAL_LIMIT),
    )) {
      if (storage.removeItem) storage.removeItem(evicted);
      else storage.setItem(evicted, "");
    }
    saveProvisionalDirectory(storage, keys);
  } catch {
    /* storage is optional */
  }
}

/** Register and write a short-lived record (the negative answer). */
function writeTemporaryRecord(
  storage: Store,
  key: string,
  record: TemporaryRecord,
): void {
  try {
    registerTemporary(storage, key);
    storage.setItem(key, JSON.stringify(record));
  } catch {
    /* storage is optional */
  }
}

/** Delete a short-lived record this extension wrote, and forget its key. */
function dropTemporaryRecord(storage: Store, key: string): void {
  try {
    if (storage.removeItem) storage.removeItem(key);
    else storage.setItem(key, "");
    saveProvisionalDirectory(
      storage,
      provisionalDirectory(storage).filter((entry) => entry !== key),
    );
  } catch {
    /* storage is optional */
  }
}

/**
 * The remembered *unsettled* opening: the widest safe bucket the last cold vote
 * could draw, never a decision. It is stored under the decision's own key (a
 * `settled` record wins the read) with a short life, so the next openings of
 * the same recording answer without the network.
 */
export function readProvisionalDecision(
  storage: Store | undefined,
  artist: string,
  title: string,
  now: number,
): ConsensusDecision | undefined {
  if (!storage || !genreKey(artist) || !genreKey(title)) return undefined;
  const key = consensusStorageKey(artist, title);
  try {
    const parsed = JSON.parse(
      storage.getItem(key) ?? "null",
    ) as ConsensusRecord | null;
    if (
      parsed &&
      parsed.revision === CONSENSUS_REVISION &&
      parsed.until > now &&
      parsed.decision &&
      parsed.decision.settled === false &&
      typeof parsed.decision.title === "string" &&
      parsed.decision.title.trim() &&
      Array.isArray(parsed.decision.order)
    )
      return parsed.decision;
    /**
     * 2.96 — an expired temporary record is deleted by the read that refuses
     * it (hakem #5: it stayed in storage forever). A live *settled* record is
     * never touched: it is this decision's own key.
     */
    const settled =
      parsed?.decision?.settled === true && (parsed?.until ?? 0) > now;
    if (parsed && !settled) dropTemporaryRecord(storage, key);
    return undefined;
  } catch {
    return undefined;
  }
}

export function writeProvisionalDecision(
  storage: Store | undefined,
  artist: string,
  title: string,
  decision: ConsensusDecision,
  now: number,
): void {
  if (!storage || !genreKey(artist) || !genreKey(title)) return;
  // A settled decision is the record; an unsettled one never overwrites it.
  if (decision.settled) return;
  try {
    const key = consensusStorageKey(artist, title);
    const settled = JSON.parse(
      storage.getItem(key) ?? "null",
    ) as ConsensusRecord | null;
    if (settled?.decision?.settled === true && settled.until > now) return;
    // The key is short-lived until a settled decision replaces it.
    registerTemporary(storage, key);
    const record: ConsensusRecord = {
      revision: CONSENSUS_REVISION,
      at: now,
      until: now + CONSENSUS_PROVISIONAL_TTL_MS,
      decision,
    };
    storage.setItem(key, JSON.stringify(record));
    forgetEmptyConsensus(storage, artist, title);
  } catch {
    /* storage is optional */
  }
}

/* --- 2.96: an opening that produced nothing is remembered briefly -------- */

export const consensusEmptyKey = (artist: string, title: string) =>
  `${CONSENSUS_KEY}:empty:${genreKey(artist)}|${genreKey(title)}`;

/**
 * Hakem #4: with no safe bucket at all the 2.95 record had nothing to write,
 * so the whole 3-request vote ran again on the next opening. This is the short
 * negative answer — «this recording produced nothing a minute ago» — and the
 * caller skips the vote for `CONSENSUS_EMPTY_TTL_MS`. `force` always votes.
 */
export function readEmptyConsensus(
  storage: Store | undefined,
  artist: string,
  title: string,
  now: number,
): boolean {
  if (!storage || !genreKey(artist) || !genreKey(title)) return false;
  const key = consensusEmptyKey(artist, title);
  try {
    const parsed = JSON.parse(
      storage.getItem(key) ?? "null",
    ) as TemporaryRecord | null;
    if (parsed && parsed.revision === CONSENSUS_REVISION && parsed.until > now)
      return true;
    if (parsed) dropTemporaryRecord(storage, key);
    return false;
  } catch {
    dropTemporaryRecord(storage, key);
    return false;
  }
}

export function writeEmptyConsensus(
  storage: Store | undefined,
  artist: string,
  title: string,
  now: number,
): void {
  if (!storage || !genreKey(artist) || !genreKey(title)) return;
  writeTemporaryRecord(storage, consensusEmptyKey(artist, title), {
    revision: CONSENSUS_REVISION,
    at: now,
    until: now + CONSENSUS_EMPTY_TTL_MS,
  });
}

export function forgetEmptyConsensus(
  storage: Store | undefined,
  artist: string,
  title: string,
): void {
  if (!storage || !genreKey(artist) || !genreKey(title)) return;
  dropTemporaryRecord(storage, consensusEmptyKey(artist, title));
}

/**
 * The one rule the caller applies when both a cached and a fresh decision exist:
 * keep the record unless this opening proved the title on more providers.
 */
export function keepConsensus(
  cached: ConsensusDecision | undefined,
  fresh: ConsensusDecision | undefined,
): ConsensusDecision | undefined {
  if (!cached) return fresh;
  if (!fresh) return cached;
  return fresh.support > cached.support ? fresh : cached;
}
/* --- end of the decision code (DECISION_SCOPE's last marker) --- */
