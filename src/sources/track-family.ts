import { readArtistPanel, type PanelArtist } from "./artist-panel";
import { readFamilyCache, writeFamilyCache } from "./family-cache";
import {
  artistRows,
  searchGenre,
  type DiscoveryGraphQL,
} from "./genre-discovery";
import {
  artistNeighbourTrack,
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
import { neighborDebugStep, stageRows } from "./neighbor-debug";
import type { NeighborDebugStep } from "./neighbor-debug";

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

/**
 * Stage budgets. These are ceilings on a live client, not the headless case:
 * a cold `queryArtistOverview` for a compilation artist answered in 2.5–2.6 s
 * on the live Spotify client, and Spotify's track search in 2.2–2.6 s. The
 * previous ceilings (2100 / 1600 ms) sat *below* both, so every candidate was
 * in hand while every row source timed out — the panel wrote «no neighbours»
 * for a track that has six. A budget only has to beat the live latency; the
 * panel is loading until the answer lands, which is the honest state.
 */
export const SEED_OVERVIEW_BUDGET_MS = 4200;
export const BRIDGE_NAME_BUDGET_MS = 3000;
export const SPARE_TRACK_BUDGET_MS = 3600;

export type FamilyOptions = {
  /** `Yeniden dene`: ignore the cached verdict, ask the catalog again. */
  force?: boolean;
  /**
   * 2.98.1 — the caller's own diagnosis of THIS read (`createNeighborRead`).
   * Every stage below records itself here as well as on the process-wide live
   * surface, so two reads in the air at once each know their own failures and
   * a caller never has to read another read's error out of a shared array.
   */
  stages?: NeighborDebugStep[];
};

/**
 * The neighbour answer, with the stages it went through published on
 * `window.__wtgNeighborDebug`. Every step is recorded even when a budget cuts
 * it: `rows: 0, err: undefined` is an empty answer, `err` is a failure, and a
 * missing step is a branch that never ran — the three cases the live panel
 * could not tell apart (2.71).
 */
export async function readTrackFamily(
  api: DiscoveryGraphQL | undefined,
  evidence: GenreEvidence[],
  seed: FamilySeed,
  locale: string,
  lifetime: AbortSignal,
  deps?: LookupDeps,
  options?: FamilyOptions,
): Promise<TrackFamily | undefined> {
  const started = Date.now();
  try {
    const family = await readTrackFamilyStages(
      api,
      evidence,
      seed,
      locale,
      lifetime,
      deps,
      options,
    );
    neighborDebugStep(
      "family",
      Date.now() - started,
      stageRows(family),
      undefined,
      options?.stages,
    );
    return family;
  } catch (error) {
    neighborDebugStep(
      "family",
      Date.now() - started,
      0,
      String((error as { message?: string })?.message ?? error),
      options?.stages,
    );
    throw error;
  }
}

async function readTrackFamilyStages(
  api: DiscoveryGraphQL | undefined,
  evidence: GenreEvidence[],
  seed: FamilySeed,
  locale: string,
  lifetime: AbortSignal,
  deps?: LookupDeps,
  options?: FamilyOptions,
): Promise<TrackFamily | undefined> {
  if (!options?.force) {
    const hit = readFamilyCache(deps?.storage, seed.track.uri, evidence);
    if (hit) return hit;
  }
  const stage = <T>(
    name: string,
    ms: number,
    work: (signal: AbortSignal) => Promise<T>,
  ) => {
    const at = Date.now();
    /**
     * 2.98.1 — a stage that was CUT is not an answer.
     *
     * 2.71's contract already says so (`rows: 0, err: undefined` is «answered,
     * nothing to show», `err` is a failure), but the budget wrapper this used
     * to call (`familyStage`) swallowed both outcomes into `undefined`, so a
     * timed-out seed read published `rows: 0` and no error. The caller then
     * could not tell «this seed has no neighbours» from «the provider did not
     * answer» — which is exactly the difference 2.98's provisional row is
     * built on. The wrapper is now local: same budget, same abort semantics,
     * same `undefined` answer downstream, but the cut is recorded as an error
     * on this read's own diagnosis.
     */
    const clock = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cut: string | undefined;
    const expiry = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => {
        cut = "timeout";
        clock.abort(new DOMException("Stage timed out", "TimeoutError"));
        resolve(undefined);
      }, ms);
    });
    const signal = AbortSignal.any([lifetime, clock.signal]);
    const run = (async () => {
      try {
        // The track changed under the read: that is not this stage's failure.
        if (signal.aborted) return undefined;
        return await work(signal);
      } catch (error) {
        cut ??= String((error as { message?: string })?.message ?? error);
        return undefined;
      }
    })();
    const pending = Promise.race([run, expiry]).finally(() =>
      clearTimeout(timer),
    );
    // A late answer still describes a stage that ran: the record is the
    // timeline, not a claim about the panel. 2.98.1: the same step goes to the
    // caller's own sink, so this read's verdict never depends on whose stage
    // was recorded first on the shared surface.
    void pending.then((value) =>
      neighborDebugStep(
        name,
        Date.now() - at,
        stageRows(value),
        cut,
        options?.stages,
      ),
    );
    return pending;
  };
  const overviews = new Map<string, Promise<Overview | undefined>>();
  const overview = (artist: PanelArtist) => {
    let pending = overviews.get(artist.spotifyId);
    if (!pending) {
      pending = stage("overview", SEED_OVERVIEW_BUDGET_MS, (signal) =>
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
    // One search per name, each with its own small budget: a single slow or
    // ambiguous name must not take the other names' answers down with it.
    const rows = await Promise.all(
      [...unique].slice(0, 8).map(([key, name]) =>
        stage("bridge", BRIDGE_NAME_BUDGET_MS, async (signal) => {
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
      ),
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
      (await stage("deezer-related", 6000, async (signal) =>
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
        stage("recording", 1700, (signal) =>
          resolveFamilyRecording(api, row, signal),
        ),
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
        (await stage("musicbrainz", 1700, async (signal) => {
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
  // Rows so far come only from the per-artist overview, the heaviest query in
  // the chain. When it does not answer, the artists are still known: one track
  // search each keeps the nearest neighbours real instead of reporting none.
  let spare: NonNullable<Awaited<ReturnType<typeof artistNeighbourTrack>>>[] =
    [];
  if (!style.tracks.length && candidates.length && api) {
    spare = (
      await Promise.all(
        candidates.slice(0, 6).map((artist) =>
          stage("spare-track", SPARE_TRACK_BUDGET_MS, (signal) =>
            artistNeighbourTrack(
              api,
              artist,
              attribution as {
                reason: "related" | "fine" | "broad";
                source: string;
              },
              signal,
              seed.track.uri,
            ),
          ),
        ),
      )
    ).flatMap((row) => (row ? [row] : []));
    if (lifetime.aborted) return;
  }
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
    ...spare.map((row) => row.track),
    ...style.tracks,
  ];
  const artistRowsOut = [
    ...resolved.map((row) => row.artist),
    ...spare.map((row) => row.artist),
    ...style.artists,
  ];
  const albumRows = [
    ...resolved.flatMap((row) => (row.album ? [row.album] : [])),
    ...spare.flatMap((row) => (row.album ? [row.album] : [])),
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
  const family = { genres, tracks, artists, albums };
  writeFamilyCache(deps?.storage, seed.track.uri, evidence, family);
  return family;
}
