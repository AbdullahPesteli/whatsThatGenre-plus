/**
 * Small helpers shared across the extension.
 *
 * Reconstructed from the previously published dist/whatsThatGenre-plus.js, which
 * was built from a source tree that included this file but never committed it.
 * Behaviour is preserved; see issue #2.
 */

import {
  getManualGenre,
  completeSourceOrder,
  type SourceId,
  type Lang,
  trackSourceLabel,
} from "./settings/store";
import {
  abortable,
  diagnose,
  errorCode,
  isOnline,
  pause,
  retryDelay,
  withinGenreDeadline,
  FAST_MS,
  LADDER_MS,
  GENRE_TTL,
} from "./sources/resilience";
import { takeSlot, resetBudgets } from "./sources/budget";
import {
  noteWireComplete,
  noteWireIncomplete,
  noteWireSkip,
  type WireLedger,
} from "./sources/wire-verdict";
import { canonicalGenreNames } from "./sources/deezer-genre-names";
import { rankFamilyGenres } from "./sources/family-evidence";
import {
  recordHealth,
  sourceAllowed,
  canaryDue,
  markCanary,
  type HealthCode,
} from "./sources/health";
import {
  MB_USER_AGENT,
  MB_MAX_RELEASE_LOOKUPS,
  mbSearchUrl,
  mbReleaseUrl,
  parseMbSearch,
  parseMbGenres,
} from "./sources/musicbrainz";
import {
  mbArtistRecordingUrl,
  mbidCacheKey,
  readCachedIdentity,
  resolveArtistIdentity,
  writeCachedIdentity,
} from "./sources/artist-identity";
import {
  genreSearchVariants,
  splitGenreArtists,
  stripReleaseSuffix,
  type GenreVariant,
} from "./sources/genre-variants";
export { genreSearchVariants } from "./sources/genre-variants";

/** "synth-pop" / "post grunge" -> "Synth-Pop" / "PostGrunge" */
export function camelize(value: string): string {
  return value.replace(/(^\w{1})|([\s-]+\w{1})/g, (match) =>
    match.toUpperCase(),
  );
}

/** Global string replace. */
export function replaceAll(
  value: string,
  find: string,
  replacement: string,
): string {
  // split/join treats `find` literally ("hip.hop", "c++", "(indietronica)") and
  // also keeps `$&`-style patterns in `replacement` literal.
  if (find === "") return value;
  return value.split(find).join(replacement);
}

/** Trailing-edge debounce. */
export function debounce<T extends (...args: never[]) => void>(
  fn: T,
  delay = 300,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const debounced = function (this: unknown, ...args: Parameters<T>) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
  /** Drop any pending call (used on teardown). */
  debounced.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
  };
  return debounced;
}

/**
 * Either a CSS selector or a resolver function. The resolver form exists because
 * the now-playing markup is built from hashed class names that change between
 * Spotify releases, so a stable structural lookup is more reliable than a
 * selector. See issue #1.
 */
export type ElementTarget = string | (() => Element | null);

function resolveElement(target: ElementTarget): Element | null {
  return typeof target === "string" ? document.querySelector(target) : target();
}

/**
 * Resolve `target` now, or as soon as it appears within `timeout` ms.
 * Resolves `null` if it never appears.
 */
export function waitForElement(
  target: ElementTarget,
  timeout = 5000,
): Promise<Element | null> {
  return new Promise((resolve) => {
    let observer: MutationObserver | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (element: Element | null) => {
      observer?.disconnect();
      if (timer) clearTimeout(timer);
      resolve(element);
    };

    const attempt = () => {
      const element = resolveElement(target);
      if (element) finish(element);
    };

    const immediate = resolveElement(target);
    if (immediate) return resolve(immediate);
    if (!timeout) return resolve(null);

    // One timer for the whole wait (previously one was armed per DOM mutation).
    timer = setTimeout(() => finish(null), timeout);
    observer = new MutationObserver(attempt);
    observer.observe(document.body, { childList: true, subtree: true });
  });
}

/* ------------------------------------------------------------------ */
/* Genre lookup (pure logic; no DOM, so it is unit-testable under node) */
/* ------------------------------------------------------------------ */

export const DISCOGS_USER_AGENT =
  "WhatsThatGenrePlus/2.0.1 +https://github.com/AbdullahPesteli/whatsThatGenre-plus";
export const REQUEST_TIMEOUT_MS = 8000;
export const MAX_RETRY_AFTER_MS = 10000;
/** iTunes candidates need at least this blended score to be accepted at all. */
export const APPLE_MIN_SCORE = 0.9;
/** Titles must be (near-)identical whole-word matches. Pinned by tests. */
export const TITLE_MIN_SIMILARITY = 0.92;
/** Only results at/above this confidence are persisted to localStorage. */
export const CACHE_MIN_CONFIDENCE = 0.95;

export type GenreResult = {
  genres: string[];
  source:
    | "Discogs"
    | "MusicBrainz"
    | "Apple Music"
    | "Deezer"
    | "deezer-album"
    | "deezer-artist"
    | "album"
    | "artist"
    | "manual"
    | "local";
  /** Additional independent evidence for labels shared by both providers. */
  corroboratedBy?: string[];
  /** 0..1; low-confidence results are shown but never cached. */
  confidence: number;
};

export type TrackQuery = {
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  artistId?: string;
  artistNames?: readonly string[];
  /** Spotify track URI; key for manual genres. */
  uri?: string;
};

/** User-visible lookup state (cache v2 state machine). */
export type CacheState =
  "fresh" | "stale" | "refreshing" | "offline" | "error" | "not_found";

export type LookupOutcome =
  | {
      status: "ok";
      result: GenreResult;
      cached: boolean;
      state: "fresh" | "stale" | "refreshing" | "offline" | "error";
      /** Extra line for the UI (e.g. "Offline - last known genre (10 days ago)"). */
      label?: string;
      /** Age of the cached record in whole days, when it came from cache. */
      ageDays?: number;
      /** Show a retry control. */
      canRetry?: boolean;
      /** Present while a background refresh runs; resolves to the refreshed outcome. */
      refresh?: Promise<LookupOutcome>;
    }
  | {
      status: "not_found";
      state: "not_found";
      cached: boolean;
      canRetry: true;
      message: string;
      retryLabel: string;
      missCount?: number;
    }
  | {
      status: "error";
      state: "error" | "offline";
      message: string;
      canRetry: true;
      retryLabel: string;
    };

export const MSG_LOOKING = "Looking for genre...";
export const MSG_NOT_FOUND = "Genre not found";
export const MSG_NETWORK_ERROR =
  "Couldn't reach Discogs/Apple Music - check your connection";
export const MSG_REFRESHING = "Updating...";
export const MSG_OFFLINE_NONE = "You're offline, no saved genre for this track";
export const MSG_SERVICE_ERROR = "Couldn't get the genre right now";
export const MSG_UPDATE_FAILED = "Update failed";
export const MSG_RETRY = "Try again";
export const MSG_SEARCH_AGAIN = "Search again";
export const EXTENSION_VERSION = "2.45.0";

export const isArtistGenre = (source: string) =>
  source === "artist" || source === "deezer-artist";

/** User-facing source name (stored value "Apple Music" is shown as iTunes). */
export const sourceLabel = trackSourceLabel;

/**
 * Badge text + tooltip; low confidence gets a leading `~`.
 *
 * 2.91 — when more than one provider stands behind the label, the badge says so
 * («Deezer + MusicBrainz»). That is the row's whole point after the consensus
 * rule: the title is the label two providers agree on, and the line under the
 * title names them instead of crediting whichever one answered first.
 */
export function sourceBadge(
  result: { source: string; confidence: number; corroboratedBy?: string[] },
  lang?: Lang,
): {
  text: string;
  title: string;
} {
  const label = sourceLabel(result.source, lang);
  const others = (result.corroboratedBy ?? [])
    .map((source) => sourceLabel(source as never, lang))
    .filter((name) => Boolean(name) && name !== label);
  const consensus = others.length ? [label, ...others].join(" + ") : label;
  const low = result.confidence < CACHE_MIN_CONFIDENCE;
  return {
    text: (low ? "~" : "") + consensus,
    title: `Source: ${label}${low ? " (low confidence)" : ""}${others.length ? `; confirmed by ${others.join(", ")}` : ""}`,
  };
}

/** NFKD + strip combining marks, lowercase, keep any-script letters and digits. */
export function normalizeText(value: string): string {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function normalizeTitle(value: string): string {
  return normalizeText(value)
    .replace(
      /\b(remaster(?:ed)?|radio edit|single version|album version|explicit|clean)\b/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
}

/** Cache key, or "" when artist or title normalise to nothing (then: do not cache). */
export function cacheKeyFor(artist: string, title: string): string {
  const a = normalizeText(artist);
  const t = normalizeTitle(title);
  return a && t ? `hermesGenre:${a}|${t}` : "";
}

const DERIVATIVE_TERMS = [
  "tribute",
  "cover",
  "covers",
  "karaoke",
  "in the style of",
  "experience",
  "as made famous",
  "originally performed",
];

/**
 * True when `candidate` carries a tribute/cover/karaoke marker that the real
 * track (`reference`) does not itself contain.
 */
export function isDerivativeName(candidate: string, reference = ""): boolean {
  const c = ` ${normalizeText(candidate)} `;
  const r = ` ${normalizeText(reference)} `;
  return DERIVATIVE_TERMS.some(
    (term) => c.includes(` ${term} `) && !r.includes(` ${term} `),
  );
}

export function tokenSubset(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bb = new Set(b.split(" ").filter(Boolean));
  const aa = a.split(" ").filter(Boolean);
  if (!aa.length) return false;
  return aa.every((token) => bb.has(token));
}

/** Whole-word similarity: "bohemian rhapsody" vs "bohemian rhapsodyx" = 0.5. */
export function wordSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const aa = new Set(a.split(" "));
  const bb = new Set(b.split(" "));
  let intersection = 0;
  for (const token of aa) if (bb.has(token)) intersection++;
  return intersection / Math.max(aa.size, bb.size);
}

export type AppleItem = {
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  primaryGenreName?: string;
  trackTimeMillis?: number;
};

export type Evaluation = {
  accept: boolean;
  score: number;
  reason: string;
  durationDiff: number;
};

export function evaluateAppleCandidate(
  track: TrackQuery,
  item: AppleItem,
): Evaluation {
  const reject = (reason: string): Evaluation => ({
    accept: false,
    score: 0,
    reason,
    durationDiff: Number.POSITIVE_INFINITY,
  });
  if (!item.primaryGenreName) return reject("no genre");

  const reference = `${track.artist} ${track.title} ${track.album}`;
  if (
    isDerivativeName(item.artistName || "", reference) ||
    isDerivativeName(item.trackName || "", reference) ||
    isDerivativeName(item.collectionName || "", reference)
  ) {
    return reject("tribute/cover/karaoke");
  }

  const qTitle = normalizeTitle(track.title);
  const qArtist = normalizeText(track.artist);
  const qAlbum = normalizeText(track.album);
  const cTitle = normalizeTitle(item.trackName || "");
  const cArtist = normalizeText(item.artistName || "");

  const titleScore = wordSimilarity(qTitle, cTitle);
  const artistScore = wordSimilarity(qArtist, cArtist);
  // Spotify lists the lead artist ("Justice"); iTunes the full credit
  // ("Justice & Tame Impala"): accept when every query token is in the credit.
  const artistSubset = tokenSubset(qArtist, cArtist);
  const artistCombined = Math.max(artistScore, artistSubset ? 0.9 : 0);
  const artistOk = artistScore >= 0.9 || artistSubset;

  const parts: Array<[number, number]> = [
    [titleScore, 0.46],
    [artistCombined, 0.36],
  ];
  if (qAlbum)
    parts.push([
      wordSimilarity(qAlbum, normalizeText(item.collectionName || "")),
      0.1,
    ]);

  // Missing duration on either side is neutral: the component is left out of the
  // blend instead of counting as an infinite mismatch.
  const hasDuration = Boolean(track.durationMs && item.trackTimeMillis);
  const durationDiff = hasDuration
    ? Math.abs(track.durationMs - Number(item.trackTimeMillis))
    : Number.POSITIVE_INFINITY;
  if (hasDuration)
    parts.push([
      durationDiff <= 2500 ? 1 : durationDiff <= 7000 ? 0.5 : 0,
      0.08,
    ]);

  const weight = parts.reduce((sum, [, w]) => sum + w, 0);
  const score = parts.reduce((sum, [v, w]) => sum + v * w, 0) / weight;

  if (titleScore < TITLE_MIN_SIMILARITY)
    return { accept: false, score, reason: "title", durationDiff };
  if (!artistOk)
    return { accept: false, score, reason: "artist", durationDiff };
  if (hasDuration && durationDiff > 6000)
    return { accept: false, score, reason: "duration", durationDiff };
  if (score < APPLE_MIN_SCORE)
    return { accept: false, score, reason: "score", durationDiff };
  return { accept: true, score, reason: "ok", durationDiff };
}

/* ---- network ---- */

export type FetchLike = (
  input: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal },
) => Promise<{
  ok: boolean;
  status: number;
  headers?: { get(name: string): string | null };
  json(): Promise<unknown>;
}>;

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
  key?(index: number): string | null;
  readonly length?: number;
};

export type LookupDeps = {
  fetch: FetchLike;
  storage?: StorageLike;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  /** Shared source budget for the interactive lookup. */
  signal?: AbortSignal;
  /** Clock, injectable for tests. */
  now?: () => number;
  /** Connectivity probe; defaults to `navigator.onLine !== false`. */
  isOnline?: () => boolean;
  /** "Search again": bypass negative cache and fresh/stale shortcuts. */
  force?: boolean;
  /** Extension version stamped on records; negative records of other versions are dropped. */
  appVersion?: string;
  /** In-memory observation hook for the coverage runner; never persisted. */
  onGenreAttempt?: (attempt: {
    variant: string;
    provider: string;
    hit: boolean;
    ms: number;
  }) => void;
  /** Source priority from settings; partial/invalid lists are completed with defaults. */
  sourceOrder?: readonly string[];
  /**
   * 2.91 — the caller wants the row's *title* decided by provider consensus
   * (`sources/genre-consensus.ts`), not by whichever provider the ladder
   * finished first. The chip path sets it; tests of the raw ladder leave it
   * off, so their request budget is unchanged.
   */
  consensus?: boolean;
  /**
   * 2.97.1 — the ledger of this lookup's wire outcomes (see
   * `sources/wire-verdict.ts`). Set by the entering lookup: «no genre» may
   * only be remembered when every provider really answered, so a cancelled or
   * failed opening must not look like a silent one (hakem 2.97 #4b).
   */
  wire?: WireLedger;
};

export type FetchOutcome =
  | { kind: "ok"; json: any }
  | { kind: "http"; status: number; stopVariants?: boolean }
  /**
   * 2.97.3 — `sent` says whether the provider was ever asked. Work cut inside
   * our own rate queue (or by an already-aborted signal) never left the client,
   * so it is not a request of this search: the referee's rule keeps a true
   * «everybody said nothing» intact while still blocking the record for a
   * query that DID start and never came back.
   */
  | { kind: "network"; error: unknown; sent?: boolean };

export function parseRetryAfter(
  header: string | null | undefined,
  now = Date.now(),
): number {
  if (!header) return 1000;
  const seconds = Number(header);
  let ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - now;
  if (!Number.isFinite(ms)) ms = 1000;
  return Math.min(Math.max(ms, 0), MAX_RETRY_AFTER_MS);
}

/**
 * Fetch JSON with a timeout; 429/5xx get at most ONE retry honouring Retry-After.
 *
 * 2.97.1 — every outcome is also booked in `deps.wire` (when a lookup asked for
 * a ledger): «answered, no result» and «never answered» must stay apart, or a
 * cancelled opening becomes a 15-minute negative record (hakem 2.97 #4b).
 */
export async function fetchJson(
  url: string,
  deps: LookupDeps,
  headers?: Record<string, string>,
  source?: string,
  retryRecording = false,
  context?: "panel",
): Promise<FetchOutcome> {
  const outcome = await fetchJsonOnce(
    url,
    deps,
    headers,
    source,
    retryRecording,
    context,
  );
  if (deps.wire) {
    /**
     * 2.97.3 — REQUEST by REQUEST (hakem 2.97.2). A definite answer is a parsed
     * body or a «no such recording» 4xx; everything else leaves this request
     * unfinished, and one unfinished request withholds the negative record for
     * the whole search. No host bookkeeping: a 404 from MusicBrainz does not
     * make the next MusicBrainz request that never came back an answer.
     */
    const answered =
      outcome.kind === "ok" ||
      (outcome.kind === "http" &&
        outcome.status !== 0 &&
        outcome.status !== 401 &&
        outcome.status !== 403 &&
        outcome.status !== 429 &&
        outcome.status < 500);
    if (answered) noteWireComplete(deps.wire);
    else if (outcome.kind !== "network" || outcome.sent !== false)
      noteWireIncomplete(deps.wire);
  }
  return outcome;
}

async function fetchJsonOnce(
  url: string,
  deps: LookupDeps,
  headers?: Record<string, string>,
  source?: string,
  retryRecording = false,
  context?: "panel",
): Promise<FetchOutcome> {
  if (deps.signal) {
    const signal = deps.signal;
    /**
     * 2.97.3 — `sent` marks the moment the provider is actually asked. Work
     * that dies in our own rate queue (or on an already-aborted signal) never
     * left the client and is therefore NOT a request of this search; a request
     * that did leave and never came back is.
     */
    let sent = false;
    try {
      const request = async () => {
        if (source)
          await takeSlot(
            source,
            deps.now ?? Date.now,
            (ms) => pause(ms, signal),
            context,
          );
        signal.throwIfAborted();
        sent = true;
        return abortable(deps.fetch(url, { headers, signal }), signal);
      };
      let res = await request();
      const temporary = (status: number) => status === 429 || status === 503;
      if (retryRecording && temporary(res.status)) {
        const delay = parseRetryAfter(res.headers?.get("Retry-After"));
        // Never retry early when the provider requests a longer cooldown.
        if (delay <= 1000) {
          if (delay) await pause(delay, signal);
          res = await request();
        }
      }
      if (!res.ok)
        return retryRecording && temporary(res.status)
          ? { kind: "http", status: res.status, stopVariants: true }
          : { kind: "http", status: res.status };
      return { kind: "ok", json: await abortable(res.json(), signal) };
    } catch (error) {
      return { kind: "network", error, sent };
    }
  }
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let attempt = 0; attempt < 2; attempt++) {
    // client rate budget: over-budget requests wait in line, they are never dropped
    if (source) await takeSlot(source, deps.now ?? Date.now, sleep, context);
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      deps.timeoutMs ?? REQUEST_TIMEOUT_MS,
    );
    try {
      const res = await deps.fetch(url, { headers, signal: controller.signal });
      if ((res.status === 429 || res.status >= 500) && attempt === 0) {
        await sleep(parseRetryAfter(res.headers?.get("Retry-After")));
        continue;
      }
      if (!res.ok) return { kind: "http", status: res.status };
      return { kind: "ok", json: await res.json() };
    } catch (error) {
      return { kind: "network", error, sent: true };
    } finally {
      clearTimeout(timer);
    }
  }
  return { kind: "http", status: 0 };
}

type Probe = {
  answered: number;
  failed: number;
  typeErrors: number;
  /** HTTP 200 but the expected fields were missing (kept apart from not_found). */
  schema: number;
  lastErr?: string;
  stopVariants?: boolean;
};

const nowOf = (deps: LookupDeps) => (deps.now ?? Date.now)();

function note(
  probe: Probe,
  outcome: FetchOutcome,
  deps?: LookupDeps,
  source?: string,
) {
  if (deps?.signal?.aborted) return;
  if (outcome.kind === "http") probe.lastErr = `http${outcome.status}`;
  if (outcome.kind === "network") probe.lastErr = errorCode(outcome.error);
  let code: HealthCode | undefined;
  if (outcome.kind === "http") {
    code =
      outcome.status === 429
        ? "http429"
        : outcome.status >= 500 || outcome.status === 0
          ? "http5xx"
          : "http4xx";
  } else if (outcome.kind === "network") code = "network";
  if (deps && source && code)
    recordHealth(deps.storage, source, code, nowOf(deps));
  // 429/5xx/network = "service unavailable"; 401/403 = we are being refused; else it answered.
  if (
    outcome.kind === "ok" ||
    (outcome.kind === "http" &&
      outcome.status !== 429 &&
      outcome.status !== 401 &&
      outcome.status !== 403 &&
      outcome.status < 500)
  )
    probe.answered++;
  else {
    probe.failed++;
    if (outcome.kind === "network" && outcome.error instanceof TypeError)
      probe.typeErrors++;
  }
}

/** Parsed-body verdict for an HTTP 200: ok / notfound / schema (own failure class). */
function noteParsed(
  probe: Probe,
  deps: LookupDeps,
  source: string,
  code: "ok" | "notfound" | "schema",
) {
  if (code === "schema") {
    probe.lastErr = "schema";
    probe.schema++;
    probe.answered--; // a 200 with a broken shape is not a real answer
  }
  recordHealth(deps.storage, source, code, nowOf(deps));
}

/** Discogs: `results` array; when non-empty, some of the first 5 has title + genre|style arrays. */
export function discogsShapeOk(json: any): boolean {
  if (!Array.isArray(json?.results)) return false;
  if (!json.results.length) return true;
  return json.results
    .slice(0, 5)
    .some(
      (r: any) =>
        r &&
        typeof r.title === "string" &&
        (Array.isArray(r.genre) || Array.isArray(r.style)),
    );
}

async function lookupDiscogs(
  track: TrackQuery,
  deps: LookupDeps,
  probe: Probe,
  variant?: { title: string; artist: string },
): Promise<GenreResult | undefined> {
  if (!track.artist) return;
  const normArtist = normalizeText(track.artist);
  const a = encodeURIComponent(track.artist);
  const q = (params: string) =>
    `https://api.discogs.com/database/search?${params}&type=release&per_page=25`;
  const urls = variant
    ? [
        q(
          `${variant.artist ? `artist=${encodeURIComponent(variant.artist)}&` : ""}track=${encodeURIComponent(variant.title)}`,
        ),
      ]
    : [
        track.album
          ? q(`artist=${a}&release_title=${encodeURIComponent(track.album)}`)
          : "",
        track.title
          ? q(`artist=${a}&track=${encodeURIComponent(track.title)}`)
          : "",
        q(`artist=${a}`),
      ].filter(Boolean);

  for (const url of urls) {
    if (!sourceAllowed(deps.storage, "Discogs", nowOf(deps))) break;
    const outcome = await fetchJson(
      url,
      deps,
      { "User-Agent": DISCOGS_USER_AGENT },
      "Discogs",
    );
    note(probe, outcome, deps, "Discogs");
    if (outcome.kind !== "ok") {
      if (deps.signal) return;
      continue;
    }
    if (!discogsShapeOk(outcome.json)) {
      noteParsed(probe, deps, "Discogs", "schema");
      continue;
    }
    const results: any[] = Array.isArray(outcome.json?.results)
      ? outcome.json.results
      : [];

    // Only trust releases whose title contains our artist (search is fuzzy).
    const relevant = normArtist
      ? results.filter((item) => {
          const t = normalizeText(item.title || "");
          return tokenSubset(normArtist, t) || t.includes(normArtist);
        })
      : [];
    const pool = variant
      ? results.filter((item) => {
          const [credit, ...title] = String(item?.title ?? "").split(" - ");
          return (
            creditMatches(track, credit) &&
            !isDerivativeName(
              item.title,
              `${track.artist} ${track.title} ${track.album}`,
            ) &&
            [track.album, track.title].some(
              (name) =>
                name &&
                identityTitle(name) === identityTitle(title.join(" - ")),
            )
          );
        })
      : relevant.length
        ? relevant
        : results;
    if (!pool.length) {
      noteParsed(probe, deps, "Discogs", "notfound");
      continue;
    }

    const genreCounts = new Map<string, number>();
    const styleCounts = new Map<string, number>();
    for (const item of pool) {
      for (const g of item.genre || [])
        genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
      for (const st of item.style || [])
        styleCounts.set(st, (styleCounts.get(st) || 0) + 1);
    }
    const ranked = styleCounts.size ? styleCounts : genreCounts;
    const labels = [...ranked.entries()]
      .sort((x, y) => y[1] - x[1])
      .map(([name]) => name);
    noteParsed(probe, deps, "Discogs", labels.length ? "ok" : "notfound");
    if (labels.length) {
      // Unrelated fallback pool (nothing matched the artist) is shown but not trusted/cached.
      return {
        genres: labels.slice(0, 5),
        source: "Discogs",
        confidence: variant || relevant.length ? 1 : 0.5,
      };
    }
  }
  return;
}

async function lookupMusicBrainz(
  track: TrackQuery,
  deps: LookupDeps,
  probe: Probe,
  variant?: { title: string; artist: string },
  recordingOnly = false,
): Promise<GenreResult | undefined> {
  if (!track.title || !track.artist) return;
  if (!sourceAllowed(deps.storage, "MusicBrainz", nowOf(deps))) return;
  const headers = { "User-Agent": MB_USER_AGENT };
  const search = await fetchJson(
    mbSearchUrl(variant?.title ?? track.title, variant?.artist ?? track.artist),
    deps,
    headers,
    "MusicBrainz",
    true,
  );
  note(probe, search, deps, "MusicBrainz");
  if (search.kind === "http" && search.stopVariants) probe.stopVariants = true;
  if (search.kind !== "ok") return;
  const recs = parseMbSearch(search.json);
  if (!recs) {
    noteParsed(probe, deps, "MusicBrainz", "schema");
    return;
  }
  const qTitle = normalizeTitle(track.title);
  const qArtist = normalizeText(track.artist);
  const matching = recs.filter((r) => {
    if (r.score < 90) return false;
    if (isDerivativeName(r.title, track.title)) return false;
    if (
      variant
        ? identityTitle(track.title) !== identityTitle(r.title)
        : wordSimilarity(qTitle, normalizeTitle(r.title)) < TITLE_MIN_SIMILARITY
    )
      return false;
    const artists = normalizeText(r.artists.join(" "));
    if (
      variant
        ? !r.artists.some((name) => creditMatches(track, name))
        : !(tokenSubset(qArtist, artists) || artists.includes(qArtist))
    )
      return false;
    if (
      track.durationMs > 0 &&
      r.length &&
      Math.abs(track.durationMs - r.length) > 10000
    )
      return false;
    return true;
  });
  if (!matching.length) {
    noteParsed(probe, deps, "MusicBrainz", "notfound");
    return;
  }
  // Do not borrow recording votes from an ambiguous search result.
  if (
    new Set(matching.map(({ id }) => id)).size === 1 &&
    matching[0].genres.length
  )
    return {
      genres: matching[0].genres,
      source: "MusicBrainz",
      confidence: 0.95,
    };
  if (recordingOnly) return;
  // album-title matches first, then Official before the rest
  const qAlbum = normalizeText(track.album);
  const ranked = matching
    .flatMap((r) => r.releases)
    .map((rel) => ({
      id: rel.id,
      rank:
        (qAlbum && normalizeText(rel.title ?? "") === qAlbum ? 0 : 2) +
        (rel.status === "Official" ? 0 : 1),
    }))
    .sort((x, y) => x.rank - y.rank);
  const releases = [...new Set(ranked.map((x) => x.id))];
  let sawGenres = false;
  for (const id of releases.slice(0, MB_MAX_RELEASE_LOOKUPS)) {
    const lk = await fetchJson(mbReleaseUrl(id), deps, headers, "MusicBrainz");
    note(probe, lk, deps, "MusicBrainz");
    if (lk.kind !== "ok") continue;
    const genres = parseMbGenres(lk.json);
    if (!genres) {
      noteParsed(probe, deps, "MusicBrainz", "schema");
      continue;
    }
    sawGenres = true;
    if (genres.length) {
      noteParsed(probe, deps, "MusicBrainz", "ok");
      const knownLength =
        track.durationMs > 0 && matching.some((m) => m.length);
      const albumHit =
        Boolean(track.album) &&
        wordSimilarity(
          normalizeText(track.album),
          normalizeText(String(lk.json?.title ?? "")),
        ) >= 0.94;
      return {
        genres,
        source: "MusicBrainz",
        confidence: albumHit ? 1 : knownLength ? 0.95 : 0.9,
      };
    }
  }
  noteParsed(
    probe,
    deps,
    "MusicBrainz",
    sawGenres || !releases.length ? "notfound" : "schema",
  );
  return;
}

async function lookupApple(
  track: TrackQuery,
  deps: LookupDeps,
  probe: Probe,
  variant?: { term: string },
): Promise<GenreResult | undefined> {
  if (!track.title || !track.artist) return;
  const term = encodeURIComponent(
    variant?.term ?? `${track.title} ${track.artist}`,
  );
  const evaluate = (item: AppleItem) =>
    variant
      ? evaluateVariantSong(track, item)
      : evaluateAppleCandidate(track, item);
  let results: AppleItem[] = [];
  let appleShapeBad = false;
  for (const country of ["us", "tr"]) {
    if (!sourceAllowed(deps.storage, "Apple Music", nowOf(deps))) break;
    const outcome = await fetchJson(
      `https://itunes.apple.com/search?term=${term}&entity=song&limit=25&country=${country}`,
      deps,
    );
    note(probe, outcome, deps, "Apple Music");
    if (outcome.kind !== "ok") {
      if (deps.signal) return;
      continue;
    }
    const arr = outcome.json?.results;
    if (
      !Array.isArray(arr) ||
      (arr.length > 0 &&
        !arr
          .slice(0, 5)
          .some((r: any) => typeof r?.primaryGenreName === "string"))
    ) {
      appleShapeBad = true;
      noteParsed(probe, deps, "Apple Music", "schema");
      continue;
    }
    noteParsed(probe, deps, "Apple Music", arr.length ? "ok" : "notfound");
    results = results.concat(
      arr.filter((item: unknown) => item && typeof item === "object"),
    );
    // An already matched result need not wait for the second storefront.
    if (deps.signal && results.some((item) => evaluate(item).accept)) break;
  }
  void appleShapeBad;

  const qAlbum = normalizeText(track.album);
  const candidates = results
    .map((item) => ({ item, ev: evaluate(item) }))
    .filter(({ ev }) => ev.accept)
    .sort(
      (x, y) =>
        y.ev.score - x.ev.score || x.ev.durationDiff - y.ev.durationDiff,
    );
  if (!candidates.length) return;

  const winner = candidates[0];
  const tied = candidates.filter(
    (c) => Math.abs(winner.ev.score - c.ev.score) < 0.015,
  );
  const tiedGenres = new Set(
    tied.map((c) => normalizeText(c.item.primaryGenreName || "")),
  );
  let genre = winner.item.primaryGenreName as string;
  if (tiedGenres.size > 1) {
    // Equally plausible releases disagree: prefer the current album, else fail closed.
    const same =
      qAlbum &&
      tied.find((c) =>
        variant
          ? identityTitle(track.album) ===
            identityTitle(c.item.collectionName || "")
          : wordSimilarity(
              qAlbum,
              normalizeText(c.item.collectionName || ""),
            ) >= 0.94,
      );
    if (!same) return;
    genre = same.item.primaryGenreName as string;
  }
  return {
    genres: [genre],
    source: "Apple Music",
    confidence: winner.ev.score,
  };
}

/* ------------------------------------------------------------------ */
/* Cache v2: per-record keys, tiered TTL, negative cache, state machine */
/* ------------------------------------------------------------------ */

export const CACHE_PREFIX = "wtg:v2:";
export const CACHE_INDEX_KEY = "wtg:v2:idx";
export const MAX_ENTRIES = 2000;
export const EVICT_FRACTION = 0.2;
export const INDEX_DEBOUNCE_MS = 500;
export const NEG_BASE_TTL_MS = 60 * 60 * 1000;
export const NEG_MAX_TTL_MS = 24 * 60 * 60 * 1000;
export const NEG_MULTIPLIER = 4;
export const NETWORK_BACKOFF_MS = [2000, 8000, 30000];
const DAY = 24 * 60 * 60 * 1000;

export type CacheRecord = {
  v: 2;
  kind: "genre" | "neg";
  genres: string[];
  source: string;
  confidence: number;
  cachedAt: number;
  /** Fresh window, stored so later threshold changes do not affect old records. */
  ttlMs: number;
  /** Past this age the record is "expired" (still shown as last known when offline/error). */
  staleMaxMs: number;
  appVersion: string;
  migrated?: boolean;
  /** Negative records only. */
  missCount?: number;
  expiresAt?: number;
  lastError?: { at: number; message: string };
};

/** Source x confidence -> fresh / staleMax windows. */
export function ttlFor(
  source: string,
  confidence: number,
): { ttlMs: number; staleMaxMs: number } {
  if (source === "Discogs")
    return confidence >= 0.85
      ? { ttlMs: 7 * DAY, staleMaxMs: 90 * DAY }
      : { ttlMs: 1 * DAY, staleMaxMs: 30 * DAY };
  if (source === "Apple Music")
    return { ttlMs: 30 * DAY, staleMaxMs: 180 * DAY };
  if (source === "MusicBrainz" || source === "Wikidata")
    return { ttlMs: 90 * DAY, staleMaxMs: 365 * DAY };
  // unknown (migrated v1): shortest tier
  return { ttlMs: 1 * DAY, staleMaxMs: 30 * DAY };
}

/** Negative TTL: 1h, x4 per consecutive miss, capped at 24h. */
export function negativeTtlMs(missCount: number): number {
  return Math.min(
    NEG_BASE_TTL_MS * NEG_MULTIPLIER ** Math.max(0, missCount - 1),
    NEG_MAX_TTL_MS,
  );
}

export function v2KeyFor(key: string): string {
  return CACHE_PREFIX + key.replace(/^hermesGenre:/, "");
}

type IndexEntry = { u: number; n: 0 | 1 };
type IndexState = {
  map: Map<string, IndexEntry>;
  timer?: ReturnType<typeof setTimeout>;
};
const indexes = new WeakMap<object, IndexState>();

function loadIndex(storage: StorageLike): IndexState {
  let st = indexes.get(storage);
  if (st) return st;
  st = { map: new Map() };
  indexes.set(storage, st);
  try {
    const raw = storage.getItem(CACHE_INDEX_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      for (const [k, e] of Object.entries(parsed ?? {}) as [string, any][])
        if (e && typeof e.u === "number")
          st.map.set(k, { u: e.u, n: e.n ? 1 : 0 });
      return st;
    }
  } catch {}
  // Index missing/corrupt: rebuild from the records themselves when enumerable.
  try {
    const len = storage.length ?? 0;
    for (let i = 0; i < len; i++) {
      const k = storage.key?.(i);
      if (!k || !k.startsWith(CACHE_PREFIX) || k === CACHE_INDEX_KEY) continue;
      try {
        const rec = JSON.parse(storage.getItem(k) ?? "null");
        st.map.set(k, {
          u: rec?.cachedAt ?? 0,
          n: rec?.kind === "neg" ? 1 : 0,
        });
      } catch {}
    }
  } catch {}
  return st;
}

function writeIndexNow(storage: StorageLike, st: IndexState) {
  if (st.timer) clearTimeout(st.timer);
  st.timer = undefined;
  const obj: Record<string, IndexEntry> = {};
  for (const [k, e] of st.map) obj[k] = e;
  try {
    storage.setItem(CACHE_INDEX_KEY, JSON.stringify(obj));
  } catch {}
}

function scheduleIndex(storage: StorageLike, st: IndexState) {
  if (st.timer) return;
  const t = setTimeout(() => writeIndexNow(storage, st), INDEX_DEBOUNCE_MS);
  (t as { unref?: () => void }).unref?.();
  st.timer = t;
}

/** Write the (debounced) index immediately. Used on teardown and by tests. */
export function flushCacheIndex(storage: StorageLike | undefined) {
  if (!storage) return;
  const st = indexes.get(storage);
  if (st) writeIndexNow(storage, st);
}

function evictOldest(storage: StorageLike, st: IndexState, fraction: number) {
  // negatives go first, then least recently used
  const order = [...st.map.entries()].sort(
    (a, b) => b[1].n - a[1].n || a[1].u - b[1].u,
  );
  const count = Math.max(1, Math.ceil(order.length * fraction));
  for (const [k] of order.slice(0, count)) {
    try {
      storage.removeItem?.(k);
    } catch {}
    st.map.delete(k);
  }
}

function putRecord(
  storage: StorageLike | undefined,
  v2Key: string,
  rec: CacheRecord,
  now: number,
): boolean {
  if (!storage) return false;
  try {
    const st = loadIndex(storage);
    const value = JSON.stringify(rec);
    if (!st.map.has(v2Key) && st.map.size >= MAX_ENTRIES)
      evictOldest(storage, st, EVICT_FRACTION);
    try {
      storage.setItem(v2Key, value);
    } catch {
      // QuotaExceededError: drop the oldest 20 %, retry exactly once, then give up quietly.
      evictOldest(storage, st, EVICT_FRACTION);
      storage.setItem(v2Key, value);
    }
    st.map.set(v2Key, { u: now, n: rec.kind === "neg" ? 1 : 0 });
    scheduleIndex(storage, st);
    return true;
  } catch {
    return false;
  }
}

function dropRecord(storage: StorageLike | undefined, v2Key: string) {
  if (!storage) return;
  try {
    storage.removeItem?.(v2Key);
    const st = loadIndex(storage);
    if (st.map.delete(v2Key)) scheduleIndex(storage, st);
  } catch {}
}

function readRecord(
  storage: StorageLike | undefined,
  key: string,
  now: number,
  appVersion: string,
): CacheRecord | undefined {
  if (!storage || !key) return;
  const v2Key = v2KeyFor(key);
  try {
    const raw = storage.getItem(v2Key);
    if (raw) {
      const rec = JSON.parse(raw);
      if (rec && typeof rec.v === "number" && rec.v > 2) return; // future schema: neither read nor delete
      if (
        rec?.v === 2 &&
        (rec.kind === "neg" ||
          (Array.isArray(rec.genres) && rec.genres.length > 0))
      ) {
        const st = loadIndex(storage);
        const prev = st.map.get(v2Key);
        if (!prev || prev.u !== now) {
          st.map.set(v2Key, { u: now, n: rec.kind === "neg" ? 1 : 0 });
          scheduleIndex(storage, st);
        }
        return rec as CacheRecord;
      }
      dropRecord(storage, v2Key); // corrupt / wrong shape
    }
  } catch {
    dropRecord(storage, v2Key);
  }
  // Lazy v1 migration: v1 key held {genres, confidence, source?}
  try {
    const raw = storage.getItem(key);
    if (!raw) return;
    const old = JSON.parse(raw);
    if (!old || !Array.isArray(old.genres) || !old.genres.length) {
      storage.removeItem?.(key);
      return;
    }
    const confidence = typeof old.confidence === "number" ? old.confidence : 1;
    const { ttlMs, staleMaxMs } = ttlFor("unknown", confidence);
    const rec: CacheRecord = {
      v: 2,
      kind: "genre",
      genres: old.genres,
      source: typeof old.source === "string" ? old.source : "unknown",
      confidence,
      cachedAt: now,
      ttlMs,
      staleMaxMs,
      appVersion,
      migrated: true,
    };
    if (putRecord(storage, v2Key, rec, now)) storage.removeItem?.(key);
    return rec;
  } catch {
    return;
  }
}

export function shouldCache(key: string, result: GenreResult): boolean {
  return (
    Boolean(key) &&
    result.genres.length > 0 &&
    result.confidence >= CACHE_MIN_CONFIDENCE
  );
}

/* ---- lookup state machine ---- */

type NetResult =
  | { kind: "found"; result: GenreResult }
  | { kind: "not_found"; clean: boolean }
  | { kind: "error"; network: boolean };

const inflight = new Map<string, Promise<NetResult>>();
const netFailures = new Map<string, { count: number; until: number }>();

/** Test hook: forget in-flight requests and backoff state. */
export function resetLookupState() {
  inflight.clear();
  netFailures.clear();
  resetBudgets();
}

export function ageLabel(ageMs: number): string {
  const days = Math.max(0, Math.floor(ageMs / DAY));
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

async function network(
  track: TrackQuery,
  deps: LookupDeps,
): Promise<NetResult> {
  const probe: Probe = { answered: 0, failed: 0, typeErrors: 0, schema: 0 };
  const steps: Record<SourceId, () => Promise<GenreResult | undefined>> = {
    discogs: () => lookupDiscogs(track, deps, probe),
    musicbrainz: () => lookupMusicBrainz(track, deps, probe),
    itunes: () => lookupApple(track, deps, probe),
  };
  let result: GenreResult | undefined;
  for (const id of completeSourceOrder(deps.sourceOrder)) {
    result = await steps[id]();
    if (result) break;
  }
  if (result) return { kind: "found", result };
  // schema errors are their own class: never written to the negative cache
  if (probe.failed > 0 || probe.schema > 0)
    return {
      kind: "error",
      network:
        probe.schema === 0 &&
        probe.answered === 0 &&
        probe.typeErrors === probe.failed,
    };
  return { kind: "not_found", clean: true };
}

function okFromRecord(
  rec: CacheRecord,
  now: number,
  state: "fresh" | "stale" | "refreshing" | "offline" | "error",
  extra: Partial<Extract<LookupOutcome, { status: "ok" }>> = {},
): LookupOutcome {
  return {
    status: "ok",
    cached: true,
    state,
    ageDays: Math.floor(Math.max(0, now - rec.cachedAt) / DAY),
    result: {
      genres: rec.genres,
      source: rec.source as GenreResult["source"],
      confidence: rec.confidence,
    },
    ...extra,
  };
}

/** Cache -> Discogs -> Apple Music. Network failure is reported separately from "not found". */
export async function lookupGenres(
  track: TrackQuery,
  deps: LookupDeps,
): Promise<LookupOutcome> {
  // A manual genre always wins and is never written to / overwritten by the cache.
  const manual = getManualGenre(deps.storage, track.uri);
  if (manual)
    return {
      status: "ok",
      result: { genres: [manual], source: "manual", confidence: 1 },
      cached: false,
      state: "fresh",
    };

  const key = cacheKeyFor(track.artist, track.title);
  const now = (deps.now ?? Date.now)();
  const appVersion = deps.appVersion ?? EXTENSION_VERSION;
  const online = deps.isOnline
    ? deps.isOnline()
    : typeof navigator === "undefined" || navigator.onLine !== false;
  const v2Key = key ? v2KeyFor(key) : "";

  let rec = readRecord(deps.storage, key, now, appVersion);
  let good: CacheRecord | undefined;
  if (rec?.kind === "neg") {
    if (rec.appVersion !== appVersion) {
      dropRecord(deps.storage, v2Key); // plugin version changed: forget negatives
      rec = undefined;
    } else if (!deps.force && now < (rec.expiresAt ?? 0)) {
      return {
        status: "not_found",
        state: "not_found",
        cached: true,
        canRetry: true,
        message: MSG_NOT_FOUND,
        retryLabel: MSG_SEARCH_AGAIN,
        missCount: rec.missCount,
      };
    }
  } else if (rec) good = rec;

  const age = good ? now - good.cachedAt : Infinity;
  const withinStaleMax = good ? age <= good.staleMaxMs : false;

  if (good && !deps.force && age <= good.ttlMs && !good.lastError)
    return okFromRecord(good, now, "fresh");
  if (good && !deps.force && age <= good.ttlMs && good.lastError)
    return okFromRecord(good, now, "fresh");

  // offline: never touch the network
  const backoff = key ? netFailures.get(key) : undefined;
  const backingOff = online && !deps.force && backoff && now < backoff.until;
  if (!online || backingOff) {
    if (good)
      return okFromRecord(good, now, "offline", {
        label: `Offline - last known genre (${ageLabel(age)})`,
        canRetry: true,
      });
    return {
      status: "error",
      state: "offline",
      message: online ? MSG_NETWORK_ERROR : MSG_OFFLINE_NONE,
      canRetry: true,
      retryLabel: MSG_RETRY,
    };
  }

  // single flight per track
  let flight = key ? inflight.get(key) : undefined;
  if (!flight) {
    flight = (async (): Promise<NetResult> => {
      const net = await network(track, deps);
      const t = (deps.now ?? Date.now)();
      if (net.kind === "found") {
        if (key) netFailures.delete(key);
        if (shouldCache(key, net.result)) {
          const { ttlMs, staleMaxMs } = ttlFor(
            net.result.source,
            net.result.confidence,
          );
          putRecord(
            deps.storage,
            v2Key,
            {
              v: 2,
              kind: "genre",
              genres: net.result.genres,
              source: net.result.source,
              confidence: net.result.confidence,
              cachedAt: t,
              ttlMs,
              staleMaxMs,
              appVersion,
            },
            t,
          );
        }
      } else if (net.kind === "not_found") {
        if (key) netFailures.delete(key);
        // never replace a good record with a negative one
        if (key && net.clean && !good) {
          const missCount =
            (rec?.kind === "neg" ? (rec.missCount ?? 0) : 0) + 1;
          const ttl = negativeTtlMs(missCount);
          putRecord(
            deps.storage,
            v2Key,
            {
              v: 2,
              kind: "neg",
              genres: [],
              source: "none",
              confidence: 0,
              cachedAt: t,
              ttlMs: ttl,
              staleMaxMs: ttl,
              appVersion,
              missCount,
              expiresAt: t + ttl,
            },
            t,
          );
        }
      } else if (net.network && key) {
        const count = (netFailures.get(key)?.count ?? 0) + 1;
        const step =
          NETWORK_BACKOFF_MS[Math.min(count, NETWORK_BACKOFF_MS.length) - 1];
        netFailures.set(key, { count, until: t + step });
      }
      return net;
    })().finally(() => {
      if (key) inflight.delete(key);
    });
    if (key) inflight.set(key, flight);
  }

  const settle = (net: NetResult): LookupOutcome => {
    const t = (deps.now ?? Date.now)();
    if (net.kind === "found")
      return {
        status: "ok",
        result: net.result,
        cached: false,
        state: "fresh",
      };
    if (net.kind === "not_found") {
      if (good) return okFromRecord(good, t, "stale"); // keep what we know
      return {
        status: "not_found",
        state: "not_found",
        cached: false,
        canRetry: true,
        message: MSG_NOT_FOUND,
        retryLabel: MSG_SEARCH_AGAIN,
      };
    }
    // error: never overwrite or drop the good record; remember the error on it
    if (good) {
      putRecord(
        deps.storage,
        v2Key,
        {
          ...good,
          lastError: { at: t, message: net.network ? "network" : "http" },
        },
        t,
      );
      return okFromRecord(good, t, net.network ? "offline" : "error", {
        label: net.network
          ? `Offline - last known genre (${ageLabel(t - good.cachedAt)})`
          : MSG_UPDATE_FAILED,
        canRetry: true,
      });
    }
    return {
      status: "error",
      state: net.network ? "offline" : "error",
      message: net.network ? MSG_NETWORK_ERROR : MSG_SERVICE_ERROR,
      canRetry: true,
      retryLabel: MSG_RETRY,
    };
  };

  // stale-while-revalidate: show the old genres now, refresh in the background
  if (good && !deps.force && withinStaleMax) {
    return okFromRecord(good, now, "refreshing", {
      label: MSG_REFRESHING,
      refresh: flight.then(settle),
    });
  }
  return settle(await flight);
}

const trackGenreCache = "wtg:genre-cache:v1";
type SavedGenre = GenreResult & { cachedAt: number };

function readTrackGenreCache(
  storage?: StorageLike,
): Record<string, SavedGenre> {
  try {
    const value = JSON.parse(storage?.getItem(trackGenreCache) ?? "null");
    if (value && typeof value === "object" && !Array.isArray(value))
      return { __proto__: null, ...value };
  } catch {}
  return Object.create(null);
}

export function savedTrackGenre(
  track: TrackQuery,
  deps: LookupDeps,
): SavedGenre | undefined {
  const key = cacheKeyFor(track.artist, track.title);
  if (!key) return;
  const cached = readTrackGenreCache(deps.storage)[key];
  if (
    Array.isArray(cached?.genres) &&
    cached.genres.length &&
    cached.genres.every((g) => typeof g === "string" && g.trim()) &&
    typeof cached.source === "string" &&
    Number.isFinite(cached.confidence) &&
    Number.isFinite(cached.cachedAt)
  ) {
    const genres = canonicalGenreNames(cached.genres);
    if (genres.length) return { ...cached, genres };
  }
  const previous = readRecord(
    deps.storage,
    key,
    nowOf(deps),
    EXTENSION_VERSION,
  );
  if (
    previous?.kind !== "genre" ||
    !previous.genres.every((g) => typeof g === "string" && g.trim())
  )
    return;
  const genres = canonicalGenreNames(previous.genres);
  if (!genres.length) return;
  return {
    genres,
    source: previous.source as GenreResult["source"],
    confidence: previous.confidence,
    cachedAt: previous.cachedAt,
  };
}

// Search variants are recall hints, never replacement metadata for identity checks.
const identityTitle = (name: string) =>
  normalizeTitle(stripReleaseSuffix(name));
const artistNamesFor = (track: TrackQuery) => {
  const names = track.artistNames?.length
    ? track.artistNames
    : splitGenreArtists(track.artist);
  const unique = new Map<string, string>();
  for (const artist of names) {
    const key = normalizeText(artist);
    if (key && !unique.has(key)) unique.set(key, artist.trim());
  }
  return [...unique.values()];
};
function creditMatches(track: TrackQuery, candidate: string) {
  if (!candidate || isDerivativeName(candidate, track.artist)) return false;
  const knownLead = artistNamesFor(track)[0];
  const lead = normalizeText(knownLead || track.artist);
  if (!lead) return false;
  if (normalizeText(candidate) === normalizeText(track.artist)) return true;
  const credits = splitGenreArtists(candidate).map(normalizeText);
  const target = splitGenreArtists(knownLead || track.artist).map(
    normalizeText,
  );
  // Match the primary credit, including an intact multi-word band name.
  return target.length > 0 && target.every((name, i) => name === credits[i]);
}
const SPOTIFY_ARTIST_ID = /^[A-Za-z0-9]{22}$/;

/**
 * Identity for the family album channel: the MBID of the artist who is actually
 * playing, resolved from the Spotify artist id (or a verified name), never from
 * the first hit of a name query — that is how «Roosevelt» (nu-disco, DE) became
 * Roosevelt Sykes (piano blues, US) and how «Uyama Hiroto» became nothing at all
 * (MusicBrainz credits 宇山寛人).
 */
async function familyArtistIdentity(track: TrackQuery, deps: LookupDeps) {
  const spotifyId = SPOTIFY_ARTIST_ID.test(track.artistId ?? "")
    ? track.artistId
    : undefined;
  const key = spotifyId ? mbidCacheKey(spotifyId) : "";
  const cached = readCachedIdentity(deps.storage, key, nowOf(deps));
  if (cached) return { identity: cached, offline: false };
  let calls = 0;
  let failed = 0;
  const request = async (url: string) => {
    calls += 1;
    const outcome = await fetchJson(
      url,
      deps,
      { "User-Agent": MB_USER_AGENT },
      "MusicBrainz",
      false,
      "panel",
    );
    if (outcome.kind !== "ok") {
      failed += 1;
      return undefined;
    }
    return outcome.json;
  };
  const identity = await resolveArtistIdentity(
    { name: artistNamesFor(track)[0] || track.artist, spotifyId },
    request,
  );
  if (identity) writeCachedIdentity(deps.storage, key, identity, nowOf(deps));
  // Every identity request failed: this is a transport problem, not a verdict
  // about the artist — the caller may still try the plain name search.
  return { identity, offline: calls > 0 && failed === calls };
}

export async function familyMusicBrainzRecording(
  track: TrackQuery,
  deps: LookupDeps,
) {
  if (
    !track.title ||
    !track.artist ||
    !isOnline() ||
    !sourceAllowed(deps.storage, "MusicBrainz", nowOf(deps))
  )
    return;
  const { identity, offline } = await familyArtistIdentity(track, deps);
  const lead = artistNamesFor(track)[0] || track.artist;
  // Unresolved identity → no row. A same-named stranger's album is worse than
  // an empty column (spec 2.85 rule 1c).
  if (!identity && !offline) return;
  const result = await fetchFamilyMusicBrainz(
    identity
      ? mbArtistRecordingUrl(identity.mbid, track.title)
      : mbSearchUrl(track.title, lead),
    deps,
  );
  const matches = parseMbSearch(result)?.filter(
    (r) =>
      r.score >= 90 &&
      identityTitle(r.title) === identityTitle(track.title) &&
      !isDerivativeName(r.title, track.title) &&
      (!identity ||
        r.artistIds.includes(identity.mbid) ||
        r.artists.some(
          (name) => normalizeText(name) === normalizeText(identity.name),
        ) ||
        r.artists.some(
          (name) => normalizeText(name) === normalizeText(lead),
        )) &&
      (!r.length ||
        !track.durationMs ||
        Math.abs(r.length - track.durationMs) <= 10000),
  );
  const rank = (r: NonNullable<typeof matches>[number]) =>
    r.releases.some(
      (rel) =>
        rel.status === "Official" &&
        identityTitle(rel.title ?? "") === identityTitle(track.album),
    )
      ? 0
      : 1;
  return matches?.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      Math.abs((a.length ?? track.durationMs) - track.durationMs) -
        Math.abs((b.length ?? track.durationMs) - track.durationMs) ||
      b.score - a.score,
  )[0];
}

export async function fetchFamilyMusicBrainz(url: string, deps: LookupDeps) {
  const outcome = await fetchJson(
    url,
    deps,
    { "User-Agent": MB_USER_AGENT },
    "MusicBrainz",
    false,
    "panel",
  );
  return outcome.kind === "ok" ? outcome.json : undefined;
}

function evaluateVariantSong(track: TrackQuery, item: AppleItem): Evaluation {
  const reject = {
    accept: false,
    score: 0,
    reason: "identity",
    durationDiff: Infinity,
  };
  if (
    typeof item.primaryGenreName !== "string" ||
    !item.primaryGenreName.trim() ||
    typeof item.artistName !== "string" ||
    !creditMatches(track, item.artistName) ||
    typeof item.trackName !== "string" ||
    identityTitle(track.title) !== identityTitle(item.trackName) ||
    (item.collectionName != null && typeof item.collectionName !== "string")
  )
    return reject;
  return evaluateAppleCandidate(
    {
      ...track,
      title: stripReleaseSuffix(track.title),
      album: stripReleaseSuffix(track.album),
      artist: item.artistName,
    },
    {
      ...item,
      trackName: stripReleaseSuffix(item.trackName),
      collectionName: stripReleaseSuffix(item.collectionName ?? ""),
    },
  );
}

async function appleResults(
  path: string,
  params: Record<string, string>,
  deps: LookupDeps,
  probe: Probe,
): Promise<any[]> {
  const outcome = await fetchJson(
    `https://itunes.apple.com/${path}?${new URLSearchParams(params)}`,
    deps,
  );
  note(probe, outcome, deps, "Apple Music");
  if (outcome.kind !== "ok") return [];
  const rows = outcome.json?.results;
  noteParsed(
    probe,
    deps,
    "Apple Music",
    !Array.isArray(rows) ? "schema" : rows.length ? "ok" : "notfound",
  );
  return Array.isArray(rows) ? rows : [];
}

async function lookupAlbum(
  track: TrackQuery,
  deps: LookupDeps,
  probe: Probe,
): Promise<GenreResult | undefined> {
  const title = identityTitle(track.album);
  if (!title) return;
  const artist = artistNamesFor(track)[0];
  for (const country of ["us", "tr"]) {
    const search = await appleResults(
      "search",
      {
        term: `${stripReleaseSuffix(track.album)} ${artist ?? ""}`.trim(),
        entity: "album",
        limit: "12",
        country,
      },
      deps,
      probe,
    );
    const candidates = search.filter(
      (row) =>
        Number.isSafeInteger(row?.collectionId) &&
        row.collectionId > 0 &&
        typeof row.collectionName === "string" &&
        identityTitle(row.collectionName) === title &&
        typeof row.artistName === "string" &&
        creditMatches(track, row.artistName),
    );
    const ids = new Set(candidates.map((row) => row.collectionId));
    if (ids.size !== 1) continue;
    const [id] = ids;
    const rows = await appleResults(
      "lookup",
      { id: String(id), country },
      deps,
      probe,
    );
    const entry = rows.find(
      (row) =>
        row?.wrapperType === "collection" &&
        row.collectionId === id &&
        typeof row.primaryGenreName === "string" &&
        row.primaryGenreName.trim(),
    );
    if (entry)
      return {
        genres: [entry.primaryGenreName.trim()],
        source: "album",
        confidence: 0.95,
      };
  }
}

async function lookupArtists(
  track: TrackQuery,
  deps: LookupDeps,
  probe: Probe,
): Promise<GenreResult | undefined> {
  // Keep already answered artists when another artist hangs until the same deadline.
  const names = artistNamesFor(track).slice(0, 8);
  const votes: string[][] = names.map(() => []);
  const read = async (artist: string, index: number) => {
    const key = normalizeText(artist);
    for (const country of ["us", "tr"]) {
      const rows = await appleResults(
        "search",
        { term: artist, entity: "musicArtist", limit: "12", country },
        deps,
        probe,
      );
      const matches = rows.filter(
        (row) =>
          typeof row?.artistName === "string" &&
          normalizeText(row.artistName) === key &&
          typeof row.primaryGenreName === "string" &&
          row.primaryGenreName.trim(),
      );
      const tags = new Map<string, string>(
        matches.map((row) => [
          normalizeText(row.primaryGenreName),
          row.primaryGenreName.trim(),
        ]),
      );
      if (tags.size === 1) {
        votes[index] = [...tags.values()];
        return;
      }
    }
    if (
      deps.signal?.aborted ||
      !sourceAllowed(deps.storage, "MusicBrainz", nowOf(deps))
    )
      return;
    const query = `artist:"${artist.replace(/(["\\])/g, "\\$1")}"`;
    const reply = await fetchJson(
      `https://musicbrainz.org/ws/2/artist?${new URLSearchParams({ query, fmt: "json", limit: "5" })}`,
      deps,
      { "User-Agent": MB_USER_AGENT },
      "MusicBrainz",
    );
    note(probe, reply, deps, "MusicBrainz");
    if (reply.kind !== "ok") return;
    const rows = reply.json?.artists;
    if (!Array.isArray(rows)) {
      noteParsed(probe, deps, "MusicBrainz", "schema");
      return;
    }
    const exact = rows.filter(
      (row) =>
        row?.score >= 90 &&
        typeof row.name === "string" &&
        normalizeText(row.name) === key,
    );
    // Artist search carries crowd-sourced tags; accept only voted tags of an unambiguous profile.
    if (exact.length === 1 && Array.isArray(exact[0].tags))
      votes[index] = (parseMbGenres({ genres: exact[0].tags }) ?? []).filter(
        (name) => name.trim(),
      );
  };
  await Promise.allSettled(names.map(read));
  const scores = new Map<string, { name: string; score: number }>();
  votes.forEach((genres, index) => {
    const seen = new Set<string>();
    genres.forEach((name, rank) => {
      const key = normalizeText(name);
      if (!key || seen.has(key)) return;
      seen.add(key);
      const entry = scores.get(key) ?? { name, score: 0 };
      entry.score += (index === 0 ? 2 : 1) / (rank + 1);
      scores.set(key, entry);
    });
  });
  const genres = [...scores.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ name }) => name);
  if (genres.length) return { genres, source: "artist", confidence: 0.85 };
}

const deezerOrigin = "https://api.deezer.com";

// External JSON via Cosmos where available: Deezer does not allow the renderer origin.
async function deezerJson(path: string, deps: LookupDeps, probe: Probe) {
  if (deps.signal?.aborted) return null;
  const url = `${deezerOrigin}${path}`;
  const cosmos =
    typeof Spicetify === "undefined" ? undefined : Spicetify.CosmosAsync;
  let reply: FetchOutcome;
  if (typeof cosmos?.get === "function") {
    try {
      const pending = cosmos.get(url);
      reply = {
        kind: "ok",
        json: await (deps.signal ? abortable(pending, deps.signal) : pending),
      };
    } catch (error) {
      reply = { kind: "network", error };
    }
  } else if (typeof deps.fetch === "function") {
    reply = await fetchJson(url, deps);
  } else if (typeof globalThis.fetch === "function") {
    reply = await fetchJson(url, {
      ...deps,
      fetch: globalThis.fetch.bind(globalThis),
    });
  } else return null;
  if (deps.signal?.aborted) return null;
  // Deezer returns API errors in successful HTTP bodies, including quota failures.
  if (reply.kind === "ok" && reply.json?.error)
    reply = {
      kind: "http",
      status:
        reply.json.error.code === 4
          ? 429
          : reply.json.error.code === 800
            ? 404
            : 503,
    };
  note(probe, reply, deps, "Deezer");
  return reply.kind === "ok" ? reply.json : null;
}

const deezerId = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

export async function deezerRelatedNames(
  artist: string,
  deps: LookupDeps,
  seed?: TrackQuery,
) {
  if (!artist || !sourceAllowed(deps.storage, "Deezer", nowOf(deps))) return [];
  const probe: Probe = { answered: 0, failed: 0, typeErrors: 0, schema: 0 };
  const search = await deezerJson(
    `/search/artist?${new URLSearchParams({ q: artist })}`,
    deps,
    probe,
  );
  const key = normalizeText(artist);
  const ids = new Set<number>();
  if (Array.isArray(search?.data))
    for (const row of search.data) {
      if (
        deezerId(row?.id) &&
        typeof row.name === "string" &&
        normalizeText(row.name) === key
      )
        ids.add(row.id);
    }
  if (ids.size !== 1 && seed?.title && seed.album && seed.durationMs > 0) {
    // Resolve namesakes only with recording, release and duration evidence.
    const tracks = await deezerJson(
      `/search?${new URLSearchParams({ q: `${seed.title} ${artist}` })}`,
      deps,
      probe,
    );
    const title = identityTitle(seed.title);
    const album = identityTitle(seed.album);
    const verified = new Set<number>();
    if (title && album && Array.isArray(tracks?.data))
      for (const row of tracks.data) {
        if (
          deezerId(row?.artist?.id) &&
          typeof row.artist.name === "string" &&
          normalizeText(row.artist.name) === key &&
          typeof row.title === "string" &&
          identityTitle(row.title) === title &&
          !isDerivativeName(row.title, seed.title) &&
          typeof row.album?.title === "string" &&
          identityTitle(row.album.title) === album &&
          typeof row.duration === "number" &&
          Math.abs(row.duration * 1000 - seed.durationMs) <= 6000
        )
          verified.add(row.artist.id);
      }
    ids.clear();
    for (const id of verified) ids.add(id);
  }
  if (ids.size !== 1 || deps.signal?.aborted) return [];
  const [id] = ids;
  const related = await deezerJson(
    `/artist/${id}/related?limit=8`,
    deps,
    probe,
  );
  if (!Array.isArray(related?.data)) return [];
  return related.data
    .slice(0, 8)
    .flatMap((row: any) =>
      deezerId(row?.id) &&
      row.id !== id &&
      typeof row.name === "string" &&
      row.name.trim()
        ? [row.name.trim()]
        : [],
    ) as string[];
}

function deezerGenres(value: any): string[] {
  const rows = Array.isArray(value) ? value : value?.data;
  if (!Array.isArray(rows)) return [];
  // Deezer localizes names at the proxy exit region. The Pop ID is stable.
  return canonicalGenreNames(
    rows.flatMap((row: any) =>
      typeof row?.name === "string" ? [row.id === 132 ? "Pop" : row.name] : [],
    ),
  );
}

async function deezerAlbumGenres(id: number, deps: LookupDeps, probe: Probe) {
  const album = await deezerJson(`/album/${id}`, deps, probe);
  return album?.id === id ? deezerGenres(album.genres) : [];
}

async function lookupDeezerTrack(
  track: TrackQuery,
  deps: LookupDeps,
  probe: Probe,
  variant: GenreVariant,
  albumIds: Set<number>,
): Promise<GenreResult | undefined> {
  const title = identityTitle(track.title);
  const lead = normalizeText(artistNamesFor(track)[0] ?? "");
  if (!title || !lead) return;
  const json = await deezerJson(
    `/search?${new URLSearchParams({ q: variant.term })}`,
    deps,
    probe,
  );
  if (!json) return;
  if (!Array.isArray(json.data)) {
    noteParsed(probe, deps, "Deezer", "schema");
    return;
  }
  const matches = json.data.filter(
    (row: any) =>
      typeof row?.title === "string" &&
      identityTitle(row.title) === title &&
      typeof row.artist?.name === "string" &&
      normalizeText(row.artist.name) === lead &&
      (!track.durationMs ||
        typeof row.duration !== "number" ||
        Math.abs(track.durationMs - row.duration * 1000) <= 6000),
  );
  // Prefer the requested release when the same recording occurs on multiple albums.
  const album = identityTitle(track.album);
  const row =
    matches.find(
      (row: any) =>
        album &&
        typeof row.album?.title === "string" &&
        identityTitle(row.album.title) === album,
    ) ?? matches[0];
  if (!row) {
    noteParsed(probe, deps, "Deezer", "notfound");
    return;
  }
  const direct = deezerGenres(row.genres);
  if (direct.length)
    return { genres: direct, source: "Deezer", confidence: 0.95 };
  if (deezerId(row.album?.id)) albumIds.add(row.album.id);
}

async function lookupDeezerArtist(
  track: TrackQuery,
  deps: LookupDeps,
  probe: Probe,
): Promise<GenreResult | undefined> {
  const artist = artistNamesFor(track)[0];
  if (!artist) return;
  const search = await deezerJson(
    `/search/artist?${new URLSearchParams({ q: artist })}`,
    deps,
    probe,
  );
  if (!Array.isArray(search?.data)) return;
  const ids = new Set<number>();
  for (const row of search.data) {
    if (
      deezerId(row?.id) &&
      typeof row.name === "string" &&
      normalizeText(row.name) === normalizeText(artist)
    )
      ids.add(row.id);
  }
  if (ids.size !== 1) return; // namesakes are not artist evidence
  const [id] = ids;
  const albums = await deezerJson(`/artist/${id}/albums?limit=3`, deps, probe);
  if (!Array.isArray(albums?.data)) return;
  const albumIds = new Set<number>();
  for (const row of albums.data.slice(0, 3))
    if (deezerId(row?.id)) albumIds.add(row.id);
  const tags = await Promise.all(
    [...albumIds].map((id) => deezerAlbumGenres(id, deps, probe)),
  );
  const genres = deezerGenres(tags.flat().map((name) => ({ name }))).slice(
    0,
    2,
  );
  if (genres.length)
    return { genres, source: "deezer-artist", confidence: 0.85 };
}

/**
 * 2.91 — persist one answered result for a track. Extracted so the consensus
 * pass (see `sources/chip-union.ts`) writes its decision through the same
 * record the ladder uses: the next opening reads the decision out of the cache
 * instead of asking the network again, which is what makes the title stable.
 */
export function rememberTrackGenre(
  track: TrackQuery,
  result: GenreResult,
  deps: LookupDeps,
) {
  try {
    const key = cacheKeyFor(track.artist, track.title);
    if (!key) return;
    const map = readTrackGenreCache(deps.storage);
    map[key] = { ...result, cachedAt: nowOf(deps) };
    const keys = Object.keys(map);
    if (keys.length > MAX_ENTRIES) {
      keys.sort((a, b) => (map[a]?.cachedAt ?? 0) - (map[b]?.cachedAt ?? 0));
      for (const expired of keys.slice(0, keys.length - MAX_ENTRIES))
        delete map[expired];
    }
    deps.storage?.setItem(trackGenreCache, JSON.stringify(map));
  } catch {}
}

/**
 * 2.91 — Deezer's answer for the recording, asked on its own.
 *
 * The ladder stops at the first provider that answers, so a row titled by
 * iTunes never learns what Deezer says — which is how Roosevelt's row could be
 * titled «Ambient» on a day Deezer called the same recording Electronic. This
 * asks the one provider the ladder skipped, and costs at most three reads
 * (search + album), all of them already cached by the ladder's own shapes. It
 * never invents a label: no exact title+lead-artist match, no vote.
 */
export async function deezerTrackOpinion(
  track: TrackQuery,
  deps: LookupDeps,
): Promise<GenreResult | undefined> {
  if (!(deps.isOnline ?? isOnline)()) return undefined;
  if (!sourceAllowed(deps.storage, "Deezer", nowOf(deps))) return undefined;
  const signal = deps.signal;
  if (signal?.aborted) return undefined;
  const probe: Probe = { answered: 0, failed: 0, typeErrors: 0, schema: 0 };
  const albumIds = new Set<number>();
  const variants = genreSearchVariants(
    track.title,
    track.artistNames?.join(", ") || track.artist,
  );
  for (const variant of variants) {
    if (signal?.aborted) break;
    const before = albumIds.size;
    const hit = await lookupDeezerTrack(track, deps, probe, variant, albumIds);
    if (hit) return hit;
    // The recording itself matched: the album ids are the evidence to read, and
    // another spelling cannot say anything more about them.
    if (albumIds.size > before) break;
  }
  for (const id of albumIds) {
    if (signal?.aborted) break;
    const genres = await deezerAlbumGenres(id, deps, probe);
    if (genres.length)
      return { genres, source: "deezer-album", confidence: 0.95 };
  }
  return undefined;
}

const trackLookupStages = {
  itunes: ["Apple Music", lookupApple, 1800],
  musicbrainz: ["MusicBrainz", lookupMusicBrainz, 2200],
  discogs: ["Discogs", lookupDiscogs, 500],
} as const;

/** Search strictly in order; reserve time for later rungs even when an API stalls. */
export async function refreshTrackGenre(track: TrackQuery, deps: LookupDeps) {
  const online = deps.isOnline ?? isOnline;
  const key = cacheKeyFor(track.artist, track.title);
  if (!online() || !key) return;
  return withinGenreDeadline(
    async (deadline) => {
      const variants = genreSearchVariants(
        track.title,
        track.artistNames?.join(", ") || track.artist,
      );
      let appleSongRefused = false;
      let musicBrainzBusy = false;
      const run = async (
        stage: AbortSignal,
        source: string,
        variant: string,
        lookup: (
          deps: LookupDeps,
          probe: Probe,
        ) => Promise<GenreResult | undefined>,
        retry = false,
      ) => {
        const started = performance.now();
        const clock = new AbortController();
        const timer = setTimeout(
          () =>
            clock.abort(new DOMException("Variant timed out", "TimeoutError")),
          source === "MusicBrainz" ? 2200 : 1500,
        );
        const signal = AbortSignal.any([stage, clock.signal]);
        let value: GenreResult | undefined;
        try {
          for (let attempt = 0; attempt < (retry ? 2 : 1); attempt++) {
            if (signal.aborted || !online()) break;
            const probe: Probe = {
              answered: 0,
              failed: 0,
              typeErrors: 0,
              schema: 0,
            };
            value = await lookup({ ...deps, signal }, probe);
            if (value) {
              const genres = canonicalGenreNames(value.genres);
              value = genres.length ? { ...value, genres } : undefined;
            }
            if (deadline.aborted) break;
            const error =
              probe.lastErr ?? (signal.aborted ? "timeout" : undefined);
            diagnose(deps.storage, source, error);
            if (source === "MusicBrainz" && probe.stopVariants)
              musicBrainzBusy = true;
            if (
              source === "Apple Music" &&
              (error === "http401" || error === "http403")
            ) {
              appleSongRefused = true;
              break;
            }
            if (value || !error || signal.aborted || !retry || attempt === 1)
              break;
            await retryDelay(signal);
          }
        } catch (error) {
          if (!signal.aborted) diagnose(deps.storage, source, errorCode(error));
        } finally {
          clearTimeout(timer);
          if (!deadline.aborted)
            deps.onGenreAttempt?.({
              variant,
              provider: sourceLabel(source),
              hit: Boolean(value),
              ms: Math.round(performance.now() - started),
            });
        }
        return signal.aborted ? undefined : value;
      };
      const stage = async (
        ms: number,
        work: (signal: AbortSignal) => Promise<GenreResult | undefined>,
      ) => {
        if (deadline.aborted) return;
        const controller = new AbortController();
        const timer = setTimeout(
          () =>
            controller.abort(
              new DOMException("Stage timed out", "TimeoutError"),
            ),
          ms,
        );
        const signal = AbortSignal.any([deadline, controller.signal]);
        try {
          const result = await work(signal);
          return signal.aborted ? undefined : result;
        } finally {
          clearTimeout(timer);
        }
      };
      const searchVariants = async (
        signal: AbortSignal,
        source: string,
        lookup: (
          track: TrackQuery,
          deps: LookupDeps,
          probe: Probe,
          variant: GenreVariant,
        ) => Promise<GenreResult | undefined>,
        retry = false,
      ) => {
        for (const variant of variants) {
          if (signal.aborted || (source === "Apple Music" && appleSongRefused))
            break;
          if (source === "MusicBrainz" && musicBrainzBusy) break;
          /**
           * 2.97.1 — a source the client never asked (health breaker, settings)
           * says nothing about the recording, so the empty answer it leaves
           * behind must not be remembered (hakem 2.97 #4b).
           */
          if (!sourceAllowed(deps.storage, source, nowOf(deps))) {
            noteWireSkip(deps.wire, source);
            break;
          }
          const hit = await run(
            signal,
            source,
            variant.term,
            (d, probe) => lookup(track, d, probe, variant),
            retry,
          );
          if (!signal.aborted && hit && hit.confidence >= 0.85) return hit;
        }
      };
      const albumIds = new Set<number>();
      const [apple, song, appleMs] = trackLookupStages.itunes;
      let result = await stage(FAST_MS, async (fast) => {
        const appleHit = await withinGenreDeadline(
          (signal) => searchVariants(signal, apple, song, true),
          fast,
          appleMs,
        );
        return (
          appleHit ??
          searchVariants(fast, "Deezer", (t, d, p, v) =>
            lookupDeezerTrack(t, d, p, v, albumIds),
          )
        );
      });
      if (
        !result &&
        albumIds.size &&
        sourceAllowed(deps.storage, "Deezer", nowOf(deps))
      ) {
        result = await stage(1000, async (signal) => {
          for (const id of albumIds) {
            if (signal.aborted) break;
            const hit = await run(
              signal,
              "Deezer",
              String(id),
              async (d, probe) => {
                const genres = await deezerAlbumGenres(id, d, probe);
                if (!genres.length) return;
                noteParsed(probe, d, "Deezer", "ok");
                return { genres, source: "deezer-album", confidence: 0.95 };
              },
            );
            if (hit) return hit;
          }
        });
      }
      for (const id of ["musicbrainz", "discogs"] as const) {
        if (result) break;
        const [source, lookup, ms] = trackLookupStages[id];
        result = await stage(ms, (signal) =>
          searchVariants(signal, source, lookup),
        );
      }
      if (
        !result &&
        track.album &&
        sourceAllowed(deps.storage, "Apple Music", nowOf(deps))
      )
        result = await stage(700, (signal) =>
          run(signal, "album", track.album, (d, p) => lookupAlbum(track, d, p)),
        );
      if (!result)
        result = await stage(1500, (signal) =>
          run(signal, "artist", artistNamesFor(track).join(", "), (d, p) =>
            lookupArtists(track, d, p),
          ),
        );
      if (!result && sourceAllowed(deps.storage, "Deezer", nowOf(deps)))
        result = await stage(1400, (signal) =>
          run(signal, "Deezer", artistNamesFor(track)[0] ?? "", (d, p) =>
            lookupDeezerArtist(track, d, p),
          ),
        );
      if (!result || deadline.aborted) return;
      const saved = savedTrackGenre(track, deps);
      if (isArtistGenre(result.source) && saved && !isArtistGenre(saved.source))
        return saved;
      rememberTrackGenre(track, result, deps);
      return result;
    },
    deps.signal,
    LADDER_MS,
  );
}

/** Upgrade automatic broad results without delaying their first paint. */
export async function refineTrackGenre(
  track: TrackQuery,
  current: GenreResult | undefined,
  deps: LookupDeps,
  recordingOnly = false,
): Promise<GenreResult | undefined> {
  if (
    current?.source === "manual" ||
    current?.source === "local" ||
    !(deps.isOnline ?? isOnline)()
  )
    return;
  if (
    current &&
    rankFamilyGenres(
      current.genres.map((name) => ({ name, source: current.source })),
    ).some(({ broad }) => !broad)
  )
    return;
  return withinGenreDeadline(
    async (signal) => {
      const probe: Probe = { answered: 0, failed: 0, typeErrors: 0, schema: 0 };
      const found = await lookupMusicBrainz(
        track,
        { ...deps, signal },
        probe,
        {
          title: track.title,
          artist: track.artist,
        },
        recordingOnly,
      );
      if (!found || signal.aborted) return;
      const genres = rankFamilyGenres(
        canonicalGenreNames(found.genres).map((name) => ({
          name,
          source: found.source,
        })),
      )
        .filter(({ broad }) => !broad)
        .map(({ name }) => name);
      if (genres.length) return { ...found, genres };
      if (!current || current.source === found.source) return;
      // Only credit a second provider for labels it independently returned;
      // unrelated labels must never inherit the corroboration.
      const confirmed = new Set(
        canonicalGenreNames(found.genres).map(normalizeText),
      );
      const shared = current.genres.filter((name) =>
        confirmed.has(normalizeText(name)),
      );
      if (shared.length)
        return { ...current, genres: shared, corroboratedBy: [found.source] };
    },
    deps.signal,
    2200,
  );
}

export const trackGenreIsStale = (cached: SavedGenre, now = Date.now()) =>
  now - cached.cachedAt >= GENRE_TTL;

/** Fixed recording query: same endpoint/parser as the chip ladder, no user data. */
export const CANARY_MB_URL = mbSearchUrl("Creep", "Radiohead");

export async function runCanary(
  deps: LookupDeps,
): Promise<{ MusicBrainz: HealthCode } | null> {
  const t = nowOf(deps);
  if (!canaryDue(deps.storage, t)) return null;
  markCanary(deps.storage, t);
  const source = "MusicBrainz";
  if (!sourceAllowed(deps.storage, source, t))
    return { MusicBrainz: "network" };
  const outcome = await fetchJson(
    CANARY_MB_URL,
    deps,
    { "User-Agent": MB_USER_AGENT },
    source,
  );
  if (outcome.kind === "ok") {
    const match = parseMbSearch(outcome.json)?.some(
      (recording) =>
        normalizeText(recording.title) === "creep" &&
        recording.artists.some(
          (artist) => normalizeText(artist) === "radiohead",
        ),
    );
    const code = match ? "ok" : "schema";
    recordHealth(deps.storage, source, code, nowOf(deps));
    return { MusicBrainz: code };
  }
  const probe: Probe = { answered: 0, failed: 0, typeErrors: 0, schema: 0 };
  note(probe, outcome, deps, source);
  return {
    MusicBrainz:
      outcome.kind === "network"
        ? "network"
        : outcome.status === 429
          ? "http429"
          : outcome.status >= 500 || outcome.status === 0
            ? "http5xx"
            : "http4xx",
  };
}

export {
  reserveSlot,
  BUDGETS,
  MB_SLOT_GAP_MS,
  MB_MIN_GAP_MS,
} from "./sources/budget";
export {
  recordHealth,
  sourceAllowed,
  sourceStatus,
  getBreaker,
  evaluate as evaluateHealth,
  HEALTH_KEY,
} from "./sources/health";
export {
  parseMbSearch,
  parseMbGenres,
  MB_USER_AGENT,
} from "./sources/musicbrainz";
