import {
  entityId,
  searchGenre,
  withinDiscoveryBudget,
  type DiscoveryGraphQL,
} from "./genre-discovery";
import { spotifyImage } from "./genre-info";

const mapUrl =
  "https://raw.githubusercontent.com/hoeci/sort-play/main/assets/genre_playlist_ids.json";
const cacheKey = "wtg:everynoise-playlists:v1";
const ttl = 7 * 86400_000;
const clean = (value: unknown) =>
  typeof value === "string"
    ? value.trim().normalize("NFC").replace(/\s+/g, " ").toLowerCase()
    : "";
const id = (value: unknown) =>
  typeof value === "string" && /^[A-Za-z0-9]{22}$/.test(value)
    ? value
    : undefined;
const list = (value: unknown): any[] => (Array.isArray(value) ? value : []);
type Catalog = { saved: number; ids: Map<string, string> };
let memory: Catalog | undefined;
let pending: Promise<Catalog | undefined> | undefined;

function indexCatalog(rows: unknown) {
  const result = new Map<string, string>();
  for (const row of list(rows)) {
    const key = clean(row?.genre),
      value = id(row?.uri);
    if (key && value && !result.has(key)) result.set(key, value);
  }
  return result;
}
const fresh = (saved: number) =>
  Date.now() >= saved && Date.now() - saved < ttl;
async function loadCatalog(storage?: Storage) {
  if (memory && fresh(memory.saved)) return memory;
  try {
    const raw = storage?.getItem(cacheKey);
    if (raw) {
      const { saved, rows } = JSON.parse(raw);
      if (fresh(saved)) return (memory = { saved, ids: indexCatalog(rows) });
    }
  } catch {
    /* Storage is optional. */
  }
  if (!pending) {
    pending = withinDiscoveryBudget(async (signal) => {
      const response = await fetch(mapUrl, {
        signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (!response.ok) return undefined;
      const ids = indexCatalog(await response.json());
      if (!ids.size || signal.aborted) return undefined;
      const saved = Date.now();
      try {
        storage?.setItem(
          cacheKey,
          JSON.stringify({
            saved,
            rows: Array.from(ids, ([genre, uri]) => ({ genre, uri })),
          }),
        );
      } catch {
        /* Memory still works if the quota is reached. */
      }
      return (memory = { saved, ids });
    }).finally(() => {
      pending = undefined;
    });
  }
  return pending;
}
export async function officialPlaylist(term: string, storage?: Storage) {
  const key = clean(term);
  if (key) return (await loadCatalog(storage))?.ids.get(key);
}

export function curatorPlaylist(
  api: DiscoveryGraphQL | undefined,
  genre: string,
) {
  return withinDiscoveryBudget(async (signal) => {
    const title = `The Sound of ${genre.trim()}`;
    const response: any = await searchGenre(api, "playlists", title, signal);
    if (response?.errors?.length) return;
    for (const { data } of list(
      response?.data?.searchV2?.playlists?.items,
    ).filter(Boolean)) {
      const playlistId = entityId(data?.uri, "playlist");
      const owner = data?.ownerV2?.data;
      if (
        data?.__typename === "Playlist" &&
        playlistId &&
        clean(data.name) === clean(title) &&
        ["spotify", "thesoundsofspotify"].includes(
          clean(owner?.username ?? owner?.uri?.split?.(":").at(-1)),
        )
      ) {
        return { id: playlistId, name: data.name as string, owner: "" };
      }
    }
  });
}

const artistRelated = {
  name: "queryArtistRelated",
  operation: "query",
  sha256Hash:
    "3d031d6cb22a2aa7c8d203d49b49df731f58b1e2799cc38d9876d58771aa66f3",
  value: null,
};
export function similarArtists(
  api: DiscoveryGraphQL | undefined,
  artistId: string,
) {
  return withinDiscoveryBudget(async (signal) => {
    const response: any = await api?.Request?.(
      api.Definitions?.queryArtistRelated ?? artistRelated,
      { uri: `spotify:artist:${artistId}` },
      undefined,
      undefined,
      signal,
    );
    const seen = new Set([artistId]);
    const rows: { id: string; name: string }[] = [];
    if (response?.errors?.length) return rows;
    for (const item of list(
      response?.data?.artistUnion?.relatedContent?.relatedArtists?.items,
    )) {
      const relatedId = entityId(item?.uri, "artist");
      const name = item?.profile?.name;
      if (
        !relatedId ||
        seen.has(relatedId) ||
        typeof name !== "string" ||
        !name.trim()
      )
        continue;
      rows.push({ id: relatedId, name: name.trim() });
      seen.add(relatedId);
    }
    return rows;
  });
}

export async function similarArtistPhoto(
  api: DiscoveryGraphQL | undefined,
  artist: { id: string; name: string },
  signal: AbortSignal,
) {
  const response: any = await searchGenre(api, "artists", artist.name, signal);
  if (signal.aborted || response?.errors?.length) return;
  for (const item of list(response?.data?.searchV2?.artists?.items)) {
    const data = item?.data;
    if (
      data?.__typename !== "Artist" ||
      entityId(data.uri, "artist") !== artist.id ||
      clean(data.profile?.name) !== clean(artist.name)
    )
      continue;
    for (const source of list(data.visuals?.avatarImage?.sources)) {
      const url = spotifyImage(source?.url);
      if (url) return url;
    }
  }
}

interface RadioRequest {
  withHost(host: string): RadioRequest;
  withPath(path: string): RadioRequest;
  withEndpointIdentifier(path: string): RadioRequest;
  withQueryParameters(params: Record<string, string>): RadioRequest;
  withoutMarket(): RadioRequest;
  send(): Promise<{
    status: number;
    body?: { mediaItems?: { uri?: unknown }[] };
  }>;
}
export interface RadioBuilder {
  build(): RadioRequest;
}
// Use the same seed-to-playlist service as Spotify's Go to Radio action.
export function trackRadioContext(
  builder: RadioBuilder | undefined,
  seed: string,
) {
  if (!builder || !/^spotify:track:[A-Za-z0-9]{22}$/.test(seed)) return;
  return withinDiscoveryBudget(async () => {
    const response = await builder
      .build()
      .withHost("https://spclient.wg.spotify.com/inspiredby-mix/v2")
      .withEndpointIdentifier("/seed_to_playlist/{uri}")
      .withPath(`/seed_to_playlist/${seed}`)
      .withQueryParameters({ "response-format": "json" })
      .withoutMarket()
      .send();
    const uri = response.body?.mediaItems?.[0]?.uri;
    if (
      response.status === 200 &&
      typeof uri === "string" &&
      (/^spotify:radio:[a-zA-Z0-9:_-]+$/.test(uri) || entityId(uri, "playlist"))
    )
      return uri;
  });
}

export function radioPlaylist(builder: RadioBuilder, artistId: string) {
  return withinDiscoveryBudget(async () => {
    const response = await builder
      .build()
      .withHost("https://spclient.wg.spotify.com/inspiredby-mix/v2")
      .withEndpointIdentifier("/seed_to_playlist/{uri}")
      .withPath(`/seed_to_playlist/spotify:artist:${artistId}`)
      .withQueryParameters({ "response-format": "json" })
      .withoutMarket()
      .send();
    if (response.status === 200)
      return entityId(response.body?.mediaItems?.[0]?.uri, "playlist");
  });
}
