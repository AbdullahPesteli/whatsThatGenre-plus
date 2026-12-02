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
      const previous = hits.get(artist.spotifyId);
      if (previous) {
        previous.count++;
        previous.best = Math.min(index, previous.best);
      } else hits.set(artist.spotifyId, { artist, count: 1, best: index });
    });
  }
  const ranked = [...hits.values()]
    .sort((a, b) => b.count - a.count || a.best - b.best)
    .map(({ artist }) => artist);
  if (!ranked.length) return;
  // A source artist is eligible for tracks, but is not similar to itself.
  const artists = ranked.filter((artist) => !seedArtists.has(artist.spotifyId));
  const trackCandidates = ranked.slice(0, 8);
  // Albums are for discovery beyond the source artists' own discographies.
  const albumCandidates = artists.slice(0, 8);
  const candidates = new Set([...trackCandidates, ...albumCandidates]);
  const overviews = new Map(
    await Promise.all(
      [...candidates].map(
        async (artist) =>
          [
            artist.spotifyId,
            await stage(3950, (signal) =>
              readArtistPanel(api, artist, locale, signal),
            ),
          ] as const,
      ),
    ),
  );
  if (lifetime.aborted) return;
  const tracks: TrackFamily["tracks"] = [],
    albums: TrackFamily["albums"] = [];
  const seen = new Set([seedUri]);
  const trackArtists = new Set<string>();
  for (const { spotifyId } of trackCandidates) {
    for (const track of overviews.get(spotifyId)?.tracks ?? []) {
      if (trackArtists.has(spotifyId) || seen.has(track.uri)) continue;
      trackArtists.add(spotifyId);
      seen.add(track.uri);
      tracks.push(track);
    }
  }
  for (let index = 0; index < 2; index++) {
    for (const { spotifyId } of albumCandidates) {
      const album = overviews.get(spotifyId)?.albums[index];
      if (albums.length < 4 && album && !seen.has(album.uri)) {
        seen.add(album.uri);
        albums.push(album);
      }
    }
  }
  return { genres, artists, tracks, albums };
}
