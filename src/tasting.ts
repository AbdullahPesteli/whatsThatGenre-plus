import { spotifyImage } from "./sources/genre-info";
import type { Lang } from "./settings/store";
import {
  artistOverview,
  withinDiscoveryBudget,
  type DiscoveryGraphQL,
} from "./sources/genre-discovery";

const search = {
  name: "searchTracks",
  operation: "query",
  value: null,
  sha256Hash:
    "bc1ca2fcd0ba1013a0fc88e6cc4f190af501851e3dafd3e1ef85840297694428",
};
const rows = (value: unknown): any[] => (Array.isArray(value) ? value : []);
const validTrack = (track: any): track is { uri: string } =>
  typeof track?.uri === "string" &&
  /^spotify:track:[a-zA-Z0-9]{22}$/.test(track.uri) &&
  track.playability?.playable !== false;
const normalized = (name: unknown) =>
  typeof name === "string" ? name.trim().normalize("NFC").toLowerCase() : "";

export function genreTastingTracks(
  api: DiscoveryGraphQL | undefined,
  genre: string,
) {
  return withinDiscoveryBudget(async (signal) => {
    const response: any = await api?.Request?.(
      api.Definitions?.searchTracks ?? search,
      {
        searchTerm: `genre:${genre.replace(/["\\]/g, " ").trim()}`,
        offset: 0,
        limit: 6,
        includeAudiobooks: false,
        includePreReleases: false,
        includeAuthors: false,
        numberOfTopResults: 6,
      },
      undefined,
      undefined,
      signal,
    );
    if (response?.errors?.length) return;
    const result = response?.data?.searchV2?.tracksV2;
    const seen = new Set<string>();
    const tracks = rows(result?.items)
      .flatMap((row) => {
        const item = row?.item?.data ?? row?.data;
        if (!validTrack(item) || seen.has(item.uri)) return [];
        const track: any = item;
        if (typeof track.name !== "string" || !track.name.trim()) return [];
        seen.add(track.uri);
        return [
          {
            uri: track.uri,
            name: track.name.trim() as string,
            album:
              typeof track.albumOfTrack?.name === "string"
                ? (track.albumOfTrack.name as string)
                : undefined,
            image: spotifyImage(
              track.albumOfTrack?.coverArt?.sources?.[0]?.url,
            ),
          },
        ];
      })
      .slice(0, 6);
    const total = result?.totalCount;
    return {
      tracks,
      total:
        Number.isSafeInteger(total) && total >= tracks.length
          ? (total as number)
          : undefined,
    };
  });
}

export async function artistTastingUri(
  api: DiscoveryGraphQL | undefined,
  artist: { name: string; spotifyId?: string },
  locale: string,
) {
  if (!api?.Request) return;
  const artistUri = /^[a-zA-Z0-9]{22}$/.test(artist.spotifyId ?? "")
    ? `spotify:artist:${artist.spotifyId}`
    : undefined;
  const request = (definition: typeof search, vars: Record<string, unknown>) =>
    withinDiscoveryBudget(async (signal) => {
      const result: any = await api.Request!(
        api.Definitions?.[definition.name] ?? definition,
        vars,
        undefined,
        undefined,
        signal,
      );
      if (!result?.errors?.length) return result?.data;
    });
  if (artistUri) {
    const data = await request(artistOverview, { uri: artistUri, locale });
    const top = rows(data?.artistUnion?.discography?.topTracks?.items)
      .map((row) => row?.track)
      .find(validTrack);
    if (top) return top.uri;
  }
  const data = await request(search, {
    searchTerm: artist.name,
    offset: 0,
    limit: 5,
    includeAudiobooks: false,
    includePreReleases: false,
    includeAuthors: false,
    numberOfTopResults: 5,
  });
  for (const row of rows(data?.searchV2?.tracksV2?.items)) {
    const track = row?.item?.data;
    const credits = rows(track?.artists?.items);
    if (
      validTrack(track) &&
      credits.some((credit) =>
        artistUri && credit?.uri
          ? credit.uri === artistUri
          : normalized(credit?.profile?.name) === normalized(artist.name),
      )
    )
      return track.uri;
  }
}

type State = "idle" | "playing";
type Paint = (state: State) => void;
type Playback = {
  item?: { uri?: string };
  context?: { uri?: string };
  isPaused?: boolean;
  isBuffering?: boolean;
  playbackId?: string | null;
  sessionId?: string;
};
export interface TastingPlayer {
  playUri(
    uri: string,
    origin: Record<string, never>,
    options: { seekTo: number },
  ): unknown;
  pause(): unknown;
  readonly data?: Playback;
}
type Session = {
  uri: string;
  paint: Paint;
  relinquished?: boolean;
  before?: Playback;
  started?: Playback;
  timer?: ReturnType<typeof setTimeout>;
};
const duration = 30_000;

export function createTasting(player: TastingPlayer, current: () => boolean) {
  let active: Session | undefined;
  const matches = (session: Session, data = player.data) =>
    session.uri.startsWith("spotify:playlist:")
      ? data?.context?.uri === session.uri
      : data?.item?.uri === session.uri;
  const owns = (session: Session) => {
    const data = player.data;
    if (!matches(session, data)) return false;
    const started = session.started;
    if (started?.sessionId && data?.sessionId !== started.sessionId)
      return false;
    if (started?.context?.uri && data?.context?.uri !== started.context.uri)
      return false;
    return (
      !started?.playbackId ||
      (Boolean(started.sessionId) &&
        session.uri.startsWith("spotify:playlist:")) ||
      data?.playbackId === started.playbackId
    );
  };
  function pause(session: Session) {
    if (owns(session) && !player.data?.isPaused)
      void withinDiscoveryBudget(async () => player.pause());
  }
  function stop() {
    const session = active;
    if (!session) return;
    active = undefined;
    clearTimeout(session.timer);
    if (session.started) pause(session);
    session.paint("idle");
  }
  function check() {
    if (!current()) stop();
    else if (active?.started && (!owns(active) || player.data?.isPaused))
      stop();
  }
  async function toggle(uri: string, paint: Paint) {
    if (!current()) return;
    if (active?.paint === paint) return stop();
    stop();
    const session: Session = { uri, paint, before: player.data };
    active = session;
    // playUri cannot be aborted. If it completes after cancellation, only
    // clean up its own newly observed target, never a newer active tasting.
    const confirmed = await withinDiscoveryBudget(async (signal) => {
      await player.playUri(uri, {}, { seekTo: 0 });
      if (active !== session || !current() || signal.aborted) {
        if (
          !session.relinquished &&
          active?.uri !== uri &&
          player.data !== session.before
        )
          pause(session);
        return;
      }
      while (!signal.aborted && active === session && current()) {
        const data = player.data;
        if (
          matches(session, data) &&
          data &&
          !data.isPaused &&
          !data.isBuffering &&
          data !== session.before
        )
          return data;
        await new Promise<void>((resolve) => setTimeout(resolve, 50));
      }
    });
    if (active !== session) return;
    if (!confirmed || !current()) {
      if (confirmed) pause(session);
      stop();
      return;
    }
    session.started = confirmed;
    session.timer = setTimeout(stop, duration);
    paint("playing");
  }
  function relinquish() {
    const session = active;
    if (!session) return;
    session.relinquished = true;
    active = undefined;
    clearTimeout(session.timer);
    session.paint("idle");
  }
  return { toggle, stop, check, relinquish };
}

export async function mountTastingButton(
  overlay: HTMLElement,
  target: string | Promise<string | undefined>,
  name: string,
  lang: Lang,
  controller: ReturnType<typeof createTasting>,
  current: () => boolean,
  parent?: HTMLElement,
) {
  const uri = await target;
  if (!uri || !current()) return;
  const button = document.createElement("button");
  button.className = "wtg-tasting";
  button.type = "button";
  const label = `${name} · ${lang === "tr" ? "30 saniye dinle" : "Listen for 30 seconds"}`;
  button.setAttribute("aria-label", label);
  button.title = label;
  button.setAttribute("aria-pressed", "false");
  const paint: Paint = (state) => {
    button.setAttribute("aria-pressed", String(state === "playing"));
    overlay.dataset.tasting = state;
  };
  button.addEventListener("click", () => void controller.toggle(uri, paint));
  overlay.appendChild(button);
  parent?.appendChild(overlay);
}
