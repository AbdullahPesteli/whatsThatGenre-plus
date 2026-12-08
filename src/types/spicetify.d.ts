/**
 * Ambient declarations for globals Spicetify injects at runtime.
 *
 * spicetify-creator does not provide these types, and `@types/spotify-api` (a
 * declared dependency) only covers the Spotify Web API. Without this file
 * `tsc --noEmit` fails on every `Spicetify.*` reference, which makes the
 * typecheck unusable; see issue #2.
 */

declare namespace Spicetify {
  type PlayerTrack = {
    name?: string;
    uri: string;
    duration?: { milliseconds: number };
    artists?: { name: string }[];
    album?: { name: string };
    metadata: Record<string, any>;
  };

  interface PlayerData {
    item?: PlayerTrack;
    context?: { uri?: string };
    isPaused?: boolean;
    playbackId?: string | null;
    sessionId?: string;
  }

  namespace Player {
    function playUri(
      uri: string,
      origin?: Record<string, never>,
      options?: { seekTo: number; skipTo?: { uri: string } },
    ): Promise<unknown>;
    function pause(): void;
    function removeEventListener(event: string, handler: () => void): void;
    function getData(): PlayerData;
    const data: PlayerData;
    function addEventListener(
      event: string,
      handler: () => void | Promise<void>,
    ): void;
  }

  const addToQueue:
    ((items: { uri: string }[]) => Promise<unknown>) | undefined;

  function showNotification(
    message: string,
    isError?: boolean,
    durationMs?: number,
  ): void;

  const Locale: { getUrlLocale?: () => string } | undefined;

  namespace PopupModal {
    function display(options: {
      title?: string;
      content: unknown;
      isLarge?: boolean;
    }): void;
    function hide(): void;
  }

  namespace Topbar {
    class Button {
      constructor(label: string, icon: string, onClick: () => void);
    }
  }

  const GraphQL:
    import("../sources/genre-discovery").DiscoveryGraphQL | undefined;
  const Platform:
    | {
        History?: { push?: (path: string) => void };
        RequestBuilder?: import("../sources/discovery-extras").RadioBuilder;
        PlaylistAPI?: import("../sources/genre-discovery").DiscoveryPlaylistAPI;
      }
    | undefined;

  namespace CosmosAsync {
    function get<T = unknown>(url: string): Promise<T>;
  }
}
