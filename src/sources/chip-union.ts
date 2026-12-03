import {
  normalizeText,
  refineTrackGenre,
  refreshTrackGenre,
  type GenreResult,
  type LookupDeps,
  type TrackQuery,
} from "../utils";
import { canonicalGenreNames } from "./deezer-genre-names";

export type ChipEvidence = { name: string; result: GenreResult };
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
): ChipEvidence[] {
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
  if (previous && observedAt !== undefined && previous.at > observedAt)
    add(previous.result);
  else if (result) add(result);
  for (const { result: evidence } of tracks.values()) add(evidence);
  return [...chips.values()];
}

/** Cold and explicit retries retain the full ladder; warm siblings probe only the recording. */
export async function lookupChipGenre(track: TrackQuery, deps: LookupDeps) {
  if (!deps.force && hasArtistSiblingEvidence(track, deps))
    return refineTrackGenre(track, undefined, deps, true);
  return refreshTrackGenre(track, deps);
}
