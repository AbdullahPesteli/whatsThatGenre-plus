import {
  abortable,
  pause as sleep,
  diagnose,
  errorCode,
  isOnline,
  retryDelay,
  sourceBudget,
} from "./resilience";
import { resolveLang } from "../settings/store";
import { camelize } from "../utils";
import { genreTrName } from "./genre-tr-names";
import { awaitMbStart } from "./mb-gate";
import {
  createWireLedger,
  noteWireComplete,
  noteWireIncomplete,
  type WireLedger,
} from "./wire-verdict";
import {
  FINE_FROM,
  FINE_REPEAT_FROM,
  bucketlessFamilyArtists,
  fineGenreCandidates,
  genreKey,
  isBroadGenre,
  isCompilationArtist,
  isUmbrellaGenre,
  measuredBreadth,
  neighbourEvidence,
  orderSeedTags,
  rankFamilyArtists,
  type SeedNeighbour,
} from "./family-evidence";
import {
  foldName,
  MBID_CACHE_PREFIX,
  mbidCacheKey,
  mbArtistDetailUrl,
  mbArtistSearchUrl,
  mbUrlRelationUrl,
  parseArtistSearch,
  parseArtistTags,
  parseUrlRelationArtists,
  readCachedIdentity,
  spotifyArtistUrl,
  writeCachedIdentity,
} from "./artist-identity";
import genreSeed from "../data/genres.json";

const seedByName = new Map<string, string>();
for (const row of genreSeed) {
  const note = row.oneLiner.trim();
  if (note && !/^(?:kaynak|source)\s*:\s*musicbrainz$/i.test(note)) {
    seedByName.set(row.genre.trim().toLowerCase(), note);
  }
}

const seedAliases = new Map([
  ["house", "house music"],
  ["ambient", "ambient music"],
  ["progressive trance", "trance music"],
  ["acid", "acid house"],
]);

// Hardcore Hip-Hop is not in the canonical seed.
const localNotes = new Map([
  [
    "hardcore hip-hop",
    "Agresif vokal, sert vuruşlar ve tavizsiz sözleri öne çıkaran hip hop tarzı.",
  ],
]);

export function seedNoteFor(lang: Lang, name: string): string | undefined {
  if (lang !== "tr") return undefined;
  const key = name.trim().toLowerCase();
  return (
    seedByName.get(key) ??
    seedByName.get(seedAliases.get(key) ?? key) ??
    localNotes.get(key)
  );
}

export type Lang = "tr" | "en";
export type GenreInfoSource =
  "wikipedia" | "wikidata" | "musicalyst" | "musicbrainz";
export type GenreInfo = {
  query: string;
  lang: Lang;
  descLang: Lang | null;
  /**
   * The language of the description text itself, never null and never a guess:
   * a Turkish UI that has to show an English definition says so, so the row can
   * carry a small "EN" tag. `descLang` cannot answer this — a Turkish short
   * description prefixed to an English paragraph makes `descLang` "tr" while the
   * paragraph a reader actually reads is English.
   */
  definitionLang: Lang;
  fallbackNote: boolean;
  title: string | null;
  description: string | null;
  descSource: GenreInfoSource | null;
  descUrl: string | null;
  related: { name: string; wikidataId?: string }[];
  artists: { name: string; spotifyId?: string; image?: string }[];
  /**
   * Where the representative artists came from (2.84). `fine` = the seed's own
   * non-umbrella genre page on the mirror, `bucket` = today's coarse provider
   * page (also every fallback), `musicbrainz` = the tag route used when the
   * mirror has no page at all. Never a guess: the row can say which list it is.
   */
  artistSource?: "fine" | "neighbours" | "bucket" | "musicbrainz";
  /**
   * 2.89 — what the row was actually decided on, in one object the live client
   * publishes (`window.__wtgGenreDebug[…].decision`), so a defect can be read
   * from the running app instead of guessed from a screenshot: was the bucket
   * broad at all, which fine genres the seed's own identity proved, which list
   * the row ended on, and how big each candidate pool was.
   */
  diagnostics?: {
    broad: boolean;
    fineGenres: string[];
    artistSource?: GenreInfo["artistSource"];
    /** Where the artists came from when the UI label alone would not say. */
    artistOrigin?:
      | "fine"
      | "neighbours"
      | "bucket"
      | "musicbrainz"
      | "musicbrainz-general"
      | "musicbrainz-evidence";
    /** 2.89 — the fine pages the row was built from (slugs), in row order. */
    finePages?: string[];
    /**
     * 2.96 — where the row's «İlgili türler» came from, kept apart from
     * `artistSource`: the representatives can be the flyout's neighbours while
     * the related genres come from a fine page (Roosevelt: representatives from
     * neighbours, «İlgili türler» from `synth-pop`). Before this field the row
     * reported `artistSource: "fine"` for a neighbour-built list, so the
     * diagnostic contradicted what the screen showed (hakem #6).
     */
    relatedSource?: "fine" | "bucket" | "neighbours" | "musicbrainz";
    pool: {
      fine: number;
      neighbours: number;
      bucket: number;
      musicbrainz: number;
    };
  };
  wikidataId: string | null;
  attribution: string[];
  playlistHint: string | null;
  cached: boolean;
  tried: {
    source: string;
    outcome: "hit" | "miss" | "error" | "skipped";
    ms: number;
  }[];
};
type Options = {
  signal?: AbortSignal;
  now?: number;
  fetcher?: typeof fetch;
  interactive?: boolean;
  /**
   * The seed's own genre evidence — the track answer plus the screen's chips
   * (2.75). The TÜR column passes it when the caller has it; without it the
   * playing track's own genres are read from the host, and without those the
   * column answers exactly as it did before 2.84.
   */
  seedGenres?: string[];
  /** The seed artist, so the row never opens with the seed itself. */
  seedArtist?: string;
  /**
   * The playing artist's Spotify id (2.88). The live track answer carries only
   * the provider bucket, so the seed's fine genres («instrumental hip hop»,
   * «jazz rap») are read from the artist's own MusicBrainz identity — the URL
   * relation is the only anchor that needs no name query. Absent, the identity
   * falls back to an exact, unique name match; never to a same-named stranger.
   */
  seedArtistId?: string;
  /**
   * The seed's neighbours — the Deezer related artists the flyout already
   * fetched (2.87). Never a request of this module's own: the caller hands over
   * the list it already holds. They are candidates of the same row, ranked by
   * the evidence they carry (`neighbourEvidence`).
   */
  seedNeighbours?: SeedNeighbour[];
  /**
   * 2.98 — the caller's own verdict on the neighbour source: TRUE when the
   * flyout's family answer was cut or failed (a stage budget, a timeout, a
   * provider error), so the names handed over are NOT «this seed has no
   * neighbours» but «this attempt could not read them». A row built without
   * them is the weak list an outage produces, and this is one of the two facts
   * that make the record provisional (the other is an unanswered request of the
   * row's own list sources — see `ttl.provisional`).
   */
  neighboursIncomplete?: boolean;
};
const PREFIX = "wtg:genre:v1:";
// TR entries store rendered chip names, so old TR entries need refreshing.
// Revision 5: definitions from a redirected/other-genre page are dropped.
// Revision 6/5: the record carries `definitionLang`. TR entries written before
// Revision 6 are exactly the ones that fell back to the English mirror while
// the Turkish article existed, so the bump is what invalidates them.
// Revision 7 (tr) / 6 (en): the live record glued Wikidata's Turkish short
// description ("bir müzik türü") to the front of the paragraph. Such a record
// is not a definition, and every record written before the tautology gate can
// carry one — so both languages are rewritten.
// Revision 8 (tr) / 7 (en): records written before 2.84 carry the coarse
// bucket's representatives ("Hip-Hop/Rap" -> Drake, Kanye West…). Bumped so a
// Nujabes seed stops reading that list out of the cache.
// Revision 9 (tr) / 8 (en): 2.87 lets the seed's neighbours carry a broad
// bucket's row (Downtempo/House), and lowers the width line to 0.2. Records
// written under 2.84 hold the bucket's or a bucket-repeating fine page's list,
// so they must not answer for the new rule.
// Revision 10 (tr) / 9 (en): 2.88 reads the seed's fine genres from the
// artist's MusicBrainz identity when the live track answer carries only the
// bucket, so the record key now includes those tags. Records written under 2.87
// are keyed without them and would answer a live Nujabes seed with the bucket
// list again (exactly the defect 2.88 exists for).
// Revision 11 (tr) / 10 (en): 2.89 added the compilation-artist filter, the
// bucketless ladder and the fine page's own `relatedGenres` — but it did NOT
// bump this number, so the records 2.88 had just written (identical key, 30-day
// lifetime) stayed fresh and the interactive path served them without a single
// request. That is the whole of «2.89 canlıda etkisiz» (2026-12-10, Bonobo
// «Electronic» → Various Artists, U2, David Bowie; related «Müzik»; the debug
// decision empty because a cache hit carries no diagnostics). A record written
// before those rules must not answer a row again — hence the bump, and the
// seed-scoped key below so a seeded row can never read an unseeded record.
// Revision 12 (tr) / 11 (en): 2.94 changed the row's *decision* — a family one
// provider names is no longer a title (`settled`), a late provider re-decides
// the row, and the TÜR column's seed is derived from that decision. The seed is
// part of the record key (`seedScope`), but a record written under 2.93 for the
// same seed would still answer with the wrong list, so the number moves with
// the decision. `DECISION_SCOPE` in `genre-cache-upgrade.test.mjs` now covers
// `genre-consensus.ts` and `chip-union.ts` as well, so the next silent change
// turns the suite red.
// Revision 13 (tr) / 12 (en): 2.95 changed which page the row may read for a
// seed whose only tag is a `-pop` word (`synth-pop` → the mirror's `synthpop`
// page; Roosevelt had no «İlgili türler» at all) and what a bucketless row
// takes from it (related genres, never artists). A record written before that
// rule holds an empty `related` under the same key, so the number moves.
// 2.97 — the same again: the full entry now answers (and remembers) an opening
// whose every provider was silent, so a row cached under the old gate would
// keep a skeleton the new gate would not draw.
// 2.97.3 — the negative-record verdict moved from host to REQUEST: a search
// with one unanswered request keeps NO record, so a row remembered under the
// old (host) rule would suppress providers the new rule must ask. The number
// moves; `REVISION_BY_DECISION` in `genre-cache-upgrade.test.mjs` carries the
// new decision hash.
// 2.98 — the row's lifetime now depends on whether its INPUTS were complete:
// an outage's weak list is written provisional (1 hour) and re-asked on the
// next opening. A record written under the old rule holds a 30-day weak list,
// exactly the live defect, so the number moves.
// 2.97.4 — the «türü bulunamadı» record is gone entirely (Jack's closure
// decision): an opening that produced nothing is asked again on the next
// opening, so a row remembered under the record would keep a skeleton the new
// rule draws by asking.
// 2.98.1 — the two lines meet for the first time, and neither envelope covers
// the other: 2.97.4 (A) wrote its 30-day records under tr 18 / en 17 with the
// SAME number 2.98 (B) uses, so a weak list A remembered for a month would be
// read as a valid full record by the merged rule (`savedGenreInfo`: fresh and
// not provisional → early return). A and B are one product now, and their
// union gets its own envelope: tr 19 / en 18. Every record either line left
// behind is re-asked once.
export const cacheRevision = (lang: Lang) => (lang === "tr" ? 19 : 18);
/**
 * 2.98 — `provisional`: a row whose INPUTS were incomplete (the flyout's
 * neighbour source errored or timed out, the seed's identity read was cut, or a
 * list source — the mirror page / the MusicBrainz tag route — never answered).
 * The list is still shown, but it is the weak list an outage produced, so it
 * lives ONE HOUR instead of 30 days and the next opening asks again
 * (`provisional: true` on the record). A complete row keeps the long lifetime;
 * a healthy full answer overwrites the short record.
 *
 * Live defect (Jack, 2026-12-10): MusicBrainz answered 503/timeout, the flyout's
 * neighbour query came back empty, and the column wrote the fine page's general
 * list (Flume, Nujabes, Massive Attack… where the healthy run had Nightmares On
 * Wax, Catching Flies, Maribou State) with `until` 30 days out — the outage's
 * list then locked the row for a month, long after the providers recovered.
 */
const ttl = {
  success: 30 * 864e5,
  partial: 7 * 864e5,
  negative: 864e5,
  /** 2.98 — an incomplete-input row: short-lived, retried on the next opening. */
  provisional: 3600e3,
};
/**
 * 2.98.1 — how often a fresh provisional record may be re-asked.
 *
 * 2.98 said «the next opening asks again», and that is what the live outage
 * measured: five openings produced 32 (neighbour cut) / 25 (MusicBrainz 503)
 * requests, because every single opening ran the whole ladder against a
 * provider that was still down. The weak list is already what the screen
 * shows, so asking again inside the same minute only repeats the outage.
 *
 * The rule: a provisional record carries the time its inputs were last tried
 * (`triedAt`); an opening that finds it fresh and younger than this window
 * SHOWS it and does not touch the network. Once the window has passed, one
 * opening retries — and its own write moves the stamp, so a retry that comes
 * back incomplete buys another quiet minute instead of another storm. A
 * healthy retry writes the long record, so recovery is not delayed by more
 * than this window (the live heal: outage ends → next opening after a minute
 * has the full list).
 */
const provisionalRetryMs = 60000;
const queues = new Map<string, Promise<unknown>>();
const errors = new Map<string, { count: number; until: number }>();
const ua = {
  "Api-User-Agent":
    "WhatsThatGenre/2.3.3 (https://github.com/AbdullahPesteli/whatsThatGenre-plus)",
};

// Verified mirror spellings for labels whose mechanical normalization misses.
const mirrorAliases = new Map([
  ["house music", "house"],
  ["r&b", "rb"],
  ["deep house", "deep-house"],
]);

export function normalizeGenreName(name: string): string[] {
  const fold = (value: string) =>
    value
      .trim()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const slugs: string[] = [];
  // Provider buckets ("Hip-Hop/Rap", "R&B/Soul") are one label whose two sides
  // are genres of their own. The mirror ships the parts (`hip-hop.json`), never
  // the bucket, so the parts are tried after the whole name.
  for (const part of [name, ...name.split(/[,\/]/)]) {
    const base = fold(part);
    if (!base) continue;
    const alias = mirrorAliases.get(base);
    if (alias) {
      slugs.push(alias);
      continue;
    }
    const dashed = base.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    slugs.push(dashed, dashed.replace(/-/g, ""));
  }
  return [...new Set(slugs)].filter(Boolean);
}

function empty(query: string, lang: Lang): GenreInfo {
  return {
    query,
    lang,
    descLang: null,
    definitionLang: lang,
    fallbackNote: false,
    title: null,
    description: null,
    descSource: null,
    descUrl: null,
    related: [],
    artists: [],
    wikidataId: null,
    attribution: [],
    playlistHint: null,
    cached: false,
    tried: [],
  };
}

const lastStart = new Map<string, number>();
class CircuitOpen extends Error {}
async function getJson(
  url: string,
  signal: AbortSignal,
  fetcher: typeof fetch,
  interactive = false,
  wire?: WireLedger,
): Promise<any> {
  const host = new URL(url).hostname.replace(
    /^(?:tr|en)\.wikipedia\.org$/,
    "wikipedia.org",
  );
  /**
   * 2.97.3 — flips true only when this request really reaches the provider.
   * Declared per `getJson` call (one task per call) so the queue-cut path and
   * the answer path see the same flag.
   */
  let sent = false;
  const task = (queues.get(host) ?? Promise.resolve()).then(async () => {
    signal.throwIfAborted();
    if ((errors.get(host)?.until ?? 0) > Date.now()) throw new CircuitOpen();
    try {
      for (let attempt = 0; ; attempt++) {
        /**
         * 2.96 — MusicBrainz has ONE request-start counter for the whole
         * extension (`mb-gate.ts`): the TÜR column (`queuedJson`), the
         * consensus vote, the ladder (`utils.ts` `fetchJson`) and the identity
         * reads all reserve the same slots, so no two MB requests start inside
         * the same second. The hakem measured base `d44371c` at 0 ms between a
         * column read and a ladder read. Other hosts keep this file's own gap.
         */
        const remaining =
          host === "musicbrainz.org"
            ? 0
            : (lastStart.get(host) ?? 0) +
              (host === "lucasoe.github.io" ? 250 : 1000) -
              Date.now();
        if (host === "musicbrainz.org")
          // 2.97 — the full gate wait: booked slot, wait, re-check against the
          // previous request's *real* start, then report this one (hakem 2.96
          // #1: the planned 1000 ms gap measured 999 ms).
          await awaitMbStart(Date.now, (ms) => sleep(ms, signal));
        if (remaining > 0) await sleep(remaining, signal);
        signal.throwIfAborted();
        const requestSignal = AbortSignal.any([
          signal,
          AbortSignal.timeout(6000),
        ]);
        if (host !== "musicbrainz.org") lastStart.set(host, Date.now());
        /**
         * 2.97.3 — the provider is asked HERE. Wait/gate aborts above never
         * reach this line, so work the client cut before sending is not booked
         * as an unanswered request (that is what keeps a true empty sweep
         * recordable, hakem 2.97.2).
         */
        sent = true;
        const response = await abortable(
          Promise.resolve(
            fetcher(url, {
              signal: requestSignal,
              headers:
                host === "lucasoe.github.io"
                  ? {}
                  : host === "musicbrainz.org"
                    ? { "User-Agent": ua["Api-User-Agent"] }
                    : ua,
            }),
          ),
          requestSignal,
        );
        if (response.ok) {
          const data = await abortable(response.json(), requestSignal);
          errors.delete(host);
          // 2.97.3 — a parsed body is one request that came back.
          noteWireComplete(wire);
          return data ?? {};
        }
        if (response.status === 404 || response.status === 410) {
          errors.delete(host);
          noteWireComplete(wire);
          return null;
        }
        if (!interactive && response.status !== 429 && response.status < 500) {
          errors.delete(host);
          // 401/403 are the provider refusing us, not «it knows no genre».
          if (response.status !== 401 && response.status !== 403)
            noteWireComplete(wire);
          else noteWireIncomplete(wire);
          return undefined;
        }
        if (interactive || attempt === (host === "www.wikidata.org" ? 1 : 2))
          throw new Error(`HTTP ${response.status}`);
        const retry = response.headers?.get("Retry-After");
        const parsed = retry
          ? /^\d+$/.test(retry)
            ? Number(retry) * 1000
            : Date.parse(retry) - Date.now()
          : NaN;
        const delay = Number.isFinite(parsed)
          ? Math.max(0, parsed)
          : attempt === 0
            ? 2000
            : 5000;
        // Wikidata discovery must leave room for the Wikipedia title route.
        if (host === "www.wikidata.org" && delay > 2000)
          throw new Error(`HTTP ${response.status}: retry deferred`);
        await sleep(delay, signal);
      }
    } catch (error) {
      // 2.97.3 — no answer about the recording: network, abort, timeout,
      // 429/5xx after the retries, or an open circuit. One such request
      // withholds the negative record for the whole search — but only when the
      // request actually left the client: work cut in our own queue before it
      // was sent is not a request of this search (hakem 2.97.2).
      if (sent) noteWireIncomplete(wire);
      if (!signal.aborted && !interactive) {
        const old = errors.get(host);
        const count = (old?.until ? 0 : (old?.count ?? 0)) + 1;
        errors.set(host, {
          count,
          until: count >= 3 ? Date.now() + 600000 : 0,
        });
      }
      throw error;
    }
  });
  queues.set(
    host,
    task.catch(() => undefined),
  );
  return abortable(task, signal);
}

/**
 * 2.95 — the consensus vote's MusicBrainz reads go through the SAME per-host
 * queue as the TÜR column (`getJson`): one request per second per host, the
 * 429 `Retry-After` backoff, the 6 s per-request timeout and the circuit.
 *
 * Live defect (#4, qa/genre-294): the vote called `gather.fetch` directly, so a
 * cold opening made three MB reads of its own (url relation, artist search,
 * artist detail) *next to* the ladder's own MB step and the column's queued
 * seed-tags read — four independent callers, no shared 1 s/host gap.
 *
 * `signal` is optional here because the caller may have none: without one the
 * queue's own 6 s per-request timeout still applies.
 */
export function queuedJson(
  url: string,
  signal: AbortSignal | undefined,
  fetcher: (url: string, init?: any) => Promise<any>,
  wire?: WireLedger,
): Promise<any> {
  return getJson(
    url,
    signal ?? new AbortController().signal,
    fetcher as typeof fetch,
    false,
    wire,
  );
}
const array = (x: unknown): any[] => (Array.isArray(x) ? x : []);
const text = (x: unknown): string => (typeof x === "string" ? x.trim() : "");
const qid = (x: unknown): x is string =>
  typeof x === "string" && /^Q[1-9]\d*$/.test(x);
const claimIds = (x: unknown): string[] =>
  array(x)
    .map((c) => c?.mainsnak?.datavalue?.value?.id)
    .filter(qid);
const clip = (s: string) => {
  if (s.length <= 600) return s;
  const prefix = s.slice(0, 600);
  const ends = [...prefix.matchAll(/[.!?](?=\s)/g)];
  return (
    prefix
      .slice(0, ends.length ? ends[ends.length - 1].index! + 1 : 599)
      .trimEnd() + (ends.length ? "" : "…")
  );
};
const wikiPath = (title: string) =>
  encodeURIComponent(title.replace(/ /g, "_"));
const music =
  /music|genre|style|song|rock|jazz|hip.hop|techno|metal|müzik|tarz|şarkı|dans/i;
const excluded =
  /index of articles|anlam ayrımı|type of material|art form|kimyasal element/i;
const wd = "https://www.wikidata.org/w/api.php?format=json&origin=*&";
export function safeHttps(value: unknown): string | undefined {
  try {
    if (typeof value !== "string") return;
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password)
      return url.href;
  } catch {}
}
export function spotifyImage(value: unknown): string | undefined {
  const url = safeHttps(value);
  return url?.startsWith("https://i.scdn.co/") ? url : undefined;
}
const foldedName = (name: string) =>
  name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}/gu, "")
    .replace(/ı/g, "i")
    .trim();
const relatedKey = (name: string) =>
  foldedName(name).replace(/[\s-]+(?:muzik|music)$/, "");
/**
 * Words that only name a genre's class, never a genre's character. Wikidata's
 * short descriptions are full of them ("bir müzik türü", "a music genre",
 * "genre of music"), and the live Turkish panel showed exactly that as pop's
 * definition: the short line was glued to the front of the paragraph, so the row
 * read "bir müzik türü · EN" while the paragraph under it said something.
 *
 * Both languages are decided by this one function — a Turkish short line and an
 * English paragraph meet the same rule.
 */
const classWords = new Set([
  "muzik",
  "musical",
  "muzikal",
  "music",
  "tur",
  "turu",
  "turun",
  "turler",
  "turleri",
  "tarz",
  "tarzi",
  "genre",
  "genres",
  "style",
  "styles",
  "alt",
  "subgenre",
  "subgenres",
  "sub",
  "type",
  "types",
  "kind",
  "kinds",
  "form",
  "forms",
  "category",
  "categories",
  "class",
  "sinif",
  "sinifi",
  "dal",
  "dali",
]);
const fillerWords = new Set([
  "a",
  "an",
  "the",
  "of",
  "in",
  "and",
  "ve",
  "ile",
  "bir",
  "bu",
  "is",
  "that",
  "which",
]);
/**
 * True when a value says nothing but the genre's own class. Empty text is not a
 * tautology — it is simply empty.
 */
export function isGenreClassOnly(value: string): boolean {
  const folded = value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/ı/g, "i")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  if (!folded) return false;
  const words = folded
    .split(" ")
    .filter(Boolean)
    // "türüdür" / "tarzıdır" carry the copula; the class word is under it.
    .map((word) =>
      word.length > 5 ? word.replace(/(?:dir|dur|dır|dür)$/, "") : word,
    );
  let named = false;
  for (const word of words) {
    if (classWords.has(word)) {
      named = true;
      continue;
    }
    if (fillerWords.has(word)) continue;
    return false;
  }
  return named;
}
/** Folded identity of one genre name: case and punctuation never decide it. */
const genreNameKey = (name: string) =>
  foldedName(name)
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+(?:music|muzik)$/, "");
/**
 * Abbreviations the sources themselves use for one and the same genre. Kept
 * deliberately tiny — every pair is read from the source data (the Wikidata
 * alias, or the article the Wikipedia title redirects to), never guessed.
 */
const genreShorthand = new Map<string, string[]>([
  ["r and b", ["rhythm and blues"]],
  ["r b", ["rhythm and blues"]],
  ["rnb", ["rhythm and blues"]],
]);
/**
 * A name's own key plus the parts of a provider bucket: iTunes labels the genre
 * "Hip-Hop/Rap" and "R&B/Soul", where each side is a genre name of its own.
 */
export function genreNameKeys(name: string): string[] {
  const keys = [name, ...name.split(/[\/,]/)].map(genreNameKey).filter(Boolean);
  return [
    ...new Set(
      keys.flatMap((key) => [key, ...(genreShorthand.get(key) ?? [])]),
    ),
  ];
}
/** Exact identity only: a Wikidata alias or a neighbour never proves a genre. */
export function sameGenreName(a: string, b: string): boolean {
  const left = genreNameKeys(a);
  return genreNameKeys(b).some((key) => left.includes(key));
}
/**
 * A provider bucket ("Hip-Hop/Rap", "R&B/Soul") is never an article title, but
 * each of its sides is a genre of its own with an article of its own.
 */
export function genreTitleParts(name: string): string[] {
  return [
    ...new Set(
      [name, ...name.split(/[,\/]/)]
        .map((part) => part.replace(/\s+/g, " ").trim())
        .filter(Boolean),
    ),
  ];
}
/**
 * The article titles to try in one Wikipedia, shortest route first. Turkish
 * names a genre "<genre> müzik" ("Rock müzik", "House müzik") and MediaWiki folds
 * only the first letter's case, so the lower-case spelling is tried as well.
 * Kept short on purpose: every candidate costs a second of request spacing out
 * of the interactive deadline.
 */
function titleCandidates(name: string, wl: Lang): string[] {
  const seen = new Set<string>();
  const titles: string[] = [];
  // MediaWiki folds only the first letter's case, so "Rock müzik" and "rock
  // müzik" are one request while "Hip-hop" and "Hip-Hop" are two different
  // pages: the key is case-insensitive in the first letter only.
  const key = (title: string) => title.charAt(0).toUpperCase() + title.slice(1);
  const forms = (part: string) =>
    wl === "tr"
      ? [
          `${part} müzik`,
          `${part.toLowerCase()} müzik`,
          part,
          `${part} (müzik)`,
        ]
      : [
          part,
          `${part} (music genre)`,
          `${part} music`,
          `${part} (genre)`,
          `${part} (music)`,
        ];
  for (const part of genreTitleParts(name)) {
    // The bucket itself ("Hip-Hop/Rap") is never an article title; asking for it
    // only spends budget. Its sides are tried instead.
    if (part.includes("/")) continue;
    for (const form of forms(part)) {
      const title = form.replace(/\s+/g, " ").trim();
      if (!title || seen.has(key(title))) continue;
      seen.add(key(title));
      titles.push(title);
    }
  }
  return titles.slice(0, 8);
}
/**
 * Only a music qualifier names this genre ("Metal (müzik)", "Trap (music)").
 * No `\b`, no "tür": "kültür" contains "tür" and would let the culture page in.
 */
const musicQualifier = /müzik|music|genre|tarz|dans|dance/i;
/**
 * A Wikipedia page title may carry a qualifier ("Rock" -> "Rock music",
 * "Hip-Hop/Rap" -> "Hip-hop", "Metal (müzik)" -> "Heavy metal"), so a title is
 * accepted when the genre's whole name is a run of whole words inside it, or
 * the other way round. A different genre ("urban contemporary") never matches.
 */
export function genrePageTitle(title: string, query: string): boolean {
  // Turkish Wikipedia carries both "Hip hop müzik" (the genre) and "Hip hop
  // (kültür)" (the culture the word also names), and "Hip-Hop" redirects to the
  // culture. A parenthetical qualifier that does not say music is another
  // subject, never this genre's own page.
  const qualifier = /\(([^)]*)\)\s*$/.exec(title.trim())?.[1];
  if (qualifier && !musicQualifier.test(qualifier)) return false;
  const words = (key: string) => key.split(" ").filter(Boolean);
  const inside = (hay: string[], needle: string[]) =>
    needle.length > 0 &&
    needle.length <= hay.length &&
    hay.some((_, at) => needle.every((word, i) => hay[at + i] === word));
  const sharesName = (a: string, b: string) => {
    const left = words(a),
      right = words(b);
    return inside(left, right) || inside(right, left);
  };
  const titles = [
    ...new Set([title, ...title.split(/[()\/,]/)].map(genreNameKey)),
  ].filter(Boolean);
  const own = genreNameKeys(query);
  return titles.some((one) => own.some((other) => sharesName(one, other)));
}
function record(
  info: GenreInfo,
  source: string,
  outcome: "hit" | "miss" | "error" | "skipped",
  started: number,
) {
  info.tried.push({ source, outcome, ms: Math.max(0, Date.now() - started) });
}
function storage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}
/**
 * A record's identity is the genre *and*, when the ladder ran, the seed
 * evidence that chose its fine page: two seeds on the same provider bucket
 * ("Hip-Hop/Rap") have different families, and one must never read the other's
 * representatives out of the cache (Jay-Z's hardcore page is not Doja Cat's
 * pop-rap one).
 *
 * 2.90 — and a *seeded* row never reads an *unseeded* record. The live defect
 * was exactly that: the genre description path asks for «Electronic» with no
 * seed (the shelf's one-liner, the card's intro), the column asks for it with a
 * seed, and when the seed proved no fine genre both calls fell on the same key
 * (`…:tr:electronic`) — so the seeded row was answered by whatever the seedless
 * call had written. `scope` is the seed's own identity (`@bonobo`), appended
 * only for a seeded call: the two shapes can no longer see each other.
 */
function cacheKey(
  name: string,
  lang: Lang,
  evidence: string[] = [],
  scope = "",
) {
  const suffix = evidence.length
    ? `:${evidence.map((genre) => genreKey(genre)).join("|")}`
    : "";
  const seeded = scope ? `@${scope}` : "";
  return `${PREFIX}${lang}:${name
    .normalize("NFKC")
    .trim()
    .toLowerCase()}${suffix}${seeded}`;
}
/**
 * The cached record a reader may draw from. Two kinds are refused:
 *
 * - a record written under an older revision — its shape is a different
 *   contract (pre-2.72 entries carry no `definitionLang` at all), so nothing in
 *   it can be trusted to be the paragraph a reader is about to read;
 * - a record whose definition is not in the panel's own language. A Turkish
 *   panel that fell back to the English mirror did not get a Turkish
 *   definition: that record is a fallback, and the row asks again on open so
 *   the fallback arrives through the fetch, with its EN tag.
 *
 * A refused *shape* is also removed. Leaving a pre-2.72 entry in place is what
 * let it sit in localStorage for weeks while every open re-asked the network
 * and never replaced it.
 */
export function savedGenreInfo(
  name: string,
  lang: Lang,
  now = Date.now(),
  evidence: string[] = [],
  scope = "",
) {
  return readRecordByKey(
    storage(),
    cacheKey(name, lang, evidence, scope),
    lang,
    now,
    name,
  );
}

/**
 * 2.98.1 — the record under ONE EXACT KEY, in the shape every reader uses.
 *
 * `savedGenreInfo` is the keyed form of this; the provisional retry index below
 * knows the key of the weak record an outage wrote and reads it back without
 * recomputing the row (its fine genres live inside the key, and asking for them
 * again is the identity request the retry window exists to avoid).
 */
function readRecordByKey(
  store: Storage | undefined,
  key: string,
  lang: Lang,
  now: number,
  query: string,
) {
  let raw: string | null = null;
  try {
    raw = store?.getItem(key) ?? null;
  } catch {
    return;
  }
  if (!raw) return;
  let entry: {
    revision?: unknown;
    until?: unknown;
    /**
     * 2.98 — the record was written from INCOMPLETE inputs (see
     * `ttl.provisional`): its list may be shown, but it must not answer an
     * opening on its own — the next opening asks again.
     */
    provisional?: unknown;
    /**
     * 2.98.1 — when this provisional record's inputs were last tried (ms).
     * The read gate uses it to keep one outage from being re-asked on every
     * opening inside the same minute (see `provisionalRetryMs`).
     */
    triedAt?: unknown;
    value?: Partial<GenreInfo> & { artists?: unknown };
  };
  try {
    entry = JSON.parse(raw);
  } catch {
    try {
      store?.removeItem(key);
    } catch {}
    return;
  }
  const value = entry?.value;
  if (
    entry?.revision !== cacheRevision(lang) ||
    !Number.isFinite(entry.until) ||
    value?.lang !== lang ||
    (value?.definitionLang !== "tr" && value?.definitionLang !== "en") ||
    !Array.isArray(value?.artists) ||
    !Array.isArray(value?.related) ||
    !Array.isArray(value?.attribution)
  ) {
    // A record that cannot be read is not a record: it must not survive to be
    // read by another path, or by the next version of this one.
    try {
      store?.removeItem(key);
    } catch {}
    return;
  }
  // A record whose text only names the genre's class anywhere in it is the
  // live "bir müzik türü" pop entry: not a definition, and it must not survive.
  // This is asked before the language rule, because the live record was exactly
  // a Turkish entry whose paragraph had fallen back to English.
  if (
    typeof value.description === "string" &&
    value.description
      .split("\n")
      .some((line) => line.trim() && isGenreClassOnly(line.trim()))
  ) {
    try {
      store?.removeItem(key);
    } catch {}
    return;
  }
  if (value.definitionLang !== lang) return;
  if (
    (entry.until as number) > now ||
    (typeof value.description === "string" && value.description.trim())
  )
    return {
      fresh: (entry.until as number) > now,
      provisional: entry.provisional === true,
      /**
       * 2.98.1 — when this record's inputs were last tried. A record written
       * by 2.98 carries no stamp; its `until` is that write plus the one-hour
       * provisional lifetime, so the stamp is recovered from it — never from
       * «now», which would hide the retry window on the upgrade itself.
       */
      triedAt: Number.isFinite(entry.triedAt)
        ? (entry.triedAt as number)
        : (entry.until as number) - ttl.provisional,
      info: { ...value, query: query.trim(), cached: true } as GenreInfo,
    };
}

/**
 * 2.98.1 — THE PROVISIONAL RETRY INDEX.
 *
 * The row's record key carries its fine genres (`…:electronic:acid jazz|…@bonobo`),
 * and those fine genres are the output of the seed's identity read — the very
 * request an outage is failing. So a record-only window could not stop the
 * identity request: five openings still made five requests before the gate was
 * ever reached (measured: 5 → 25 MB-503 calls is what the gate alone fixes to
 * 1/opening; 2.98 measured 25).
 *
 * The index is the row's own small note — query + language + seed scope, no
 * fine genres — carrying when its last provisional attempt ran and which record
 * that attempt wrote. Inside the window the opening reads THAT record back by
 * key: not one request goes out, identity included. A complete answer clears
 * the note; a provisional retry rewrites it with its own time, so a minute
 * allows exactly one.
 */
const provisionalRetryKey = (query: string, lang: Lang, scope: string) =>
  `wtg:genre-retry:v1:${lang}:${genreKey(query)}${scope ? `@${scope}` : ""}`;

function readProvisionalRetry(
  store: Storage | undefined,
  indexKey: string,
): { at: number; key: string } | undefined {
  try {
    const raw = store?.getItem(indexKey);
    if (!raw) return;
    const entry = JSON.parse(raw);
    if (!Number.isFinite(entry?.at) || typeof entry?.key !== "string") return;
    return { at: entry.at as number, key: entry.key as string };
  } catch {
    return;
  }
}

function writeProvisionalRetry(
  store: Storage | undefined,
  indexKey: string,
  at: number,
  recordKey: string,
) {
  try {
    store?.setItem(indexKey, JSON.stringify({ at, key: recordKey }));
  } catch {}
}

function clearProvisionalRetry(store: Storage | undefined, indexKey: string) {
  try {
    store?.removeItem(indexKey);
  } catch {}
}

/**
 * 2.98.3 — a COMPLETE row written from input the call already had (the window
 * below): same envelope as the fetch path's write, 30 days, no `provisional`.
 * Kept as its own writer so the decision-scope map of the record envelope
 * (`genre-cache-upgrade.test.mjs`) still reads exactly one write site.
 */
function writeFullRecord(
  store: Storage | undefined,
  key: string,
  lang: Lang,
  now: number,
  value: GenreInfo,
) {
  try {
    store?.setItem(
      key,
      JSON.stringify({
        revision: cacheRevision(lang),
        until: now + ttl.success,
        value: { ...value, cached: false },
      }),
    );
  } catch {}
}

export function resetGenreInfoStateForTests(): void {
  queues.clear();
  lastStart.clear();
  errors.clear();
}

const mirrorUrl = (slug: string) =>
  `https://lucasoe.github.io/spicetify-genres/api/${encodeURIComponent(slug)}.json`;

/** A mirror page's `topArtists` as rows, in the page's own order. */
function mirrorArtists(page: any, limit = 10): GenreInfo["artists"] {
  return array(page?.topArtists)
    .flatMap((a) =>
      text(a?.name)
        ? [
            {
              name: text(a.name),
              spotifyId: text(a.id) || undefined,
              image:
                spotifyImage(a.images?.[2]?.url) ??
                spotifyImage(a.images?.[0]?.url),
            },
          ]
        : [],
    )
    .slice(0, limit);
}

/**
 * The seed's own genre evidence, read from the host's playing item — exactly
 * the fields the shelf's chips are built from (the track answer first, then the
 * artist genres). Optional in every sense: no host, no item or no genres and the
 * ladder is simply not entered, which keeps the coarse list as the answer.
 */
function hostSeed(): { genres: string[]; artist?: string } {
  try {
    const item = (globalThis as { Spicetify?: any }).Spicetify?.Player?.data
      ?.item;
    if (!item) return { genres: [] };
    const artists = array(item.artists);
    const genres = [
      item.metadata?.genre,
      ...(Array.isArray(item.metadata?.genres) ? item.metadata.genres : []),
      ...artists.flatMap((a: any) =>
        Array.isArray(a?.genres) ? a.genres : [],
      ),
    ].filter(
      (value): value is string =>
        typeof value === "string" && Boolean(value.trim()),
    );
    const artist = artists.map((a: any) => text(a?.name)).find(Boolean);
    return { genres, artist };
  } catch {
    return { genres: [] };
  }
}

/* ------------------------------------------------------------------ */
/* 2.88 — the seed's fine genres, read from the artist's own identity  */
/* ------------------------------------------------------------------ */

/**
 * The live shape this answers (Jack, 2.88): the playing track's provider
 * answer is the *bucket* and nothing else — «Hip-Hop/Rap» for a Nujabes track —
 * so `fineGenreCandidates(bucket, seed.genres)` is empty and 2.84/2.87 tests
 * were fixture-fed a seed shape the live client never produces. The fine
 * genres do exist, but on the artist, not on the track.
 *
 * Two reads at most, and both are cached for 30 days:
 *
 *   1. identity — the Spotify URL relation when the player handed us an artist
 *      id (no name involved), otherwise a *unique exact* name hit at score
 *      ≥90. A same-named stranger is refused, never guessed: «Roosevelt» must
 *      not resolve to Roosevelt Sykes (2.85's lesson), «jungle» not to Jungle
 *      Brothers.
 *   2. the artist's own `genres`+`tags` (the identity's own vocabulary).
 *
 * Then the bucket and the umbrellas are dropped exactly as the track answer's
 * own tags are — the rule does not fork per source — and at most four fine
 * names are kept.
 */
export const SEED_TAG_CACHE_PREFIX = "wtg:mbtags:";
/** Same 30-day life as the MBID cache: an artist's tags are not news. */
export const SEED_TAG_TTL_MS = 30 * 864e5;

export const seedTagCacheKey = (mbid: string) => SEED_TAG_CACHE_PREFIX + mbid;

type SeedTagStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export function readSeedTags(
  storage: SeedTagStorage | undefined,
  mbid: string,
  now: number,
): string[] | null {
  if (!storage || !mbid) return null;
  try {
    const raw = storage.getItem(seedTagCacheKey(mbid));
    if (!raw) return null;
    const record = JSON.parse(raw);
    const at = Number(record?.at);
    if (!Array.isArray(record?.tags) || !Number.isFinite(at)) return null;
    if (now - at > SEED_TAG_TTL_MS) return null;
    return record.tags.filter(
      (tag: unknown): tag is string => typeof tag === "string" && !!tag.trim(),
    );
  } catch {
    return null;
  }
}

export function writeSeedTags(
  storage: SeedTagStorage | undefined,
  mbid: string,
  tags: string[],
  now: number,
): void {
  if (!storage || !mbid || !tags.length) return;
  try {
    storage.setItem(seedTagCacheKey(mbid), JSON.stringify({ tags, at: now }));
  } catch {
    /* quota: the cache is best-effort, the answer is not */
  }
}

export type SeedArtistRequest = (url: string) => Promise<any | undefined>;

/**
 * The playing artist's MusicBrainz identity, for genre evidence only: an exact
 * identity link when a Spotify id is in hand, else the one candidate whose
 * name *is* the queried name (folded) at score ≥90 with no rival exact match.
 * Nothing else is accepted — the family path's genre gate cannot run here,
 * because the only genre evidence is the bucket we are trying to leave.
 */
export async function seedArtistIdentity(
  name: string,
  spotifyId: string | undefined,
  request: SeedArtistRequest,
): Promise<{ mbid: string; name: string } | null> {
  const target = name.trim();
  if (!target) return null;
  if (spotifyId) {
    const refs = parseUrlRelationArtists(
      await request(mbUrlRelationUrl(spotifyArtistUrl(spotifyId))),
    );
    if (refs.length) return { mbid: refs[0].id, name: refs[0].name };
  }
  const folded = foldName(target);
  if (!folded) return null;
  const candidates = parseArtistSearch(
    await request(mbArtistSearchUrl(target, "artist")),
  ).filter(
    (candidate) => foldName(candidate.name) === folded && candidate.score >= 90,
  );
  const best = candidates.sort((a, b) => b.score - a.score)[0];
  if (!best) return null;
  // Two artists with the same name and the same score: the name is not identity.
  if (
    candidates.some(
      (other) => other.id !== best.id && other.score >= best.score - 5,
    )
  )
    return null;
  return { mbid: best.id, name: best.name };
}

/**
 * The seed's fine genres from the artist's identity. Empty on every miss —
 * unknown identity, unreadable tags, or tags that only repeat the bucket: the
 * caller then shows no bucket list before it is sure (2.88 rule 2).
 */
export async function artistSeedGenres(
  bucket: string,
  seed: { genres: string[]; artist?: string },
  artistId: string | undefined,
  request: SeedArtistRequest,
  storage: SeedTagStorage | undefined,
  now: number,
  prefer: readonly string[] = [],
): Promise<string[]> {
  const name = (seed.artist ?? "").trim();
  if (!name) return [];
  try {
    const spotifyId = /^[A-Za-z0-9]{22}$/.test(artistId ?? "")
      ? artistId
      : undefined;
    // With a Spotify id the key is identity itself; without one it is the folded
    // name the answer was proven for (the value still carries the MBID, so a
    // later open reads the artist's tags without asking again).
    const identityKey = spotifyId
      ? mbidCacheKey(spotifyId)
      : `${MBID_CACHE_PREFIX}name:${foldName(name)}`;
    let identity: { mbid: string; name: string } | null = readCachedIdentity(
      storage,
      identityKey,
      now,
    );
    if (!identity) {
      identity = await seedArtistIdentity(name, spotifyId, request);
      if (identity)
        writeCachedIdentity(
          storage,
          identityKey,
          {
            ...identity,
            method: spotifyId ? "url" : "ad",
            evidence: spotifyId
              ? `spotify url ${spotifyId} → ${identity.name}`
              : `exact name match → ${identity.name}`,
          },
          now,
        );
    }
    if (!identity) return [];
    const cached = readSeedTags(storage, identity.mbid, now);
    const tags =
      cached ??
      parseArtistTags(await request(mbArtistDetailUrl(identity.mbid)));
    if (!cached) writeSeedTags(storage, identity.mbid, tags, now);
    if (!tags.length) return [];
    // The seed's own family decides which of the artist's tags are its fine
    // genres (see `orderSeedTags`); the artist's weight order is the fallback.
    const ordered = prefer.length ? orderSeedTags(tags, prefer) : tags;
    return fineGenreCandidates(bucket, ordered, 4);
  } catch {
    return [];
  }
}

export async function fetchGenreInfo(
  name: string,
  lang: Lang,
  opts: Options = {},
): Promise<GenreInfo> {
  const query = name.trim(),
    info = empty(query, lang),
    now = opts.now ?? Date.now(),
    fetcher = opts.fetcher ?? fetch;
  if (!query || (lang !== "tr" && lang !== "en")) return info;
  if (opts.signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const store = storage(),
    seed = opts.seedGenres?.length
      ? { genres: [...opts.seedGenres], artist: opts.seedArtist }
      : hostSeed();
  /**
   * 2.98 — the interactive window now covers the WHOLE call, not just the row
   * that follows the seed's identity read: the live cold fill (Roosevelt,
   * 2026-12-10, a hanging provider) measured 19.6 s because the 5 s identity
   * read ran *before* the 5 s row window even started. `qa/genre-298` measures
   * the same shape on the fixture at 10.0 s.
   */
  const deadline = AbortSignal.timeout(12000);
  /**
   * 2.98 — 4.5 s, not 5: the window now covers the identity read AND the row,
   * so the first meaningful result must land inside the 5 s budget with the
   * abort/return tail included (live Roosevelt cold fill was 19.6 s).
   */
  const interactiveDeadline = opts.interactive
    ? AbortSignal.timeout(4500)
    : undefined;
  /**
   * 2.98 — the ledger of the row's LIST inputs only (the seed identity read, the
   * mirror page, the MusicBrainz tag route). The optional enrichment (Wikidata,
   * Wikipedia) is not one: its stage budgets are cut on purpose once the mirror
   * already holds the paragraph, and counting those would make every healthy row
   * provisional. An unanswered request here means the list itself was built
   * without an input, which is what the short lifetime is for.
   */
  const listWire = createWireLedger();
  /**
   * 2.90 — a seeded row's record lives under its own scope (`@bonobo`), so the
   * seedless description calls can never answer it. The scope is the seed's
   * artist, normalised like every other cache component; a seeded call with no
   * artist name still gets its own bucket (`@seed`) instead of the shared key.
   *
   * 2.98.1 — it is computed HERE, before the identity read, because the
   * provisional retry index below is keyed by it and must answer the opening
   * before the identity request goes out.
   */
  const seedScope =
    opts.seedGenres || opts.seedArtist
      ? genreKey((seed.artist ?? "").trim()) || "seed"
      : "";
  /**
   * 2.98.1 — a fresh provisional row answers the opening WITHOUT the network,
   * identity read included (see `provisionalRetryKey`). Outside the window the
   * call falls through as before: one retry, and the write below moves the
   * index — one retry per minute, not one per opening.
   */
  const retryIndex = provisionalRetryKey(query, lang, seedScope);
  let fineGenres = isBroadGenre(query)
    ? fineGenreCandidates(query, seed.genres)
    : [];
  /**
   * 2.90 — where the fine genres came from is itself evidence: the artist's own
   * identity proves *this artist's* family, the track's answer only names the
   * bucket. The ladder treats an unlabelled neighbour differently in the two
   * cases (see `neighboursLead`).
   */
  let identityFine = false;
  /**
   * 2.98.3 — THE WINDOW SHUTS THE WIRE, NOT THE DECISION (Jack's rule).
   *
   * 2.98.1 read the 60 s window as «the weak record answers the opening», and
   * that is only right while the call brings nothing better: it skipped the
   * representative decision even when the caller had the healthy neighbour list
   * IN HAND, so the opening after an outage showed the outage's general list
   * (`fine`: Cocteau Twins, Depeche Mode…) with the flyout's family
   * (`neighbours`: Miami Horror, Poolside…) sitting in `opts.seedNeighbours`
   * (hakem 2.98.1, measured: base `neighbours` 5 requests → tip `fine` 0).
   *
   * The neighbour list is this row's family evidence (`hasLabels` is the same
   * rule the ladder applies), and the caller's verdict is the neighbour
   * source's own (`neighboursIncomplete`). When both say the input is here, the
   * decision is taken again from it and a COMPLETE record is written — no
   * request goes out, because the input arrived with the call.
   */
  const freshNeighbourInput = () =>
    opts.neighboursIncomplete !== true &&
    (opts.seedNeighbours ?? []).some(
      (neighbour) =>
        typeof neighbour !== "string" && Boolean(neighbour.genres?.length),
    );
  /**
   * 2.98.3 — what the weak record already proved stays: its paragraph (the
   * mirror page DID answer, that is why the row is provisional rather than
   * empty), its related genres and its attribution. Only the representatives
   * came from the input that never arrived, so only they are decided again —
   * from the neighbour list the call carries. The record is written as a
   * complete one (30 days, no `provisional`), so the next opening reads it
   * instead of asking again: the weak record is replaced, not merely shadowed.
   */
  const decideFromNeighbours = (weak: GenreInfo, recordKey: string) => {
    const names = (opts.seedNeighbours ?? []).map((neighbour) =>
      typeof neighbour === "string" ? neighbour : neighbour.name,
    );
    const result: GenreInfo = {
      ...weak,
      query,
      cached: true,
      artists: bucketlessFamilyArtists(names, [], seed.artist).slice(0, 10),
      artistSource: "neighbours",
      diagnostics: {
        broad: isBroadGenre(query),
        fineGenres: [...fineGenres],
        artistSource: "neighbours",
        artistOrigin: "neighbours",
        pool: {
          fine: 0,
          neighbours: names.length,
          bucket: 0,
          musicbrainz: 0,
        },
      },
    };
    writeFullRecord(store, recordKey, lang, now, result);
    /**
     * 2.98.3 — the note now points at a COMPLETE record (it is not cleared):
     * the next opening inside the window reads the row back by key instead of
     * re-asking the identity read — the same quiet minute 2.98.1 bought for a
     * weak row, now spent on a good one.
     */
    writeProvisionalRetry(store, retryIndex, now, recordKey);
    return result;
  };
  /**
   * 2.90 — the row's decision is published on EVERY answer, including one read
   * out of the cache. A cache hit used to leave
   * `window.__wtgGenreDebug[…].decision` empty — which is precisely how the
   * live defect stayed invisible from the running client: the poisoned record
   * answered, no ladder ran, nothing was recorded. A cache hit knows which list
   * it is showing and which fine genres keyed the record; the pools stay zero
   * because nothing was read for this answer.
   */
  const decided = (result: GenreInfo): GenreInfo => {
    if (!result.diagnostics)
      result.diagnostics = {
        broad: isBroadGenre(query),
        fineGenres: [...fineGenres],
        ...(result.artistSource ? { artistSource: result.artistSource } : {}),
        ...(result.artistSource ? { artistOrigin: result.artistSource } : {}),
        pool: {
          fine: 0,
          neighbours: (opts.seedNeighbours ?? []).length,
          bucket: 0,
          musicbrainz: 0,
        },
      };
    return result;
  };
  /**
   * 2.98.1 — a fresh provisional row answers the opening WITHOUT the network,
   * identity read included (see `provisionalRetryKey`). It sits before the
   * identity read on purpose: that request is what the outage is failing, and
   * it is the one a record-only gate could not stop. Outside the window the
   * call falls through as before — one retry, whose write below moves the
   * index: one retry per minute, not one per opening.
   */
  const recent = opts.interactive
    ? readProvisionalRetry(store, retryIndex)
    : undefined;
  if (recent && now - recent.at >= 0 && now - recent.at < provisionalRetryMs) {
    const record = readRecordByKey(store, recent.key, lang, now, query);
    /**
     * 2.98.3 — the note can point at a COMPLETE record too (the in-window
     * re-decision below writes one): a fresh complete row answers the opening
     * exactly as `savedGenreInfo` would a moment later, and without the identity
     * read that sits between the two — that read is what the outage is failing
     * (2.98.1's 5-opening count: 5 → 25 MB-503 requests).
     */
    if (record?.fresh && !record.provisional) return decided(record.info);
    if (record?.fresh && record.provisional) {
      const weak = record.info;
      /**
       * 2.98.3 — the window is about the WIRE: with the healthy neighbour list
       * in hand the decision is taken again from it, with no request spent.
       */
      if (freshNeighbourInput()) return decideFromNeighbours(weak, recent.key);
      if (!weak.diagnostics)
        weak.diagnostics = {
          broad: isBroadGenre(query),
          fineGenres: [...fineGenres],
          ...(weak.artistSource ? { artistSource: weak.artistSource } : {}),
          pool: {
            fine: 0,
            neighbours: (opts.seedNeighbours ?? []).length,
            bucket: 0,
            musicbrainz: 0,
          },
        };
      return weak;
    }
  }
  /**
   * 2.88 — the live gap: a Deezer/Spotify track answer names only the bucket,
   * so the seed's own fine genres must come from the artist's identity. This is
   * the only place the row reads the network before it knows which fine page it
   * is asking for; the two reads (identity + tags) are cached for 30 days, and
   * a miss answers the bucket list instead of inventing a family.
   */
  if (isBroadGenre(query) && !fineGenres.length && seed.artist && isOnline()) {
    const started = Date.now();
    const seedSignal = AbortSignal.any([
      // 2.98 — the identity read is a refinement of the row, not the row: it
      // gets a share of the interactive window (2.5 s of 5 s), so a hanging
      // provider can no longer spend the whole budget before the first list.
      AbortSignal.timeout(opts.interactive ? 2500 : 9000),
      ...(interactiveDeadline ? [interactiveDeadline] : []),
      ...(opts.signal ? [opts.signal] : []),
    ]);
    const fromArtist = await artistSeedGenres(
      query,
      seed,
      opts.seedArtistId,
      (url) =>
        getJson(url, seedSignal, fetcher, opts.interactive, listWire).then(
          (data) => data ?? undefined,
        ),
      store,
      now,
      // The family the flyout already showed: a tag its neighbours also carry
      // is this seed's fine genre, a tag only the wider world votes for is not.
      (opts.seedNeighbours ?? []).flatMap((neighbour) =>
        typeof neighbour === "string" ? [] : (neighbour.genres ?? []),
      ),
    );
    record(
      info,
      "musicbrainz-seed",
      fromArtist.length ? "hit" : "miss",
      started,
    );
    if (fromArtist.length) {
      fineGenres = fromArtist;
      identityFine = true;
      seed.genres = [...seed.genres, ...fromArtist];
    }
  }
  /**
   * 2.90 — the scope itself is computed above, before the identity read (2.98.1:
   * the retry index is keyed by it). Here it keys the row's own record.
   */
  const key = cacheKey(query, lang, fineGenres, seedScope);
  const saved = opts.interactive
    ? savedGenreInfo(query, lang, now, fineGenres, seedScope)
    : undefined;
  /**
   * 2.98 — a fresh PROVISIONAL record does not answer an opening: it is the
   * weak list an outage produced (the live Bonobo row: the fine page's general
   * list in place of the flyout's neighbours), so the next opening asks again
   * and a complete answer writes the long record over it. The weak list is
   * still what the screen may show — it is returned if this attempt comes back
   * with nothing better (see the fallback below), just never instead of asking.
   * Offline it is the only answer there is, so it is used.
   */
  const provisionalSaved = saved?.fresh === true && saved.provisional === true;
  if (opts.interactive && ((saved?.fresh && !provisionalSaved) || !isOnline()))
    return decided(saved?.info ?? info);
  /**
   * 2.98.1 — a fresh provisional record is re-asked at most once per window.
   *
   * 2.98's rule («a provisional record never answers an opening») was right
   * about the record and wrong about the traffic: with the provider still
   * down, five openings asked the whole ladder five times — 32 requests with
   * the neighbour source cut, 25 with MusicBrainz 503. Inside the window the
   * weak list is what the screen would draw anyway, so the opening is answered
   * from the record and the network is left alone; the record's `triedAt` is
   * the last attempt (a 2.98 record without a stamp recovers it from `until`,
   * see `savedGenreInfo`). Outside the window one opening retries, and its own
   * write moves the stamp — one retry per minute, not one per opening.
   */
  const provisionalRetriedAt = saved?.triedAt ?? Number.NEGATIVE_INFINITY;
  if (
    opts.interactive &&
    provisionalSaved &&
    now - provisionalRetriedAt < provisionalRetryMs
  ) {
    /**
     * 2.98.3 — same rule as the retry index above: inside the window the weak
     * record only answers while the call brings no complete input. The healthy
     * neighbour list re-decides the row, with no request and a full record.
     */
    if (freshNeighbourInput()) return decideFromNeighbours(saved!.info, key);
    return decided(saved!.info);
  }
  /**
   * 2.98 — the row's inputs, as far as they can be observed here: the caller's
   * verdict on the neighbour source, plus every unanswered request of the row's
   * own list sources (`listWire`). Truth in every other case — a definite 404
   * from the mirror («this bucket has no page») and a complete tag route are
   * answers, not gaps.
   */
  const inputsIncomplete = () =>
    opts.neighboursIncomplete === true || listWire.incompleteRequests > 0;
  try {
    const raw = opts.interactive ? undefined : store?.getItem(key);
    if (raw) {
      const entry = JSON.parse(raw);
      if (
        entry.revision === cacheRevision(lang) &&
        entry.until > now &&
        entry.value?.lang === lang &&
        (entry.value?.definitionLang === "tr" ||
          entry.value?.definitionLang === "en") &&
        Array.isArray(entry.value.artists) &&
        Array.isArray(entry.value.related) &&
        Array.isArray(entry.value.attribution) &&
        !(
          typeof entry.value.description === "string" &&
          entry.value.description
            .split("\n")
            .some(
              (line: string) => line.trim() && isGenreClassOnly(line.trim()),
            )
        )
      )
        return { ...entry.value, query, cached: true };
      store?.removeItem(key);
    }
  } catch {}
  const grace = new AbortController();
  const signal = AbortSignal.any([
    deadline,
    grace.signal,
    ...(interactiveDeadline ? [interactiveDeadline] : []),
    ...(opts.signal ? [opts.signal] : []),
  ]);
  let graceTimer: ReturnType<typeof setTimeout> | undefined;
  const startGrace = () => {
    graceTimer ??= setTimeout(() => grace.abort(), 2000);
  };
  let blocked = false;
  async function runSource(
    source: string,
    url: string,
    sourceSignal = signal,
    /**
     * 2.98 — the ledger a *list* source books into (`listWire`): the mirror
     * page and the MusicBrainz tag route decide the row's representatives, so
     * an unanswered request of theirs makes the record provisional. The
     * enrichment sources (Wikidata, Wikipedia) are deliberately left off the
     * ledger: their budgets are cut on purpose once the paragraph is in hand.
     */
    wire?: WireLedger,
  ) {
    if (sourceSignal.aborted) return undefined;
    const started = Date.now();
    try {
      const label = source.startsWith("wikidata")
        ? "Wikidata"
        : (
            {
              wikipedia: "Wikipedia",
              musicalyst: "Musicalyst",
              musicbrainz: "MusicBrainz (card)",
            } as Record<string, string>
          )[source];
      const data = opts.interactive
        ? await (async () => {
            for (let attempt = 0; ; attempt++) {
              try {
                const result = await sourceBudget(sourceSignal, (budget) =>
                  getJson(url, budget, fetcher, true, wire),
                );
                diagnose(store, label);
                return result;
              } catch (error) {
                if (grace.signal.aborted || opts.signal?.aborted) throw error;
                const status = /^HTTP (\d+)$/.exec(
                  (error as Error)?.message ?? "",
                );
                if (!(error instanceof CircuitOpen))
                  diagnose(
                    store,
                    label,
                    status ? `http${status[1]}` : errorCode(error),
                  );
                if (
                  attempt ||
                  sourceSignal.aborted ||
                  error instanceof CircuitOpen
                )
                  throw error;
                await retryDelay(sourceSignal);
              }
            }
          })()
        : await getJson(url, sourceSignal, fetcher, false, wire);
      record(info, source, data == null ? "miss" : "hit", started);
      return data;
    } catch (error) {
      if (!grace.signal.aborted) blocked = true;
      record(
        info,
        source,
        error instanceof CircuitOpen ? "skipped" : "error",
        started,
      );
      return undefined;
    }
  }
  let mirrorRelated: GenreInfo["related"] = [];
  /**
   * 2.89 — the related genres belong to the list the row actually shows. A row
   * drawn from the seed's own fine page («instrumental hip hop») takes that
   * page's relatives (wonky, alternative hip hop, downtempo, electronica,
   * abstract beats) — not the bucket's («Rap, Pop Rap, Gangster Rap, Hardcore
   * Hip Hop, East Coast Hip Hop», the live screenshot). The bucket's own
   * relatedGenres stay for the general list only.
   */
  let familyRelated: GenreInfo["related"] | null = null;
  /** 2.89 — the slugs of the fine pages the row was actually built from. */
  let finePageSlugs: string[] | null = null;
  /**
   * A neighbour only joins the row when at least one of them carries its own
   * labels: without a single readable neighbour there is no evidence that the
   * flyout's list is this seed's family, and the bucket's own list stands
   * (2.87 measured the House seeds this way — their neighbours answered no
   * labels at all, and a row rebuilt from them lost agreement 0.82 → 0.58).
   */
  const hasLabels = (neighbour: SeedNeighbour) =>
    typeof neighbour !== "string" && Boolean(neighbour.genres?.length);
  // Language of the description text itself; `info.descLang` also turns "tr"
  // when a Turkish short line is prefixed to an English paragraph.
  let bodyLang: Lang | null = null;
  /** 2.89 — per-source candidate pool sizes, published in `diagnostics`. */
  const poolSizes = { fine: 0, neighbours: 0, bucket: 0, musicbrainz: 0 };
  /** Where the artists really came from — `artistSource` is the UI's label. */
  let artistOrigin: NonNullable<
    NonNullable<GenreInfo["diagnostics"]>["artistOrigin"]
  > | null = null;
  /** 2.96 — where «İlgili türler» came from (kept apart from the artists' list). */
  let relatedSource: NonNullable<
    NonNullable<GenreInfo["diagnostics"]>["relatedSource"]
  > | null = null;
  const neighbourName = (neighbour: SeedNeighbour) =>
    (typeof neighbour === "string" ? neighbour : neighbour.name).trim();

  /**
   * 2.89 — THE LADDER, both shapes of a row.
   *
   * 2.84–2.88 ran this only inside a *successful* mirror bucket page, so a
   * provider bucket the mirror has no page for at all (the live case:
   * `api/electronic.json` → 404, 2026-12-10) skipped every evidence route and
   * fell straight to the MusicBrainz tag search — which answers a compilation
   * pseudo-artist first. The ladder now runs whether or not the bucket has a
   * page of its own:
   *
   *   | bucket page | seed's fine genres | row                                   |
   *   | ----------- | ------------------ | ------------------------------------- |
   *   | yes         | yes                | 2.87/2.88, unchanged (fine/neighbours) |
   *   | yes         | no                 | the bucket's own list, «Genel liste»   |
   *   | **no**      | yes                | flyout family first, fine page fills   |
   *   | **no**      | no                 | flyout family (the seed's neighbours)  |
   *
   * «Genel liste» is only for a list that is general — a bucket row, or the tag
   * route's unproven answer (`otherArtists`).
   */
  async function representativeLadder() {
    const neighbours = opts.seedNeighbours ?? [];
    const bucketless = !info.artists.length;
    const width = measuredBreadth(query);
    // 2.87's line, unchanged: only a bucket with no list of its own is
    // replaced by a finer page; between 0.2 and 0.5 the seed's neighbours take
    // the row, because a fine page measured worse agreement there.
    const finePageAllowed = width === undefined || width >= FINE_FROM;
    poolSizes.neighbours = neighbours.length;
    if (!fineGenres.length) {
      // No fine genre was proven for this seed (Roosevelt: his identity's only
      // label is a `-pop` word, which is another name for the bucket) — and
      // with no bucket page there is no list to keep. The row is the family the
      // flyout already showed, and nothing else: never a tag search's luck.
      if (!bucketless || !neighbours.length) return;
      info.artists = bucketlessFamilyArtists(
        neighbours.map(neighbourName),
        [],
        seed.artist,
      ).slice(0, 10);
      info.artistSource = "neighbours";
      artistOrigin = "neighbours";
      return;
    }
    if (!finePageAllowed) {
      // 2.90 — a narrow bucket whose fine genres the seed's identity proved is
      // still a class list for this seed: the family leads even when its
      // neighbours arrive without labels (the live Bonobo «Downtempo» row).
      const lead = identityFine && neighbours.length > 0;
      if (lead || neighbours.some(hasLabels)) {
        info.artists = neighbourArtists(
          info.artists,
          neighbours,
          seed.artist,
          seed.genres,
          lead,
        );
        info.artistSource = "neighbours";
        artistOrigin = "neighbours";
      }
      return;
    }
    const fine = await mirrorFinePages(
      fineGenres,
      info.artists,
      mirrorRelated.map(({ name }) => name),
      neighbours,
    );
    // A fine page that repeats the bucket's own names is the bucket again: it
    // adds no family (QA/DNA-282/287 measured it).
    const novel = (fine[0]?.score ?? 0) >= FINE_REPEAT_FROM;
    const pages = novel ? fine : [];
    // 2.89 — the related genres follow the list: the accepted fine page's own
    // relatedGenres, never the bucket's, whenever the row is the seed's family.
    if (pages.length) {
      familyRelated = pages
        .flatMap((page) => page.related)
        .flatMap((name) => (text(name) ? [{ name: text(name) }] : []))
        .slice(0, 12);
      finePageSlugs = pages.map((page) => page.slug);
      // 2.96 — the related genres are the fine page's own, whatever list the
      // representatives came from (hakem #6: the two were published as one).
      relatedSource = "fine";
    }
    poolSizes.fine = pages.reduce(
      (count, page) => count + page.artists.length,
      0,
    );
    if (bucketless) {
      // Nothing to fall back on, so the flyout's family leads and the seed's
      // own fine pages fill the rest (with their artwork and ids).
      if (neighbours.length) {
        /**
         * 2.95 — what a bucketless row takes from a fine page.
         *
         * The page was admitted either because it names the bucket (fit > 0) or
         * because the seed's own tag named it. Only the first kind is artist
         * evidence for the row *and* the second kind matters only when the tag
         * is a class word: a broad page (`downtempo`, measured 0.30 generic) is
         * a family list and fills the row after the flyout's neighbours, exactly
         * as 2.89 drew it. A narrow page is a scene list — Roosevelt's
         * «synth-pop» page is Cocteau Twins and Depeche Mode while his family is
         * Miami Horror and Poolside — so it gives the row its RELATED genres
         * (below) and never its artists. Same width measure as everywhere else:
         * `isBroadGenre`.
         */
        const named = pages.filter(
          (page) => page.fit > 0 || isBroadGenre(page.name),
        );
        info.artists = bucketlessFamilyArtists(
          neighbours.map(neighbourName),
          named.flatMap((page) => page.artists),
          seed.artist,
        ).slice(0, 10);
        /**
         * 2.96 — the representatives are the flyout's neighbours; the fine page
         * only *filled* the row behind them. Publishing «fine» here made the
         * diagnostic claim a list the user never saw (hakem #6, Roosevelt: two
         * neighbours, no artist from the fine page, `artistSource: "fine"`). The
         * related genres keep their own field (`relatedSource`).
         */
        info.artistSource = "neighbours";
        artistOrigin = "neighbours";
      } else if (pages.length) {
        info.artists = representativeArtists(pages, info.artists, seed.artist);
        info.artistSource = "fine";
        artistOrigin = "fine";
      }
      return;
    }
    if (pages.length) {
      info.artists = representativeArtists(pages, info.artists, seed.artist);
      info.artistSource = "fine";
      artistOrigin = "fine";
    } else if (neighbours.length && fineGenres.length && identityFine) {
      /**
       * 2.90 — the seed's fine genres were proven by the *artist's identity*
       * (its MusicBrainz tags), not by the track answer, so the bucket's page
       * is a class list for this seed: the family the flyout already showed
       * leads. Live shape (Bonobo «Downtempo», 2026-12-10): fine genres proven
       * (trip hop, nu jazz, acid jazz, ambient), eight neighbours in hand, and
       * the row was the bucket's («Flume, Nujabes, Massive Attack…») only
       * because the neighbours arrived without genre labels.
       *
       * 2.87's line is kept everywhere else: when the fine genres come from the
       * *track's* evidence, an unlabelled neighbour still waits behind the
       * bucket (measured on the House seeds: 0.82 → 0.58 agreement). Identity
       * proof is a different claim — it names this artist's own family.
       */
      info.artists = neighbourArtists(
        info.artists,
        neighbours,
        seed.artist,
        seed.genres,
        true,
      );
      info.artistSource = "neighbours";
      artistOrigin = "neighbours";
    } else if (neighbours.some(hasLabels)) {
      info.artists = neighbourArtists(
        info.artists,
        neighbours,
        seed.artist,
        seed.genres,
      );
      info.artistSource = "neighbours";
      artistOrigin = "neighbours";
    }
  }
  /**
   * The seed's fine genre pages, in the order the evidence justifies: only a
   * page that names the bucket (or one of the bucket page's own neighbours) as
   * its relative counts at all — `dub` is a fine tag, but it is not a
   * downtempo page, and QA/DNA-282 measured exactly that noise. Among the
   * pages that do relate, the one sharing least with the bucket's artist list
   * wins (a page repeating the bucket's artists is the bucket again), ties by
   * the seed's own order. At most two mirror reads for the whole row (rule 4);
   * the bucket page itself was needed for the definition anyway.
   */
  async function mirrorFinePages(
    names: string[],
    bucketRows: GenreInfo["artists"],
    bucketRelated: string[],
    neighbours: SeedNeighbour[],
  ) {
    const bucketKeys = new Set(bucketRows.map(({ name }) => foldedName(name)));
    // 2.88 — the family the flyout already showed corroborates a page: a fine
    // page whose own artists include the seed's neighbours is *this* seed's
    // page, one that shares nobody with them is the wider genre (Jay-Z: the
    // «pop rap» page is Drake and Post Malone, the «east coast hip hop» page is
    // Nas, B.I.G., DMX — his neighbours). Without neighbours the page order is
    // exactly 2.84/2.87's fit, novelty, evidence order.
    const family = new Set(
      neighbours
        .map((neighbour) =>
          foldedName(
            typeof neighbour === "string" ? neighbour : neighbour.name,
          ),
        )
        .filter(Boolean),
    );
    const familyHits = (rows: GenreInfo["artists"]) =>
      family.size
        ? rows.filter((row) => family.has(foldedName(row.name))).length
        : 0;
    const relatedKeys = [...bucketRelated, query, ...query.split(/[,\/&]/)]
      .map((name) => genreKey(name))
      .filter(Boolean);
    const inside = (hay: string, needle: string) =>
      ` ${hay} `.includes(` ${needle} `);
    /**
     * 2.89 — a provider shelf cannot name itself as a relative. The mirror's
     * `downtempo` page lists trip hop, electronica, indietronica, instrumental
     * hip hop, jazztronica — never «electronic»; and `electronic.json` does not
     * exist at all. For an umbrella bucket with no page of its own the seed's
     * own tags ARE the evidence (the artist's identity named the page), so the
     * fit gate is waived; ordering still runs on family hits, novelty and the
     * seed's own order.
     */
    const shelfWithoutPage = !bucketRows.length && isUmbrellaGenre(query);
    const pages: {
      name: string;
      slug: string;
      artists: GenreInfo["artists"];
      /** 2.89 — the page's own relatedGenres, in the page's own order. */
      related: string[];
      fit: number;
      score: number;
      family: number;
      at: number;
    }[] = [];
    let reads = 0;
    // 2.88 — which two of the seed's fine names get the two mirror reads. The
    // artist's tags arrive weighted, and the *end* of that list is the most
    // specific one: reading only the top two spends both reads on the broadest
    // labels («pop rap», «east coast hip hop» — Jay-Z's mainstream pages) and
    // never reaches «hardcore hip hop». The pair is therefore the best-agreed
    // name and the most specific one; the rest only matter if one of those has
    // no page.
    const readOrder =
      names.length > 2
        ? [names[0], names[names.length - 1], ...names.slice(1, -1)]
        : names;
    for (const [at, name] of readOrder.entries()) {
      for (const slug of normalizeGenreName(name)) {
        if (reads >= 2) break;
        reads++;
        const page = await runSource(
          "musicalyst",
          mirrorUrl(slug),
          signal,
          listWire,
        );
        if (page === null) continue; // no such page: try the next spelling
        const relatives = array(page?.pageProps?.relatedGenres)
          .map((g: any) => genreKey(text(g?.genre)))
          .filter(Boolean);
        const relatedNames = array(page?.pageProps?.relatedGenres)
          .flatMap((g: any) => (text(g?.genre) ? [text(g.genre)] : []))
          .slice(0, 12);
        const fit = relatives.filter((relative) =>
          relatedKeys.some((key) => inside(relative, key)),
        ).length;
        const artists = mirrorArtists(page?.pageProps, 10).filter(
          ({ name }) => !isCompilationArtist(name),
        );
        // A page that does not name the bucket is a different genre: it is not
        // this row's evidence, however fine its own list is.
        if (artists.length && (fit || shelfWithoutPage))
          pages.push({
            name,
            slug,
            artists,
            related: relatedNames,
            fit,
            family: familyHits(artists),
            at,
            score:
              artists.filter((row) => !bucketKeys.has(foldedName(row.name)))
                .length / artists.length,
          });
        break; // the page exists; no further spelling for this genre
      }
      if (reads >= 2) break;
    }
    return pages.sort(
      (a, b) =>
        b.family - a.family ||
        b.fit - a.fit ||
        b.score - a.score ||
        a.at - b.at,
    );
  }

  /**
   * The representative pool, ordered by evidence and never by popularity: the
   * fine page's artists carry the seed's own genre, the bucket's list does not
   * (rule 2). The seed artist itself is never put first.
   */
  function representativeArtists(
    pages: { artists: GenreInfo["artists"] }[],
    bucketRows: GenreInfo["artists"],
    seedArtist?: string,
  ) {
    const pool: (GenreInfo["artists"][number] & { evidence: 0 | 1 | 2 })[] = [];
    const seen = new Set<string>();
    const add = (rows: GenreInfo["artists"], evidence: 0 | 2) => {
      for (const row of rows) {
        const key = foldedName(row.name);
        // 2.89: a compilation pseudo-artist («Various Artists») is no one's
        // representative, in any pool.
        if (!key || seen.has(key) || isCompilationArtist(row.name)) continue;
        seen.add(key);
        pool.push({ ...row, evidence });
      }
    };
    for (const page of pages) add(page.artists, 0);
    add(bucketRows, 2);
    return rankFamilyArtists(pool, seedArtist)
      .slice(0, 10)
      .map(({ name, spotifyId, image }) => ({ name, spotifyId, image }));
  }

  /**
   * The neighbour pool (2.87): the Deezer related artists the flyout already
   * holds, in the row the evidence puts them — a neighbour whose own labels
   * overlap the seed's fine genres first, one whose labels could not be read
   * next, and a neighbour that was read and shares nothing last (behind the
   * bucket's own list), which is QA/DNA-282 §4's «filtre» order. Popularity
   * plays no part: the neighbour list is the family the flyout showed, not a
   * chart. An unevidenced neighbour may only fill what is left after the
   * ten — that is what «kanıtsız komşu sona» means here.
   */
  function neighbourArtists(
    bucketRows: GenreInfo["artists"],
    neighbours: SeedNeighbour[],
    seedArtist: string | undefined,
    seedGenres: string[],
    neighboursLead = false,
  ) {
    const pool: (GenreInfo["artists"][number] & { evidence: 0 | 1 | 2 })[] = [];
    const seen = new Set<string>();
    const add = (row: GenreInfo["artists"][number], evidence: 0 | 1 | 2) => {
      const key = foldedName(row.name);
      if (!key || seen.has(key) || isCompilationArtist(row.name)) return;
      seen.add(key);
      pool.push({ ...row, evidence });
    };
    const unsupported: (GenreInfo["artists"][number] & {
      evidence: 0 | 1 | 2;
    })[] = [];
    for (const neighbour of neighbours.slice(0, 10)) {
      const row =
        typeof neighbour === "string"
          ? { name: neighbour.trim() }
          : { name: neighbour.name.trim() };
      if (!row.name) continue;
      const evidence = neighbourEvidence(
        typeof neighbour === "string" ? undefined : neighbour.genres,
        seedGenres,
      );
      // Only a neighbour that carries its own labels takes a slot ahead of the
      // bucket. Nothing else is evidence: an unreadable neighbour waits behind
      // the bucket's own list (measured on the House seeds, whose neighbours
      // answered labels for one artist out of ten: a row rebuilt from them lost
      // agreement 0.82 → 0.58). 2.90: that measurement holds for a seed with no
      // proven fine genre — once the seed HAS one, the bucket's page is a class
      // list by construction and the family still leads (`neighboursLead`).
      if (evidence !== 0) {
        unsupported.push({ ...row, evidence });
        continue;
      }
      add(row, evidence);
    }
    const bucketTail = bucketRows
      .slice(0, 10)
      .map((row) => ({ ...row, evidence: 2 as const }));
    // 2.87's line (unchanged): an unlabelled neighbour waits behind the bucket,
    // so it carries the bucket's own tier. 2.90's identity-proven row puts the
    // family first and the bucket's list behind it.
    const rest = neighboursLead
      ? [...unsupported, ...bucketTail]
      : [
          ...bucketTail,
          ...unsupported.map((row) => ({ ...row, evidence: 2 as const })),
        ];
    for (const row of rest) add(row, row.evidence);
    return rankFamilyArtists(pool, seedArtist)
      .slice(0, 10)
      .map(({ name, spotifyId, image }) => ({ name, spotifyId, image }));
  }
  try {
    const alternate = (async () => {
      let found: { description?: string; url: string } | undefined;
      for (const slug of normalizeGenreName(query)) {
        const url = mirrorUrl(slug);
        const m = await runSource("musicalyst", url, signal, listWire);
        if (m === null) continue;
        const d = m?.pageProps;
        // 2.89 — a provider bucket may have NO page at all (`electronic.json`
        // → 404). That is not the end of the row: the seed's own family fills
        // it below. 2.88 returned here, and the tag route then answered with
        // the compilation list.
        if (!d) break;
        found = { description: text(d.genresAdvancedInfo?.description), url };

        // No grace here: the mirror is the last resort, and starting the clock
        // on it is what aborted the Turkish Wikipedia article that was still
        // in flight (the live pop record fell back to English that way).

        info.artists = mirrorArtists(d, 10).filter(
          ({ name }) => !isCompilationArtist(name),
        );
        poolSizes.bucket = info.artists.length;
        info.artistSource = "bucket";
        artistOrigin = "bucket";
        mirrorRelated = array(d.relatedGenres)
          .flatMap((g) => (text(g?.genre) ? [{ name: text(g.genre) }] : []))
          .slice(0, 12);
        const playlist =
          d.genresAdvancedInfo?.playlists?.[0] ?? d.playlists?.[0];
        info.playlistHint =
          text(playlist?.uri) || text(playlist?.id) || text(playlist) || null;
        break;
      }
      await representativeLadder();
      return found;
    })();
    const otherArtists = (async () => {
      await alternate;
      if (info.artists.length) return;
      const tag = query.replace(/(["\\])/g, "\\$1");
      const mb = await runSource(
        "musicbrainz",
        `https://musicbrainz.org/ws/2/artist?query=${encodeURIComponent(`tag:"${tag}"`)}&fmt=json&inc=tags&limit=10`,
        signal,
        listWire,
      );
      /**
       * 2.89 — the tag route is the last resort and it is not a family by
       * itself. Two rules, both measured on the live defect (`tag:"Electronic"`
       * answers «Various Artists», type=Other, then U2, David Bowie, Depeche
       * Mode, The Smashing Pumpkins):
       *
       *   1. a compilation pseudo-artist is never a representative
       *      (`isCompilationArtist`: the MBID, the name, or MB's `type=Other`);
       *   2. a row the seed's own fine genres do not corroborate is a general
       *      list, and the row says so («Genel liste», 2.88 rule 2) instead of
       *      posing as the track's family. Only the rows whose own tags carry
       *      one of the seed's non-umbrella genres are family.
       */
      const seedFine = new Set(
        seed.genres.map(genreKey).filter((key) => key && !isUmbrellaGenre(key)),
      );
      const candidates = array(mb?.artists).flatMap((a) => {
        const name = text(a?.name);
        if (!name || isCompilationArtist(name, text(a?.id), text(a?.type)))
          return [];
        const tags = array(a?.tags)
          .filter((t) => Number(t?.count) > 0)
          .flatMap((t) => (text(t?.name) ? [genreKey(text(t.name))] : []));
        const supported =
          seedFine.size > 0 && tags.some((key) => seedFine.has(key));
        return [{ name, supported }];
      });
      poolSizes.musicbrainz = candidates.length;
      const proven = candidates.filter((row) => row.supported);
      const rows = proven.length ? proven : candidates;
      info.artists = rows.slice(0, 10).map(({ name }) => ({ name }));
      if (info.artists.length) {
        // Proven rows are the seed's family; unproven ones are only a general
        // list — the same label a bucket row carries.
        info.artistSource = proven.length ? "musicbrainz" : "bucket";
        artistOrigin = proven.length
          ? "musicbrainz-evidence"
          : "musicbrainz-general";
        info.attribution.push("MusicBrainz (CC0)");
      }
    })();
    const discovery = AbortSignal.any([signal, AbortSignal.timeout(4000)]);
    const search = await runSource(
      "wikidata-search",
      `${wd}action=wbsearchentities&search=${encodeURIComponent(query)}&language=en&type=item&limit=6`,
      discovery,
    );
    const candidates = array(search?.search)
      .slice(0, 6)
      .filter((c) => qid(c?.id));
    let entity: any;
    if (candidates.length) {
      const data = await runSource(
        "wikidata",
        `${wd}action=wbgetentities&ids=${candidates.map((c) => c.id).join("|")}&props=labels|descriptions|claims|sitelinks&languages=en|tr&sitefilter=enwiki|trwiki`,
        discovery,
      );
      for (const candidate of candidates) {
        const found = data?.entities?.[candidate.id];
        if (!claimIds(found?.claims?.P31).includes("Q188451")) continue;
        // The search also answers with aliases of *other* genres: "Hip-Hop/Rap"
        // is an alias of "urban contemporary" (a radio format). An item that
        // names itself as something else is not this genre's page. An item with
        // no label at all leaves no claim to check; its article is then gated by
        // the page-title rule below, like any title-derived page.
        const label =
          text(found?.labels?.en?.value) || text(found?.labels?.[lang]?.value);
        if (label && !sameGenreName(label, query)) continue;
        entity = found;
        info.wikidataId = candidate.id;
        info.title =
          text(found.labels?.[lang]?.value) ||
          text(found.labels?.en?.value) ||
          text(candidate.label) ||
          null;
        break;
      }
    }
    const trShortRaw =
      lang === "tr"
        ? text(entity?.descriptions?.tr?.value).replace(/\s+/g, " ")
        : "";
    // "bir müzik türü" is not a definition: the short line is only a lead for
    // the paragraph when it actually says something (2.81).
    const trShort = isGenreClassOnly(trShortRaw) ? "" : trShortRaw;
    const entityDescriptionRaw =
      trShort || text(entity?.descriptions?.en?.value);
    const entityDescription = isGenreClassOnly(entityDescriptionRaw)
      ? ""
      : entityDescriptionRaw;

    const ids = [
      ...new Set(
        ["P279", "P1269", "P737"].flatMap((p) => claimIds(entity?.claims?.[p])),
      ),
    ]
      .filter((id) => id !== info.wikidataId)
      .slice(0, 12);
    const langs: Lang[] = lang === "tr" ? ["tr", "en"] : ["en"];
    const chipName = (name: string) =>
      (lang === "tr" ? genreTrName(foldedName(name)) : undefined) ??
      camelize(name);
    const relatedLabels = (async () => {
      if (!ids.length) return [];
      const data = await runSource(
        "wikidata-related",
        `${wd}action=wbgetentities&ids=${ids.join("|")}&props=labels&languages=en|tr`,
      );
      return ids.flatMap((id) => {
        const labels = data?.entities?.[id]?.labels;
        const localized = text(labels?.[lang]?.value);
        const english = text(labels?.en?.value);
        const name = localized || chipName(english);
        return name ? [{ name, english, wikidataId: id }] : [];
      });
    })();
    // Two passes, trusted first. The item's article in each language *is* the
    // identity, so it is asked for immediately — that is what keeps the lookup
    // inside the mirror's grace window. Only when no item article exists is the
    // genre's own title tried ("Hip hop müzik"); those requests are guesses and
    // must not delay the trusted route.
    const wikiSummary = (wl: Lang, candidate: string) =>
      runSource(
        "wikipedia",
        `https://${wl}.wikipedia.org/api/rest_v1/page/summary/${wikiPath(candidate)}`,
      );
    /** One accepted page becomes the description; every route below ends here. */
    const take = (wl: Lang, wiki: any, candidate: string) => {
      startGrace();
      info.description = clip(text(wiki?.extract));
      info.descLang = wl;
      bodyLang = wl;
      info.descSource = "wikipedia";
      info.title = text(wiki?.title) || info.title;
      info.descUrl = `https://${wl}.wikipedia.org/wiki/${wikiPath(text(wiki?.title) || candidate)}`;
      info.attribution.push("Wikipedia · CC BY-SA 4.0");
    };
    /**
     * The Turkish article's own title is not derivable from a provider bucket
     * ("Hip-Hop/Rap" -> "Hip hop müzik"), and Wikidata — the only other source
     * of that title — answers 429/503 inside the live client's shared budget.
     * That left the panel with the English mirror while the Turkish article
     * existed. Ask the Turkish Wikipedia itself, and accept only a page whose
     * title is this genre's own.
     */
    const trSearch = async () => {
      if (lang !== "tr" || info.description) return false;
      const url = `https://tr.wikipedia.org/w/api.php?format=json&origin=*&action=query&list=search&srnamespace=0&srlimit=6&srsearch=${encodeURIComponent(`${query} müzik`)}`;
      const found = await runSource("wikipedia-search", url);
      if (found === undefined) return false;
      const titles = array(found?.query?.search)
        .flatMap((row) => (text(row?.title) ? [text(row.title)] : []))
        .filter((title) => genrePageTitle(title, query));
      for (const candidate of titles.slice(0, 3)) {
        const wiki = await wikiSummary("tr", candidate);
        if (wiki === undefined) return false;
        const extract = text(wiki?.extract);
        if (wiki?.type !== "standard" || !extract) continue;
        const evidence = `${text(wiki?.description)} ${extract}`;
        if (!music.test(evidence) || excluded.test(evidence)) continue;
        take("tr", wiki, candidate);
        return true;
      }
      return false;
    };
    const wikiPass = async (trusted: boolean, only?: Lang) => {
      for (const wl of only ? [only] : langs) {
        const sitelink = text(entity?.sitelinks?.[`${wl}wiki`]?.title);
        const titles = trusted
          ? sitelink
            ? [sitelink]
            : []
          : titleCandidates(query, wl);
        for (const candidate of titles) {
          const wiki = await wikiSummary(wl, candidate);
          if (wiki === undefined) break;
          const extract = text(wiki?.extract),
            evidence = `${text(wiki?.description)} ${extract}`;
          if (wiki?.type !== "standard" || !extract) continue;
          if (!trusted && (!music.test(evidence) || excluded.test(evidence)))
            continue;
          // A followed redirect can land on a different genre's page. When the
          // page comes from a Wikidata item whose label is this genre, the item
          // *is* the identity (and its article is the same subject in another
          // language). Without an item, the title must be this genre's own: the
          // live "Hip-Hop/Rap" chip used to read the "urban contemporary" page.
          if (
            !trusted &&
            !genrePageTitle(text(wiki?.title) || candidate, query)
          )
            continue;
          take(wl, wiki, candidate);
          return true;
        }
      }
      return false;
    };
    // Turkish first, and never the English mirror before the Turkish routes
    // have had their turn: the item's own article, then the wiki's own search
    // (the title is not derivable from a provider bucket), then the item's
    // English article, then the guessed titles.
    let found = await wikiPass(true, lang === "tr" ? "tr" : undefined);
    if (!found && !signal.aborted) found = await trSearch();
    if (!found && !signal.aborted && lang === "tr")
      found = await wikiPass(true, "en");
    if (!found && !signal.aborted) await wikiPass(false);
    const [musicalyst, related] = await Promise.all([
      alternate,
      relatedLabels,
      otherArtists,
    ]);
    // 2.90 — one gate for every path. `isCompilationArtist` is applied inside
    // each pool as well, but the row this function returns is what the column
    // draws: a pseudo-artist («Various Artists», MB `type=Other`) that slipped
    // through any single route would still be drawn. The live defect was
    // exactly that name, in the first slot of «Electronic».
    info.artists = info.artists.filter(
      (artist) => artist.name && !isCompilationArtist(artist.name),
    );
    // 2.89 — the row's decision, readable from the running client.
    if (!relatedSource)
      relatedSource = familyRelated
        ? "fine"
        : mirrorRelated.length
          ? "bucket"
          : null;
    info.diagnostics = {
      broad: isBroadGenre(query),
      fineGenres: [...fineGenres],
      ...(info.artistSource ? { artistSource: info.artistSource } : {}),
      ...((artistOrigin ?? info.artistSource)
        ? { artistOrigin: artistOrigin ?? info.artistSource }
        : {}),
      ...(relatedSource ? { relatedSource } : {}),
      ...(finePageSlugs ? { finePages: [...finePageSlugs] } : {}),
      pool: { ...poolSizes },
    };
    if (
      !info.description &&
      musicalyst?.description &&
      !isGenreClassOnly(musicalyst.description)
    ) {
      startGrace();
      info.description = clip(musicalyst.description);
      info.descLang = "en";
      bodyLang = "en";
      info.descSource = "musicalyst";
      info.descUrl = musicalyst.url;
    }
    if (
      info.descSource === "musicalyst" ||
      info.playlistHint ||
      mirrorRelated.length ||
      (musicalyst &&
        info.artists.length &&
        !info.attribution.includes("MusicBrainz (CC0)"))
    )
      info.attribution.push("Musicalyst (EveryNoise)");
    if (!info.description && entityDescription) {
      startGrace();
      info.description = clip(entityDescription);
      info.descLang = trShort ? "tr" : "en";
      bodyLang = info.descLang;
      info.descSource = "wikidata";
      info.descUrl = `https://www.wikidata.org/wiki/${info.wikidataId}`;
    }
    info.fallbackNote = !!info.description && info.descLang !== lang;
    if (trShort && info.description && info.descLang === "en") {
      info.description = `${clip(trShort)}\n${info.description}`;
      info.descLang = "tr";
    }
    // Last gate: nothing that only names the class reaches the row. Whatever
    // route produced it, a "bir müzik türü" is not this genre's definition —
    // the row is drawn empty instead (2.81).
    if (info.description && isGenreClassOnly(info.description)) {
      info.description = null;
      info.descLang = null;
      info.descSource = null;
      info.descUrl = null;
      bodyLang = null;
    }
    // The body keeps its own language even when a Turkish line leads it: the
    // small "EN" tag belongs to the paragraph, not to the lead.
    info.definitionLang = info.description ? (bodyLang ?? lang) : lang;
    const aliases = new Map(
      related
        .filter((item) => item.english)
        .map((item) => [foldedName(item.english), item]),
    );
    // 2.89 — the chips belong to the list the row shows: the fine page's own
    // relatives when the row is the seed's family, the bucket's only for a
    // general list.
    const chips = (familyRelated ?? mirrorRelated).map(
      ({ name }) =>
        aliases.get(foldedName(name)) ?? {
          name: chipName(name),
          wikidataId: undefined,
        },
    );
    const seen = new Set([relatedKey(query)]);
    info.related = [...related, ...chips]
      .flatMap(({ name, wikidataId }) => {
        const key = relatedKey(name);
        if (seen.has(key)) return [];
        // 2.89 — «müzik»/«music» is the class, not a related genre: it was the
        // only chip the Electronic row showed, next to the defect's list.
        if (/^(?:muzik|music)$/.test(key)) return [];
        seen.add(key);
        return [{ name, wikidataId }];
      })
      .slice(0, 12);
  } finally {
    clearTimeout(graceTimer);
  }
  if (opts.signal?.aborted) throw new DOMException("Aborted", "AbortError");
  if (info.wikidataId) info.attribution.push("Wikidata (CC0)");
  // The fetch came back empty but the cache already held this panel's own
  // language: the record is the answer, and it stays untouched.
  if (saved?.info.description && !info.description) return decided(saved.info);
  /**
   * 2.98 — the opening asked again (a provisional record never answers one) and
   * still came back with NO list at all: the weak list the outage wrote stands
   * instead of a blank row, and it is not overwritten by the empty one. The
   * record keeps its own short lifetime; the next opening asks again.
   */
  if (provisionalSaved && saved?.info.artists.length && !info.artists.length)
    return decided(saved.info);
  // A description that was found is a fact about the genre: it is written even
  // when the optional enrichment window closed first. The old gate threw away
  // every Turkish result whose enrichment had been clipped by the 2 s grace —
  // and on the live client the enrichment always outlived it, so the
  // pre-2.72 record was never replaced and every open re-asked the network.
  // Only the hard 12 s abandon suppresses a write, and an empty result is not
  // cached at all when a source was cut off mid-flight.
  const settled = !deadline.aborted;
  /**
   * 2.98 — a weak list may be SHOWN, but it may not be locked in for a month.
   * `incomplete` is the same fact the negative record already respects (2.97.3):
   * an input of this answer never came back. Here it changes the LIFETIME, not
   * the answer: the row is written provisional (1 hour, `provisional: true`)
   * and the next opening asks again, so a provider outage can no longer hold a
   * weaker list in place long after it recovered.
   */
  const incomplete = inputsIncomplete();
  const cacheable =
    settled &&
    (Boolean(info.description) ||
      incomplete ||
      (!blocked && !interactiveDeadline?.aborted));
  // The lifetime still reflects the evidence: a description clipped by the
  // grace window, or one that only Wikidata could give, is refreshed sooner —
  // and an answer built without one of its inputs is short-lived above them all.
  if (cacheable) {
    const lifetime = incomplete
      ? ttl.provisional
      : info.descSource === "wikidata" || grace.signal.aborted
        ? ttl.partial
        : info.description
          ? ttl.success
          : ttl.negative;
    try {
      store?.setItem(
        key,
        JSON.stringify({
          revision: cacheRevision(lang),
          until: now + lifetime,
          ...(incomplete ? { provisional: true, triedAt: now } : {}),
          value: info,
        }),
      );
      /**
       * 2.98.1 — the row's retry note follows the record it points at: a weak
       * answer stamps the minute it was tried, a complete answer clears the
       * note (the row no longer needs a window — it has its 30 days).
       */
      if (incomplete) writeProvisionalRetry(store, retryIndex, now, key);
      else clearProvisionalRetry(store, retryIndex);
    } catch {}
  }
  return info;
}

export function resolveInfoLang(
  spotifyLocale: string,
  setting: "auto" | Lang,
): Lang {
  return resolveLang(setting, spotifyLocale);
}
