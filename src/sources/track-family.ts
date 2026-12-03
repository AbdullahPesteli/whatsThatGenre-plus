import { readArtistPanel, type PanelArtist } from "./artist-panel";
import {
  artistRows,
  searchGenre,
  type DiscoveryGraphQL,
} from "./genre-discovery";
import {
  familyStage,
  readFamilyCatalog,
  resolveFamilyRecording,
} from "./family-catalog";
import {
  mergeFamilyRows,
  rankFamilyGenres,
  type FamilyAttribution,
  type GenreEvidence,
} from "./family-evidence";
import {
  deezerRelatedNames,
  fetchFamilyMusicBrainz,
  normalizeText,
  type LookupDeps,
  type TrackQuery,
} from "../utils";

type Overview = NonNullable<Awaited<ReturnType<typeof readArtistPanel>>>;
export type TrackFamily = {
  genres: ReturnType<typeof rankFamilyGenres>;
  artists: (PanelArtist & FamilyAttribution)[];
  tracks: (Overview["tracks"][number] &
    FamilyAttribution & { artistId: string; artistName?: string })[];
  albums: (Overview["albums"][number] & FamilyAttribution)[];
};
export type FamilySeed = {
  track: TrackQuery;
  artist?: PanelArtist;
  artistIds: Set<string>;
  albumUri?: string;
};

export async function readTrackFamily(
  api: DiscoveryGraphQL | undefined,
  evidence: GenreEvidence[],
  seed: FamilySeed,
  locale: string,
  lifetime: AbortSignal,
  deps?: LookupDeps,
): Promise<TrackFamily | undefined> {
  const stage = <T>(ms: number, work: (signal: AbortSignal) => Promise<T>) =>
    familyStage(lifetime, ms, work);
  const overviews = new Map<string, Promise<Overview | undefined>>();
  const overview = (artist: PanelArtist) => {
    let pending = overviews.get(artist.spotifyId);
    if (!pending) {
      pending = stage(2100, (signal) =>
        readArtistPanel(api, artist, locale, signal),
      );
      overviews.set(artist.spotifyId, pending);
    }
    return pending;
  };
  const seedOverview = seed.artist && (await overview(seed.artist));
  if (lifetime.aborted) return;
  const seedNames = new Set(
    [
      seed.track.artist,
      ...(seed.track.artistNames ?? []),
      seed.artist?.name ?? "",
    ].map(normalizeText),
  );
  const bridge = async (names: string[], signal: AbortSignal) => {
    const unique = new Map<string, string>();
    for (const name of names) {
      const key = normalizeText(name);
      if (key && !unique.has(key) && !seedNames.has(key)) unique.set(key, name);
    }
    const rows = await Promise.all(
      [...unique].slice(0, 8).map(async ([key, name]) => {
        try {
          const candidates = artistRows(
            await searchGenre(api, "artists", name, signal),
            (value) => normalizeText(value) === key,
          );
          return !signal.aborted &&
            candidates.length === 1 &&
            !seed.artistIds.has(candidates[0].spotifyId)
            ? candidates[0]
            : undefined;
        } catch {
          return undefined;
        }
      }),
    );
    return rows.flatMap((row) => (row ? [row] : []));
  };
  const expand = async (
    artists: PanelArtist[],
    attribution: FamilyAttribution,
  ) => {
    const entries = await Promise.all(
      artists.map(async (artist) => ({ artist, data: await overview(artist) })),
    );
    return {
      artists: artists.map((artist) => ({ ...artist, ...attribution })),
      tracks: entries.flatMap(
        ({ artist, data }) =>
          data?.tracks.map((track) => ({
            ...track,
            artistId: artist.spotifyId,
            artistName: artist.name,
            ...attribution,
          })) ?? [],
      ),
      albums: [0, 1].flatMap((index) =>
        entries.flatMap(({ artist, data }) => {
          const album = data?.albums[index];
          return album && !seed.artistIds.has(artist.spotifyId)
            ? [{ ...album, ...attribution }]
            : [];
        }),
      ),
    };
  };
  let genres = rankFamilyGenres(evidence);
  let candidates: PanelArtist[] = (seedOverview?.related ?? [])
    .filter(({ spotifyId }) => !seed.artistIds.has(spotifyId))
    .slice(0, 8);
  let attribution: FamilyAttribution = { reason: "related", source: "Spotify" };
  if (!candidates.length && deps) {
    candidates =
      (await stage(2400, async (signal) =>
        bridge(
          await deezerRelatedNames(
            seed.artist?.name ??
              seed.track.artistNames?.[0] ??
              seed.track.artist,
            { ...deps, signal },
            seed.track,
          ),
          signal,
        ),
      )) ?? [];
    attribution = { reason: "related", source: "Deezer" };
  }
  if (lifetime.aborted) return;
  const catalog =
    !candidates.length && deps
      ? readFamilyCatalog(seed.track, deps, lifetime)
      : undefined;
  const releases = catalog?.neighborhood.then((rows) =>
    Promise.all(
      rows.map((row) =>
        stage(1700, (signal) => resolveFamilyRecording(api, row, signal)),
      ),
    ),
  );
  const [tags, recordings] = await Promise.all([catalog?.genres, releases]);
  genres = rankFamilyGenres([...evidence, ...(tags ?? [])]);
  const resolved = (recordings ?? []).flatMap((row) =>
    row &&
    row.track.uri !== seed.track.uri &&
    !seed.artistIds.has(row.artist.spotifyId)
      ? [row]
      : [],
  );
  if (!candidates.length && !resolved.length && deps) {
    for (const broad of [false, true]) {
      const style = genres.find((genre) => genre.broad === broad);
      if (
        !style ||
        lifetime.aborted ||
        (!broad && !["Discogs", "MusicBrainz"].includes(style.source))
      )
        continue;
      const tag = style.name.replace(/["\\]/g, "\\$&");
      const term = normalizeText(style.name);
      candidates =
        (await stage(1700, async (signal) => {
          const result = await fetchFamilyMusicBrainz(
            `https://musicbrainz.org/ws/2/artist?${new URLSearchParams({ query: `tag:"${tag}"`, fmt: "json", limit: "8" })}`,
            { ...deps, signal },
          );
          const names = Array.isArray(result?.artists)
            ? result.artists.flatMap((row: any) =>
                typeof row?.name === "string" &&
                normalizeText(row.name).replace(/^the /, "") !== term &&
                Array.isArray(row.tags) &&
                row.tags.some(
                  (vote: any) =>
                    typeof vote?.name === "string" &&
                    normalizeText(vote.name) === term &&
                    Number(vote.count) > 0,
                )
                  ? [row.name]
                  : [],
              )
            : [];
          return bridge(names, signal);
        })) ?? [];
      if (candidates.length) {
        attribution = {
          reason: broad ? "broad" : "fine",
          source: "MusicBrainz",
        };
        break;
      }
    }
  }
  if (lifetime.aborted || (!candidates.length && !resolved.length)) return;
  const style = await expand(candidates, attribution);
  if (lifetime.aborted) return;
  const closeTracks = (seedOverview?.tracks ?? []).map((track) => ({
    ...track,
    artistId: seed.artist!.spotifyId,
    artistName: seed.artist!.name,
    reason: "seed" as const,
    source: "Spotify",
  }));
  const trackRows = [
    ...closeTracks,
    ...resolved.map((row) => row.track),
    ...style.tracks,
  ];
  const artistRowsOut = [
    ...resolved.map((row) => row.artist),
    ...style.artists,
  ];
  const albumRows = [
    ...resolved.flatMap((row) => (row.album ? [row.album] : [])),
    ...style.albums,
  ];
  const usedArtists = new Set<string>();
  const tracks = mergeFamilyRows(trackRows, "uri")
    .filter((row) => {
      if (row.uri === seed.track.uri || usedArtists.has(row.artistId))
        return false;
      usedArtists.add(row.artistId);
      return true;
    })
    .slice(0, 8);
  const artists = mergeFamilyRows(artistRowsOut, "spotifyId").filter(
    (row) => !seed.artistIds.has(row.spotifyId),
  );
  const albums = mergeFamilyRows(albumRows, "uri")
    .filter((row) => row.uri !== seed.albumUri)
    .slice(0, 4);
  if (!tracks.length && !artists.length && !albums.length) return;
  return { genres, tracks, artists, albums };
}
