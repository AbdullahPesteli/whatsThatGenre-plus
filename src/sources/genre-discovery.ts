import {
  diagnose,
  errorCode,
  GENRE_TTL,
  isOnline,
  retryDelay,
  sourceBudget,
  withinGenreDeadline,
} from "./resilience";
import type { Lang } from "../settings/store";
import { spotifyImage, type GenreInfo } from "./genre-info";

const limits = { artists: 8, playlists: 5, genres: 10 };
type Kind = keyof typeof limits;
const operationNames = {
  artists: "searchArtists",
  playlists: "searchPlaylists",
  genres: "searchGenres",
} as const;
// These definitions live in Spotify 1.2.74's lazy search route. On a cold
// startup the registry may not contain them yet. Prefer the host's definition.
const definitions = Object.fromEntries(
  Object.entries({
    searchArtists:
      "0e6f9020a66fe15b93b3bb5c7e6484d1d8cb3775963996eaede72bac4d97e909",
    searchPlaylists:
      "fc3a690182167dbad20ac7a03f842b97be4e9737710600874cb903f30112ad58",
    searchGenres:
      "9e1c0e056c46239dd1956ea915b988913c87c04ce3dadccdb537774490266f46",
  }).map(([name, sha256Hash]) => [
    name,
    { name, sha256Hash, operation: "query", value: null },
  ]),
);

export interface DiscoveryGraphQL {
  Definitions?: Record<string, unknown>;
  Request?: (
    definition: unknown,
    variables: Record<string, unknown>,
    params?: undefined,
    headers?: undefined,
    signal?: AbortSignal,
  ) => Promise<unknown>;
}
export function searchGenre(
  api: DiscoveryGraphQL | undefined,
  kind: Kind,
  term: string,
  signal?: AbortSignal,
) {
  const name = operationNames[kind];
  return api?.Request?.(
    api.Definitions?.[name] ?? definitions[name],
    {
      searchTerm: term,
      offset: 0,
      limit: limits[kind],
      includeAudiobooks: true,
      includeAuthors: false,
      includePreReleases: false,
      numberOfTopResults: 20,
    },
    undefined,
    undefined,
    signal,
  );
}

const list = (value: unknown): any[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";
const normalize = (value: unknown) =>
  text(value)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/ı/g, "i")
    .replace(/[-\s]+/g, " ");
const recommendationName = (value: unknown) =>
  normalize(value)
    .replace(/[\p{P}\s]+/gu, " ")
    .trim();
const versionLabels =
  /^(remix|edit|mix|remaster|album|playlist|radio|records)( |$)/;
function genreNameOrVersion(name: string, genre: string) {
  const label = recommendationName(name),
    term = recommendationName(genre);
  if (!term) return false;
  if (label === term) return true;
  const padded = ` ${label} `,
    token = ` ${term} `;
  for (
    let i = padded.indexOf(token);
    i !== -1;
    i = padded.indexOf(token, i + 1)
  ) {
    if (versionLabels.test(padded.slice(i + token.length))) return true;
  }
  return false;
}
export const entityId = (uri: unknown, kind: "artist" | "playlist") =>
  typeof uri === "string"
    ? uri.match(new RegExp(`^spotify:${kind}:([a-zA-Z0-9]{22})$`))?.[1]
    : undefined;

export const artistOverview = {
  name: "queryArtistOverview",
  operation: "query",
  value: null,
  sha256Hash:
    "446130b4a0aa6522a686aafccddb0ae849165b5e0436fd802f96e0243617b5d8",
};

const listenerCount = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
function items(raw: unknown, kind: Kind) {
  const response = raw as any;
  if (response?.errors?.length) return [];
  return list(response?.data?.searchV2?.[kind]?.items).map(
    (item) => item?.data,
  );
}
function image(sources: unknown[]) {
  for (const source of sources) {
    const url = (source as { url?: unknown } | null)?.url;
    const cdn = spotifyImage(url);
    if (cdn) return cdn;
    if (
      typeof url === "string" &&
      /^https:\/\/(?:mosaic\.scdn\.co|image-cdn-[a-z0-9]+\.spotifycdn\.com)\//.test(
        url,
      )
    )
      return url;
  }
}
type ArtistRow = {
  name: string;
  spotifyId: string;
  image?: string;
  monthlyListeners?: number;
};
export function artistRows(
  raw: unknown,
  accept = (_name: string) => true,
): ArtistRow[] {
  const seen = new Set<string>();
  return items(raw, "artists")
    .flatMap((item) => {
      const id = entityId(item?.uri, "artist"),
        name = text(item?.profile?.name);
      if (
        item?.__typename !== "Artist" ||
        !id ||
        !name ||
        !accept(name) ||
        seen.has(id)
      )
        return [];
      seen.add(id);
      return [
        {
          name,
          spotifyId: id,
          image: image(list(item.visuals?.avatarImage?.sources)),
          ...(listenerCount(
            item.stats?.monthlyListeners ?? item.monthlyListeners,
          ) !== undefined
            ? {
                monthlyListeners: listenerCount(
                  item.stats?.monthlyListeners ?? item.monthlyListeners,
                ),
              }
            : {}),
        },
      ];
    })
    .slice(0, limits.artists);
}
export async function findArtists(
  api: DiscoveryGraphQL | undefined,
  genre: string,
  curated: GenreInfo["artists"],
  locale: string,
  signal: AbortSignal,
) {
  const read = async (term: string, accept: (name: string) => boolean) => {
    const raw: any = await searchGenre(api, "artists", term, signal);
    if (
      raw?.errors?.length ||
      !Array.isArray(raw?.data?.searchV2?.artists?.items)
    )
      throw new Error("Artist search failed");
    return artistRows(raw, accept);
  };
  if (curated.length) {
    const names = new Map<string, string>();
    for (const artist of curated) {
      const key = recommendationName(artist.name);
      if (key && !genreNameOrVersion(artist.name, genre) && !names.has(key))
        names.set(key, artist.name);
    }
    const matches = await Promise.all(
      Array.from(
        names,
        async ([key, name]) =>
          (
            await read(
              name,
              (candidate) => recommendationName(candidate) === key,
            )
          )[0],
      ),
    );
    const distinct = new Map<string, ArtistRow>();
    for (const row of matches)
      if (row && !distinct.has(row.spotifyId)) distinct.set(row.spotifyId, row);
    return Array.from(distinct.values()).slice(0, limits.artists);
  }
  const rows = await read(genre, (name) => !genreNameOrVersion(name, genre));
  const accepted = await Promise.all(
    rows.map(async (row) => {
      // Search does not always return listener counts; Artist Overview exposes stats.
      const count =
        row.monthlyListeners ??
        (signal.aborted
          ? undefined
          : await withinDiscoveryBudget(async (statsSignal) => {
              const response: any = await api?.Request?.(
                api.Definitions?.queryArtistOverview ?? artistOverview,
                { uri: `spotify:artist:${row.spotifyId}`, locale },
                undefined,
                undefined,
                AbortSignal.any([signal, statsSignal]),
              );
              if (!response?.errors?.length)
                return listenerCount(
                  response?.data?.artistUnion?.stats?.monthlyListeners,
                );
            }, 1500));
      return count === undefined || count >= 1000 ? row : undefined;
    }),
  );
  return accepted.filter((row) => row !== undefined);
}

export interface PlaylistRow {
  id: string;
  name: string;
  owner: string;
  trackCount?: number;
  image?: string;
}
export function playlistRows(raw: unknown, ...genres: string[]): PlaylistRow[] {
  const seen = new Set<string>();
  return items(raw, "playlists")
    .flatMap((item) => {
      const id = entityId(item?.uri, "playlist"),
        name = text(item?.name);
      if (
        item?.__typename !== "Playlist" ||
        !id ||
        !name ||
        genres.some((genre) => genreNameOrVersion(name, genre)) ||
        seen.has(`playlist:${id}`)
      )
        return [];
      seen.add(`playlist:${id}`);
      const owner = item.ownerV2?.data;
      const trackCount = listenerCount(item.content?.totalCount);
      return [
        {
          id,
          name,
          ...(trackCount === undefined ? {} : { trackCount }),
          owner:
            owner?.__typename === "User"
              ? text(owner.name) || text(owner.username)
              : "",
          image: image(
            list(item.images?.items).flatMap((i) => list(i?.sources)),
          ),
        },
      ];
    })
    .slice(0, limits.playlists);
}
const genreUriPattern = /^spotify:genre:([a-zA-Z0-9_-]+)$/;
const genreMapKey = "wtg:genre-map:v1";
const genreMapTtl = GENRE_TTL;
type GenreMap = Record<string, { ad: string; id: string | null; ts: number }>;

export function pathForGenreUri(uri?: string | null) {
  const id = uri?.match(genreUriPattern)?.[1];
  if (id) return `/genre/${id}`;
}

export function mappedGenre(raw: unknown, query: string) {
  const term = normalize(query);
  const [first] = items(raw, "genres");
  if (term && first?.__typename === "Genre" && normalize(first.name) === term) {
    const uri = text(first.uri);
    if (genreUriPattern.test(uri)) return { uri, name: text(first.name) };
  }
}

export function genrePath(raw: unknown, query: string) {
  return pathForGenreUri(mappedGenre(raw, query)?.uri);
}

function readGenreMap(storage?: Storage): GenreMap {
  try {
    const value = JSON.parse(storage?.getItem(genreMapKey) ?? "null");
    if (value && typeof value === "object" && !Array.isArray(value))
      return { __proto__: null, ...value };
  } catch {
    /* Missing, disabled or corrupt storage must not disable genre lookup. */
  }
  return Object.create(null);
}

export function staleGenreUri(
  genre: string,
  storage?: Storage,
  now = Date.now(),
) {
  const key = normalize(genre);
  const cached = readGenreMap(storage)[key];
  if (
    cached &&
    normalize(cached.ad) === key &&
    Number.isFinite(cached.ts) &&
    now - cached.ts >= genreMapTtl &&
    typeof cached.id === "string"
  ) {
    const uri = `spotify:genre:${cached.id}`;
    if (genreUriPattern.test(uri)) return uri;
  }
}

export async function resolveGenreUri(
  api: DiscoveryGraphQL | undefined,
  genre: string,
  storage?: Storage,
  now = Date.now(),
  interactive?: AbortSignal,
) {
  const key = normalize(genre);
  if (!key) return;
  const cached = readGenreMap(storage)[key];
  if (
    cached &&
    normalize(cached.ad) === key &&
    Number.isFinite(cached.ts) &&
    now >= cached.ts &&
    now - cached.ts < genreMapTtl
  ) {
    const cachedUri =
      typeof cached.id === "string" ? `spotify:genre:${cached.id}` : null;
    if (cachedUri ? genreUriPattern.test(cachedUri) : cached.id === null)
      return cachedUri;
  }
  const stale = interactive ? staleGenreUri(genre, storage, now) : undefined;
  if (interactive && !isOnline()) return stale;
  const fetchMapping = async (signal: AbortSignal) => {
    const raw: any = await searchGenre(api, "genres", genre.trim(), signal);
    // Only a well-formed successful reply can establish a negative result.
    if (
      signal.aborted ||
      raw?.errors?.length ||
      !Array.isArray(raw?.data?.searchV2?.genres?.items)
    )
      return;
    const uri = mappedGenre(raw, genre)?.uri ?? null;
    try {
      const map = readGenreMap(storage);
      map[key] = {
        ad: genre.trim(),
        id: uri?.match(genreUriPattern)?.[1] ?? null,
        ts: now,
      };
      storage?.setItem(genreMapKey, JSON.stringify(map));
    } catch {
      /* Still return the verified response if storage can't be written. */
    }
    return uri;
  };
  if (!interactive) return withinDiscoveryBudget(fetchMapping);
  if (!api?.Request) return stale;
  const result = await withinGenreDeadline(
    async (signal) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const uri = await sourceBudget(signal, fetchMapping);
          if (uri === undefined) diagnose(storage, "Spotify", "schema");
          else {
            diagnose(storage, "Spotify");
            return uri;
          }
        } catch (error) {
          if (interactive.aborted) return;
          diagnose(storage, "Spotify", errorCode(error));
        }
        if (!attempt) await retryDelay(signal);
      }
    },
    interactive,
    5000,
  );
  return result === undefined ? stale : result;
}
export const encodeDiscoveryTerm = (term: string) =>
  encodeURIComponent(term.replace(/[\uD800-\uDFFF]/gu, "\uFFFD"));
export function discoveryTargets(term: string, lang: Lang, path?: string) {
  const query = term.trim();
  if (!query) return [];
  const q = encodeDiscoveryTerm(query);
  return [
    ...(path && /^\/genre\/[a-zA-Z0-9_-]+$/.test(path)
      ? [{ key: "genre", href: path }]
      : []),
    {
      key: "wiki",
      href: `https://${lang}.wikipedia.org/wiki/Special:Search?search=${q}`,
    },
    { key: "discogs", href: `https://www.discogs.com/search/?q=${q}&type=all` },
    { key: "search", href: `/search/${q}` },
  ];
}

export async function findPlaylists(
  search: (term: string) => Promise<unknown> | undefined,
  query: string,
  related: Promise<GenreInfo["related"]>,
  signal: AbortSignal,
): Promise<{ rows: PlaylistRow[]; near?: string }> {
  const read = async (term: string) => {
    try {
      return playlistRows(await search(term), query, term);
    } catch {
      return [];
    }
  };
  const rows = await read(query);
  if (rows.length || signal.aborted) return { rows };
  const near = (await related).find(
    ({ name }) =>
      text(name) && recommendationName(name) !== recommendationName(query),
  );
  return near && !signal.aborted
    ? { rows: await read(near.name), near: near.name }
    : { rows: [] };
}

export async function withinDiscoveryBudget<T>(
  work: (signal: AbortSignal) => Promise<T>,
  duration = 6000,
): Promise<T | undefined> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expiry = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(undefined);
    }, duration);
  });
  try {
    return await Promise.race([work(controller.signal), expiry]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export interface DiscoveryPlaylistAPI {
  getMetadata?: (uri: string) => Promise<{ totalLikes?: number | null }>;
}
export async function playlistFollowers(
  api: DiscoveryPlaylistAPI | undefined,
  id: string,
) {
  try {
    const count = (await api?.getMetadata?.(`spotify:playlist:${id}`))
      ?.totalLikes;
    if (typeof count === "number" && Number.isSafeInteger(count) && count >= 0)
      return count;
  } catch {
    /* Optional metadata must not delay the playlist row. */
  }
}
