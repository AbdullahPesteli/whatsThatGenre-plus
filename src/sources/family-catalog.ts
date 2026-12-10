import {
  familyMusicBrainzRecording,
  fetchFamilyMusicBrainz,
  normalizeText,
  type LookupDeps,
  type TrackQuery,
} from "../utils";
import {
  withinDiscoveryBudget,
  entityId,
  type DiscoveryGraphQL,
} from "./genre-discovery";
import { spotifyImage } from "./genre-info";
import type { GenreEvidence } from "./family-evidence";

const root = "https://musicbrainz.org/ws/2";
const rows = (x: unknown): any[] => (Array.isArray(x) ? x : []);
/**
 * A search row's track object. The persisted `searchTracks` reply has always
 * been `items[].item.data`; live clients have also answered with the payload
 * one wrapper up (`items[].data`). Both carry the same track fields, so accept
 * either instead of losing every row to a wrapper difference.
 */
const searchRow = (item: any): any => {
  const inner = item?.item?.data ?? item?.data ?? item?.item;
  return inner && typeof inner === "object" ? inner : undefined;
};
const mbid = (x: unknown): x is string =>
  typeof x === "string" &&
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const text = (x: unknown) => (typeof x === "string" ? x.trim() : "");
const searchTracks = {
  name: "searchTracks",
  operation: "query",
  value: null,
  sha256Hash:
    "bc1ca2fcd0ba1013a0fc88e6cc4f190af501851e3dafd3e1ef85840297694428",
};

export function familyStage<T>(
  life: AbortSignal,
  ms: number,
  work: (s: AbortSignal) => Promise<T>,
) {
  return withinDiscoveryBudget(async (budget) => {
    const signal = AbortSignal.any([life, budget]);
    if (!signal.aborted) return work(signal);
  }, ms);
}

export function readFamilyCatalog(
  track: TrackQuery,
  deps: LookupDeps,
  life: AbortSignal,
) {
  // Identity-first: the recording lookup now resolves the artist MBID first
  // (URL relation / verified name / ISRC), so one cold answer costs up to three
  // MusicBrainz requests at the 1 req/s budget instead of the single name query.
  const mb = familyStage(life, 5200, (s) =>
    familyMusicBrainzRecording(track, { ...deps, signal: s }),
  );
  const tags = mb.then((rec) =>
    rec && mbid(rec.id)
      ? familyStage(life, 2100, (s) =>
          fetchFamilyMusicBrainz(
            `${root}/recording/${rec.id}?inc=genres+tags&fmt=json`,
            { ...deps, signal: s },
          ),
        )
      : undefined,
  );
  const release = mb.then((rec) => {
    const id = rec?.releases.find(
      (r) =>
        mbid(r.id) &&
        r.status === "Official" &&
        normalizeText(r.title ?? "") === normalizeText(track.album),
    )?.id;
    if (id)
      return familyStage(life, 3200, (s) =>
        fetchFamilyMusicBrainz(
          `${root}/release/${id}?inc=recordings+labels+artist-credits&fmt=json`,
          { ...deps, signal: s },
        ),
      );
  });
  const genres = tags.then((recording): GenreEvidence[] => [
    // Only accept positive votes on recognized genre tags, not free-form mood or geographic tags.
    ...rows(recording?.genres)
      .filter((g) => mbid(g?.id) && text(g?.name) && Number(g?.count) > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 12)
      .map((g) => ({ name: text(g.name), source: "MusicBrainz" })),
  ]);
  const neighborhood = release.then(async (data) => {
    const rec = await mb;
    const recordings = (release: any) =>
      rows(release?.media).flatMap((m) =>
        rows(m?.tracks).map((t) => t?.recording),
      );
    const album = recordings(data);
    if (!rec || !album.some((r) => r?.id === rec.id)) return [];
    const label = rows(data?.["label-info"])
      .map((x) => x?.label)
      .find((x) => mbid(x?.id) && x?.type === "Original Production");
    const labelReleases = label
      ? await familyStage(life, 2300, (s) =>
          fetchFamilyMusicBrainz(
            `${root}/release?label=${label.id}&inc=recordings+artist-credits+labels&status=official&limit=3&fmt=json`,
            { ...deps, signal: s },
          ),
        )
      : undefined;
    const nearby = rows(labelReleases?.releases)
      .filter((r) =>
        rows(r?.["label-info"]).some((l) => l?.label?.id === label?.id),
      )
      .flatMap((r) => recordings(r).slice(0, 2));
    const seen = new Set([rec.id]);
    return [
      ...album.slice(0, 14).map((r) => ({ r, reason: "album" as const })),
      ...nearby.map((r) => ({ r, reason: "label" as const })),
    ].flatMap(({ r, reason }) => {
      const name = text(r?.title),
        artist = text(
          r?.["artist-credit"]?.[0]?.artist?.name ??
            r?.["artist-credit"]?.[0]?.name,
        );
      if (!mbid(r?.id) || !name || !artist || seen.has(r.id)) return [];
      seen.add(r.id);
      return [{ name, artist, reason }];
    });
  });
  return { genres, neighborhood };
}

export async function resolveFamilyRecording(
  api: DiscoveryGraphQL | undefined,
  row: { name: string; artist: string; reason: "album" | "label" },
  signal: AbortSignal,
) {
  const result: any = await api?.Request?.(
    api.Definitions?.searchTracks ?? searchTracks,
    {
      searchTerm: `${row.name} ${row.artist}`,
      offset: 0,
      limit: 5,
      includeAudiobooks: false,
      includeAuthors: false,
      includePreReleases: false,
      numberOfTopResults: 5,
    },
    undefined,
    undefined,
    signal,
  );
  if (signal.aborted || result?.errors?.length) return;
  for (const item of rows(result?.data?.searchV2?.tracksV2?.items)) {
    const track = searchRow(item);
    if (
      !/^spotify:track:[A-Za-z0-9]{22}$/.test(track?.uri ?? "") ||
      track?.playability?.playable === false ||
      normalizeText(text(track?.name)) !== normalizeText(row.name)
    )
      continue;
    const credit = rows(track?.artists?.items).find(
      (a) =>
        normalizeText(text(a?.profile?.name)) === normalizeText(row.artist),
    );
    const spotifyId = entityId(credit?.uri, "artist");
    if (!spotifyId) continue;
    const sources = rows(track.albumOfTrack?.coverArt?.sources);
    const image = sources.map((s) => spotifyImage(s?.url)).find(Boolean);
    const attribution = { reason: row.reason, source: "MusicBrainz" };
    const uri = text(track.albumOfTrack?.uri),
      name = text(track.albumOfTrack?.name);
    const album =
      /^spotify:album:[a-zA-Z0-9]{22}$/.test(uri) && name
        ? { uri, name, image, ...attribution }
        : undefined;
    return {
      artist: { spotifyId, name: text(credit.profile.name), ...attribution },
      track: {
        uri: text(track.uri),
        name: text(track.name),
        image,
        artistId: spotifyId,
        artistName: text(credit.profile.name),
        duration:
          typeof track.duration?.totalMilliseconds === "number"
            ? track.duration.totalMilliseconds
            : undefined,
        ...attribution,
      },
      album,
    };
  }
}

/**
 * One real row per artist when the artist-overview query does not answer.
 *
 * The neighbour list is built from each candidate's top tracks, so a slow or
 * failing overview leaves the panel with "no neighbours" while the artists
 * themselves are already known. A track search on the artist's own name is the
 * cheap second rung: the credit is matched by Spotify id, never by name, so a
 * different script (MusicBrainz credits 宇山寛人, Spotify says Uyama Hiroto)
 * cannot lose the row.
 */
export async function artistNeighbourTrack(
  api: DiscoveryGraphQL | undefined,
  artist: { spotifyId: string; name: string },
  attribution: { reason: "related" | "fine" | "broad"; source: string },
  signal: AbortSignal,
  seedUri?: string,
) {
  const result: any = await api?.Request?.(
    api.Definitions?.searchTracks ?? searchTracks,
    {
      searchTerm: artist.name,
      offset: 0,
      limit: 5,
      includeAudiobooks: false,
      includeAuthors: false,
      includePreReleases: false,
      numberOfTopResults: 5,
    },
    undefined,
    undefined,
    signal,
  );
  if (signal.aborted || result?.errors?.length) return;
  for (const item of rows(result?.data?.searchV2?.tracksV2?.items)) {
    const track = searchRow(item);
    const uri = text(track?.uri),
      name = text(track?.name);
    if (
      !/^spotify:track:[a-zA-Z0-9]{22}$/.test(uri) ||
      uri === seedUri ||
      track?.playability?.playable === false ||
      !name
    )
      continue;
    const credit = rows(track?.artists?.items).find(
      (a) => entityId(a?.uri, "artist") === artist.spotifyId,
    );
    if (!credit) continue;
    const sources = rows(track.albumOfTrack?.coverArt?.sources);
    const image = sources.map((s) => spotifyImage(s?.url)).find(Boolean);
    const albumUri = text(track.albumOfTrack?.uri),
      albumName = text(track.albumOfTrack?.name);
    return {
      artist: {
        spotifyId: artist.spotifyId,
        name: artist.name,
        ...attribution,
      },
      track: {
        uri,
        name,
        image,
        artistId: artist.spotifyId,
        artistName: artist.name,
        duration:
          typeof track.duration?.totalMilliseconds === "number"
            ? track.duration.totalMilliseconds
            : undefined,
        ...attribution,
      },
      album:
        /^spotify:album:[a-zA-Z0-9]{22}$/.test(albumUri) && albumName
          ? { uri: albumUri, name: albumName, image, ...attribution }
          : undefined,
    };
  }
}
