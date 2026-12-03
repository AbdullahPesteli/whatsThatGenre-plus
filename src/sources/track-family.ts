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
  genreKey,
  mergeFamilyRows,
  rankFamilyGenres,
  type FamilyAttribution,
  type GenreEvidence,
} from "./family-evidence";
import type { LookupDeps, TrackQuery } from "../utils";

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
  const catalog = deps && readFamilyCatalog(seed.track, deps, lifetime);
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
  const own = seed.artist && overview(seed.artist);
  const near =
    catalog &&
    catalog.neighborhood.then((rows) =>
      Promise.all(
        rows.map((row) =>
          stage(1700, (signal) => resolveFamilyRecording(api, row, signal)),
        ),
      ),
    );
  const genres = rankFamilyGenres([
    ...evidence,
    ...((await catalog?.genres) ?? []),
  ]);
  if (lifetime.aborted) return;
  const nearbyGenres = async () => {
    // Exactly one narrow query: other chips explain the track, but never vote in the ranking.
    const genre = genres.find((g) => !g.broad);
    if (!genre || lifetime.aborted) return;
    const artists = await stage(1500, async (signal) =>
      artistRows(await searchGenre(api, "artists", genre.name, signal)),
    );
    const attribution: FamilyAttribution = {
      reason: "fine",
      source: genre.source,
    };
    const words = (name: string) =>
      genreKey(name)
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
        .replace(/^the /, "");
    const genreName = words(genre.name);
    return {
      artists: (artists ?? []).filter(
        (artist) => words(artist.name) !== genreName,
      ),
      attribution,
    };
  };
  const expand = async (group: Awaited<ReturnType<typeof nearbyGenres>>) => {
    const artists = group?.artists ?? [];
    const attribution = group?.attribution;
    if (!attribution) return { artists: [], tracks: [], albums: [] };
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
  const [seedOverview, releases, style] = await Promise.all([
    own,
    near,
    nearbyGenres().then(expand),
  ]);
  if (lifetime.aborted) return;
  const resolved = (releases ?? []).flatMap((row) =>
    row && row.track.uri !== seed.track.uri ? [row] : [],
  );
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
    ...resolved.flatMap((row) =>
      row.album && !seed.artistIds.has(row.artist.spotifyId) ? [row.album] : [],
    ),
    ...style.albums,
  ];
  if (
    !trackRows.some(
      (row) => row.uri !== seed.track.uri && !seed.artistIds.has(row.artistId),
    ) &&
    !artistRowsOut.some((row) => !seed.artistIds.has(row.spotifyId)) &&
    !albumRows.some((row) => row.uri !== seed.albumUri)
  ) {
    // A direct Spotify artist relationship is independent of the genre chip.
    const fallback = await expand({
      artists: (seedOverview?.related ?? [])
        .filter(({ spotifyId }) => !seed.artistIds.has(spotifyId))
        .slice(0, 8),
      attribution: { reason: "related", source: "Spotify" },
    });
    trackRows.push(...fallback.tracks);
    artistRowsOut.push(...fallback.artists);
    albumRows.push(...fallback.albums);
  }
  if (lifetime.aborted) return;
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
