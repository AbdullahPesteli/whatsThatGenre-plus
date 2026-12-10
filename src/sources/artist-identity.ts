/**
 * Artist identity: resolve a MusicBrainz artist MBID from an IDENTITY anchor
 * (Spotify/Deezer artist URL, track ISRC) instead of a display name.
 *
 * Why: a name query for «Roosevelt» answers Roosevelt Sykes (piano blues, US)
 * while the track's artist is the German nu-disco producer; a name query for
 * «Uyama Hiroto» answers nothing at all because MusicBrainz credits 宇山寛人.
 * Both cases are identity problems, not search problems, so this module only
 * accepts an answer that is proven to be the same artist:
 *
 *   1. `url`  — /ws/2/url?resource=<spotify|deezer artist url>&inc=artist-rels
 *               (an exact identity link, no name involved)
 *   2. `ad`   — name search (artist:, then alias: for non-Latin scripts) whose
 *               candidate survives verification: genre/tag overlap with the
 *               seed's known genres (and a unique name match when there is no
 *               genre evidence to check)
 *   3. `isrc` — /ws/2/recording?query=isrc:<isrc> → artist-credit ids; the ISRC
 *               comes from the playing track itself, so it is identity too
 *   4. null   — nothing was proven: the caller hides the row rather than credit
 *               a same-named stranger.
 *
 * Pure helpers only (URL builders + parsers + verification). The network, the
 * 1 req/s MusicBrainz budget and the 30-day MBID cache live in src/utils.ts.
 */

const MB = "https://musicbrainz.org/ws/2";

const text = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

const rows = (value: unknown): any[] => (Array.isArray(value) ? value : []);

export const MBID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const mbidOf = (value: unknown): string | undefined => {
  const id = text(value);
  return MBID_PATTERN.test(id) ? id : undefined;
};

/** Same normalisation as utils.normalizeText, duplicated to keep this module import-free. */
export function foldName(value: string): string {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

const escaped = (value: string) => value.replace(/(["\\])/g, "\\$1");

/* ------------------------------------------------------------------ */
/* URL builders                                                        */
/* ------------------------------------------------------------------ */

export const spotifyArtistUrl = (id: string) =>
  `https://open.spotify.com/artist/${encodeURIComponent(id)}`;

export const deezerArtistUrl = (id: string | number) =>
  `https://www.deezer.com/artist/${encodeURIComponent(String(id))}`;

export const mbUrlRelationUrl = (resource: string) =>
  `${MB}/url?resource=${encodeURIComponent(resource)}&inc=artist-rels&fmt=json`;

/** `artist:` matches the artist's own name, `alias:` matches any alias (宇山寛人 ← "Uyama Hiroto"). */
export const mbArtistSearchUrl = (
  name: string,
  field: "artist" | "alias" = "artist",
  limit = 5,
) =>
  `${MB}/artist?query=${encodeURIComponent(`${field}:"${escaped(name)}"`)}&fmt=json&limit=${limit}`;

export const mbArtistDetailUrl = (mbid: string) =>
  `${MB}/artist/${encodeURIComponent(mbid)}?inc=genres+tags+url-rels&fmt=json`;

/** ISRC → recordings with artist-credit (the /isrc/<id> resource omits credits). */
export const mbIsrcRecordingUrl = (isrc: string, limit = 5) =>
  `${MB}/recording?query=${encodeURIComponent(`isrc:${isrc}`)}&fmt=json&limit=${limit}`;

/** Recording search scoped to one artist MBID — identity-first replacement for name queries. */
export const mbArtistRecordingUrl = (mbid: string, title: string) =>
  `${MB}/recording?query=${encodeURIComponent(
    title ? `recording:"${escaped(title)}" AND arid:${mbid}` : `arid:${mbid}`,
  )}&fmt=json&limit=25`;

/* ------------------------------------------------------------------ */
/* Parsers                                                             */
/* ------------------------------------------------------------------ */

export type MbArtistRef = {
  id: string;
  name: string;
  type?: string;
  country?: string;
  disambiguation?: string;
};

const refFrom = (artist: any): MbArtistRef | undefined => {
  const id = mbidOf(artist?.id);
  if (!id) return undefined;
  return {
    id,
    name: text(artist?.name),
    type: text(artist?.type) || undefined,
    country: text(artist?.country) || undefined,
    disambiguation: text(artist?.disambiguation) || undefined,
  };
};

/** Artists behind a URL relation payload (`/ws/2/url?...&inc=artist-rels`). */
export function parseUrlRelationArtists(json: any): MbArtistRef[] {
  const seen = new Set<string>();
  const out: MbArtistRef[] = [];
  for (const relation of rows(json?.relations)) {
    const artist = relation?.artist;
    const ref = refFrom(artist);
    if (!ref || seen.has(ref.id)) continue;
    // URL relations point at artists only; ignore any other target type.
    if (
      text(relation?.["target-type"]) &&
      text(relation["target-type"]) !== "artist"
    )
      continue;
    seen.add(ref.id);
    out.push(ref);
  }
  return out;
}

export type ArtistCandidate = MbArtistRef & {
  score: number;
  genres: string[];
  tags: string[];
  aliases: string[];
  urls: string[];
};

const candidateFrom = (artist: any, score = 0): ArtistCandidate | undefined => {
  const ref = refFrom(artist);
  if (!ref) return undefined;
  return {
    ...ref,
    score: Number(score) || 0,
    genres: rows(artist?.genres)
      .map((g) => text(g?.name))
      .filter(Boolean),
    tags: rows(artist?.tags)
      .map((t) => text(t?.name))
      .filter(Boolean),
    aliases: rows(artist?.aliases)
      .map((a) => text(a?.name))
      .filter(Boolean),
    urls: rows(artist?.relations)
      .map((r) => text(r?.url?.resource))
      .filter(Boolean),
  };
};

/** `/ws/2/artist?query=...` payloads. */
export function parseArtistSearch(json: any): ArtistCandidate[] {
  return rows(json?.artists)
    .map((artist) => candidateFrom(artist, artist?.score))
    .filter((c): c is ArtistCandidate => Boolean(c));
}

/** `/ws/2/artist/<mbid>?inc=genres+tags+url-rels` payload. */
export function parseArtistDetail(json: any): ArtistCandidate | undefined {
  if (!json || typeof json !== "object") return undefined;
  const candidate = candidateFrom({ ...json, score: 100 });
  if (!candidate) return undefined;
  // Detail payloads expose URL relations directly (relations[].url.resource).
  candidate.urls = [
    ...candidate.urls,
    ...rows(json?.relations)
      .map((r) => text(r?.url?.resource))
      .filter(Boolean),
  ];
  return candidate;
}

/**
 * The artist's own genre vocabulary, in the order MusicBrainz itself weights
 * it: the curated `genres` first, then `tags` by how many people agreed on
 * them. This is the one extra read the TÜR column needs (2.88): the playing
 * track's provider answer is only the bucket («Hip-Hop/Rap»), so the fine
 * genres of a seed — «instrumental hip hop», «jazz rap» — only exist on the
 * artist's identity, never on the track.
 */
export function parseArtistTags(json: any): string[] {
  if (!json || typeof json !== "object") return [];
  const weighted: { name: string; count: number; curated: boolean }[] = [];
  for (const [key, curated] of [
    ["genres", true],
    ["tags", false],
  ] as const) {
    rows(json?.[key]).forEach((row, at) => {
      const name = text(row?.name);
      if (!name) return;
      const count = Number(row?.count);
      weighted.push({
        name,
        // A curated genre outranks any tag; inside a list the count decides,
        // and the payload's own order breaks ties (it is stable in JSON).
        count: Number.isFinite(count) ? count : -at,
        curated,
      });
    });
  }
  weighted.sort(
    (a, b) =>
      Number(b.curated) - Number(a.curated) ||
      b.count - a.count ||
      a.name.localeCompare(b.name),
  );
  const seen = new Set<string>();
  const out: string[] = [];
  for (const { name } of weighted) {
    const folded = foldName(name);
    if (!folded || seen.has(folded)) continue;
    seen.add(folded);
    out.push(name);
  }
  return out;
}

/**
 * Artist ids credited on the recordings an ISRC resolves to. The ISRC belongs
 * to the track the user is playing, so its credit is identity evidence.
 */
export function parseIsrcRecordingArtists(json: any): MbArtistRef[] {
  const seen = new Set<string>();
  const out: MbArtistRef[] = [];
  for (const recording of rows(json?.recordings)) {
    for (const credit of rows(recording?.["artist-credit"])) {
      const ref = refFrom(credit?.artist ?? credit);
      if (!ref || seen.has(ref.id)) continue;
      seen.add(ref.id);
      out.push(ref);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Verification                                                        */
/* ------------------------------------------------------------------ */

/** Everything a candidate says about its own genres. */
export function artistGenreNames(candidate: ArtistCandidate): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of [...candidate.genres, ...candidate.tags]) {
    const folded = foldName(name);
    if (!folded || seen.has(folded)) continue;
    seen.add(folded);
    out.push(name);
  }
  return out;
}

/**
 * Genre overlap, phrase-aware: a seed genre matches the same phrase inside a
 * longer MusicBrainz tag ("hip hop" ⊂ "instrumental hip-hop") but never a mere
 * prefix ("dub" ✗ "dubstep").
 */
export function genreOverlap(
  seedGenres: readonly string[],
  names: readonly string[],
): { seed: string; mb: string } | undefined {
  const foldedNames = names.map((name) => foldName(name)).filter(Boolean);
  for (const seed of seedGenres) {
    const folded = foldName(seed);
    if (!folded) continue;
    const hit = foldedNames.find(
      (name) =>
        name === folded ||
        name.startsWith(`${folded} `) ||
        name.endsWith(` ${folded}`) ||
        name.includes(` ${folded} `),
    );
    if (hit) return { seed, mb: hit };
  }
  return undefined;
}

/** Candidate carries the queried name either as its own name or as an alias. */
export function nameMatches(
  candidate: ArtistCandidate,
  input: string,
  mode: "name" | "alias" | "any" = "any",
): boolean {
  const target = foldName(input);
  if (!target) return false;
  const own = foldName(candidate.name) === target;
  const alias = candidate.aliases.some((a) => foldName(a) === target);
  if (mode === "name") return own;
  if (mode === "alias") return own || alias;
  return own || alias;
}

/* ------------------------------------------------------------------ */
/* Resolution                                                          */
/* ------------------------------------------------------------------ */

export type IdentityInput = {
  /** Name as the player shows it (Spotify/Deezer spelling). */
  name: string;
  /** Spotify artist id of the playing track — the strongest anchor. */
  spotifyId?: string;
  /** Deezer artist id, when the app resolved one. */
  deezerId?: string | number;
  /** ISRC of the playing track, when known (Deezer exposes it). */
  isrc?: string;
  /** Genres the seed is already known to carry (owner/detail evidence). */
  seedGenres?: readonly string[];
};

export type IdentityMethod = "url" | "ad" | "isrc";

export type ArtistIdentity = {
  mbid: string;
  name: string;
  method: IdentityMethod;
  /** One-line, log-friendly reason the answer was accepted. */
  evidence: string;
};

export type IdentityRequest = (url: string) => Promise<any | undefined>;

const cleanGenres = (genres?: readonly string[]) =>
  (genres ?? []).map(text).filter(Boolean);

/** Pick a URL-relation answer. Deezer ids come from a name search, so they must also carry the name. */
function pickUrlRef(
  refs: MbArtistRef[],
  name: string,
  requireName: boolean,
): MbArtistRef | undefined {
  if (!refs.length) return undefined;
  if (!requireName) return refs[0];
  const target = foldName(name);
  return refs.find((ref) => foldName(ref.name) === target);
}

async function searchCandidates(
  name: string,
  field: "artist" | "alias",
  request: IdentityRequest,
): Promise<ArtistCandidate[]> {
  const json = await request(mbArtistSearchUrl(name, field));
  return parseArtistSearch(json);
}

async function verifyCandidates(
  candidates: ArtistCandidate[],
  input: { name: string; seedGenres: readonly string[]; alias: boolean },
  request: IdentityRequest,
): Promise<ArtistIdentity | undefined> {
  // Alias hits are attested by the query itself (search payloads carry no alias
  // list), so they are only accepted with genre evidence; a name hit must carry
  // the queried name (or an alias the payload happened to include).
  if (input.alias && !input.seedGenres.length) return undefined;
  const eligible = input.alias
    ? candidates
    : candidates.filter((candidate) =>
        nameMatches(candidate, input.name, "name"),
      );
  if (!eligible.length) return undefined;
  const seen = new Set<string>();
  const accepted: ArtistIdentity[] = [];
  for (const candidate of eligible.slice(0, 2)) {
    if (seen.has(candidate.id)) continue;
    seen.add(candidate.id);
    const detail = (await request(mbArtistDetailUrl(candidate.id))) ?? null;
    const merged = detail
      ? { ...candidate, ...parseArtistDetail(detail) }
      : candidate;
    const overlap = genreOverlap(input.seedGenres, artistGenreNames(merged));
    if (input.seedGenres.length) {
      if (!overlap) continue;
      accepted.push({
        mbid: merged.id,
        name: merged.name,
        method: "ad",
        evidence: `${input.alias ? "alias" : "name"} match + genre overlap: ${overlap.seed} ≈ ${overlap.mb}`,
      });
    } else {
      accepted.push({
        mbid: merged.id,
        name: merged.name,
        method: "ad",
        evidence: "name match (single candidate)",
      });
    }
  }
  // Two different artists both survive verification: the name is not identity here.
  const unique = new Map(accepted.map((a) => [a.mbid, a]));
  return unique.size === 1 ? [...unique.values()][0] : undefined;
}

/**
 * Resolve one artist. Returns null when nothing was proven — the caller must
 * then hide the row instead of crediting a same-named artist.
 */
export async function resolveArtistIdentity(
  input: IdentityInput,
  request: IdentityRequest,
): Promise<ArtistIdentity | null> {
  const name = text(input.name);
  if (!name) return null;
  const seedGenres = cleanGenres(input.seedGenres);

  // 1. Identity links (no name involved).
  const anchors: {
    resource: string;
    label: string;
    requireName: boolean;
  }[] = [];
  const spotifyId = text(input.spotifyId);
  if (spotifyId) {
    anchors.push({
      resource: spotifyArtistUrl(spotifyId),
      label: `spotify url ${spotifyId}`,
      // The id comes from the playing track itself.
      requireName: false,
    });
  }
  const deezerId = input.deezerId == null ? "" : text(String(input.deezerId));
  if (deezerId) {
    anchors.push({
      resource: deezerArtistUrl(deezerId),
      label: `deezer url ${deezerId}`,
      // A Deezer id typed from a name search can be a stranger's id.
      requireName: true,
    });
  }
  for (const anchor of anchors) {
    const refs = parseUrlRelationArtists(
      await request(mbUrlRelationUrl(anchor.resource)),
    );
    const ref = pickUrlRef(refs, name, anchor.requireName);
    if (ref) {
      return {
        mbid: ref.id,
        name: ref.name,
        method: "url",
        evidence: `${anchor.label} → ${ref.name}${ref.type ? ` (${ref.type}${ref.country ? `, ${ref.country}` : ""})` : ""}`,
      };
    }
  }

  // 2. Name, then alias (Latin-script input, non-Latin MusicBrainz name).
  const byName = await verifyCandidates(
    await searchCandidates(name, "artist", request),
    { name, seedGenres, alias: false },
    request,
  );
  if (byName) return byName;
  const byAlias = await verifyCandidates(
    await searchCandidates(name, "alias", request),
    { name, seedGenres, alias: true },
    request,
  );
  if (byAlias) return byAlias;

  // 3. ISRC of the playing track.
  //
  // 2.90 — an ISRC names a recording, not a person: its `artist-credit` also
  // carries featured and joint credits, and a compilation's credit can name a
  // stranger. MusicBrainz answers this search without any name filter, so the
  // first credit was accepted even when the name had nothing to do with the
  // seed (`refs[0]`). The identity must still be the *same* artist by name: no
  // match, no identity — an unresolvable seed is better than a wrong one.
  const isrc = text(input.isrc);
  if (isrc) {
    const refs = parseIsrcRecordingArtists(
      await request(mbIsrcRecordingUrl(isrc)),
    );
    const target = foldName(name);
    const ref =
      refs.find((candidate) => foldName(candidate.name) === target) ??
      refs.find(
        (candidate) =>
          target &&
          foldName(candidate.name).includes(target) &&
          refs.filter((other) => foldName(other.name).includes(target))
            .length === 1,
      );
    if (ref)
      return {
        mbid: ref.id,
        name: ref.name,
        method: "isrc",
        evidence: `isrc ${isrc} → ${ref.name}`,
      };
  }

  // 4. Nothing proven.
  return null;
}

/* ------------------------------------------------------------------ */
/* Cache: wtg:mbid:<spotifyId>, 30 days                                */
/* ------------------------------------------------------------------ */

export const MBID_CACHE_PREFIX = "wtg:mbid:";
export const MBID_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const mbidCacheKey = (spotifyId: string) =>
  MBID_CACHE_PREFIX + spotifyId;

type MbidStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export function readCachedIdentity(
  storage: MbidStorage | undefined,
  key: string,
  now: number,
): ArtistIdentity | null {
  if (!storage || !key) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const record = JSON.parse(raw);
    if (!record || typeof record !== "object") return null;
    const mbid = mbidOf(record.mbid);
    const at = Number(record.at);
    if (!mbid || !Number.isFinite(at)) return null;
    if (now - at > MBID_TTL_MS) return null;
    if (!["url", "ad", "isrc"].includes(record.method)) return null;
    return {
      mbid,
      name: text(record.name),
      method: record.method,
      evidence: `${text(record.evidence)} (cached)`,
    };
  } catch {
    return null;
  }
}

export function writeCachedIdentity(
  storage: MbidStorage | undefined,
  key: string,
  identity: ArtistIdentity,
  now: number,
): void {
  if (!storage || !key) return;
  try {
    storage.setItem(
      key,
      JSON.stringify({
        mbid: identity.mbid,
        name: identity.name,
        method: identity.method,
        evidence: identity.evidence,
        at: now,
      }),
    );
  } catch {
    /* quota: the cache is best-effort, the answer is not */
  }
}
