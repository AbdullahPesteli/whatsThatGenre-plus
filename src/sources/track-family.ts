import { readArtistPanel, type PanelArtist } from "./artist-panel";
import {
  artistRows,
  mappedGenre,
  searchGenre,
  withinDiscoveryBudget,
  type DiscoveryGraphQL,
} from "./genre-discovery";

type Overview = NonNullable<Awaited<ReturnType<typeof readArtistPanel>>>;
export type FamilyGenre = { name: string; label: string };
export type TrackFamily = {
  genres: FamilyGenre[];
  artists: PanelArtist[];
  tracks: Overview["tracks"];
  albums: Overview["albums"];
};

export function uniqueFamilyGenres(values: readonly unknown[]) {
  const labels = new Map<string, string>();
  for (const value of values) {
    if (typeof value !== "string") continue;
    const name = value.trim().replace(/\s+/g, " ");
    const key = name
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[-\s]+/g, " ");
    if (key && !labels.has(key)) labels.set(key, name);
  }
  return [...labels.values()];
}

// Bounded stages preserve successful siblings even when a request ignores AbortSignal.
export async function readTrackFamily(
  api: DiscoveryGraphQL | undefined,
  names: string[],
  seedUri: string,
  seedArtists: Set<string>,
  locale: string,
  lifetime: AbortSignal,
): Promise<TrackFamily | undefined> {
  const stage = <T>(ms: number, work: (signal: AbortSignal) => Promise<T>) =>
    withinDiscoveryBudget(async (budget) => {
      const signal = AbortSignal.any([budget, lifetime]);
      if (!signal.aborted) return work(signal);
    }, ms);
  const mapped = await Promise.all(
    names.map(async (name) => ({
      name,
      mapping: await stage(1350, async (signal) =>
        mappedGenre(await searchGenre(api, "genres", name, signal), name),
      ),
    })),
  );
  if (lifetime.aborted) return;
  const identities = new Set<string>();
  const genres = mapped.flatMap(({ name, mapping }) => {
    if (mapping && identities.has(mapping.uri)) return [];
    if (mapping) identities.add(mapping.uri);
    return [{ name, label: mapping?.name ?? name }];
  });
  const groups = await Promise.all(
    genres.map(({ label }) =>
      stage(2450, async (signal) =>
        artistRows(await searchGenre(api, "artists", label, signal)),
      ),
    ),
  );
  if (lifetime.aborted) return;
  const hits = new Map<
    string,
    { artist: PanelArtist; count: number; best: number }
  >();
  for (const rows of groups) {
    rows?.forEach((artist, index) => {
      if (seedArtists.has(artist.spotifyId)) return;
      const previous = hits.get(artist.spotifyId);
      if (previous) {
        previous.count++;
        previous.best = Math.min(index, previous.best);
      } else hits.set(artist.spotifyId, { artist, count: 1, best: index });
    });
  }
  const artists = [...hits.values()]
    .sort((a, b) => b.count - a.count || a.best - b.best)
    .map(({ artist }) => artist);
  if (!artists.length) return;
  const overviews = await Promise.all(
    artists
      .slice(0, 8)
      .map((artist) =>
        stage(3950, (signal) => readArtistPanel(api, artist, locale, signal)),
      ),
  );
  if (lifetime.aborted) return;
  const tracks: TrackFamily["tracks"] = [],
    albums: TrackFamily["albums"] = [];
  const seen = new Set([seedUri]);
  // Top hit from each ranked artist before the second hit from any artist.
  for (let index = 0; index < 5; index++) {
    for (const overview of overviews) {
      const track = overview?.tracks[index];
      if (tracks.length < 8 && track && !seen.has(track.uri)) {
        seen.add(track.uri);
        tracks.push(track);
      }
      const album = index < 2 ? overview?.albums[index] : undefined;
      if (albums.length < 4 && album && !seen.has(album.uri)) {
        seen.add(album.uri);
        albums.push(album);
      }
    }
  }
  return { genres, artists, tracks, albums };
}
