import {
  artistChips,
  artistGenreObservations,
  isChipRendition,
  lookupChipGenre,
  type ChipEvidence,
} from "./sources/chip-union";
import { findTrackInfoHost } from "./host";
import { bindCoverMenu, type CoverAction } from "./cover-menu";
import {
  anchorTop,
  rowCeiling,
  placeRowGeo,
  fitTags,
  fitCapsuleTags,
  CHIP_WIDTH,
  popoverPosition,
  type Box,
} from "./layout";
import "./styles.scss";
import "./tasting.scss";
import "./artist-panel.scss";
import "./track-family.scss";
import "./micro-character.scss";
import "./claude-surfaces.scss";
import "./row-styles.scss";
import { paintSourceMark, sourceMark } from "./source-mark";
import {
  readTrackFamily,
  type FamilySeed,
  type TrackFamily,
} from "./sources/track-family";
import type {
  FamilyAttribution,
  GenreEvidence,
} from "./sources/family-evidence";
import { readArtistPanel, type PanelArtist } from "./sources/artist-panel";
import {
  artistTastingUri,
  createTasting,
  genreTastingTracks,
  mountTastingButton,
} from "./tasting";
import {
  attachSettingsGestures,
  registerSettingsButton,
} from "./settings/panel";
import {
  fetchGenreInfo,
  savedGenreInfo,
  seedNoteFor,
  spotifyImage,
  safeHttps,
  type GenreInfo,
} from "./sources/genre-info";
import {
  findArtists,
  discoveryTargets,
  encodeDiscoveryTerm,
  findPlaylists,
  pathForGenreUri,
  resolveGenreUri,
  staleGenreUri,
  playlistFollowers,
  searchGenre,
  withinDiscoveryBudget,
  type PlaylistRow,
} from "./sources/genre-discovery";
import {
  curatorPlaylist,
  officialPlaylist,
  radioPlaylist,
  trackRadioContext,
} from "./sources/discovery-extras";
import {
  currentLang,
  currentRowStyle,
  ROW_STYLE_KEY,
  familyChipLabel,
  getManualGenre,
  tr,
  type Lang,
} from "./settings/store";
import { isOnline, waitForGenreMiss } from "./sources/resilience";
import {
  cacheKeyFor,
  MSG_NOT_FOUND,
  MSG_LOOKING,
  MSG_RETRY,
  camelize,
  flushCacheIndex,
  debounce,
  savedTrackGenre,
  refineTrackGenre,
  isArtistGenre,
  trackGenreIsStale,
  runCanary,
  sourceBadge,
  sourceLabel,
  replaceAll,
  waitForElement,
  type GenreResult,
  type LookupDeps,
} from "./utils";

// https://developer.spotify.com/documentation/web-api
// https://github.com/DefinitelyTyped/DefinitelyTyped/blob/master/types/spotify-api/index.d.ts

// Explicit release metadata, not guesses based on song titles or artist names.
// Soundway: https://soundwayrecords.com/release/219892-flamingo-pier-flamingo-pier
const localTracks = new Map([
  [cacheKeyFor("Flamingo Pier", "Deeper Soul"), "Disco"],
]);
let trackLookup: AbortController | undefined;
const coverBindings = new WeakMap<HTMLElement, (host: HTMLElement) => void>();

/** Upper bound for the genre row, in px. The real width is measured from the host (see layoutGenreContainer). */
const MAX_GENRE_WIDTH = 640;

let hasWarnedAboutMissingHost = false;

/** Tears down the previous main() so a second call never leaves duplicate listeners/timers. */
let teardownPrevious: (() => void) | undefined;

/** Inline `position` the host had before we forced it to "relative" (restored on cleanup). */
let hostRestore: { host: HTMLElement; position: string } | undefined;
let disposed = false;
let settingsButtonRegistered = false;
/** Set by injectGenres: re-search the current track, ignoring the cache. */
let forceRefreshHook: (() => void) | undefined;
const T = (text: string) => tr(text, currentLang(safeStorage()));
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let genreRequestId = 0;
let disposeGenreTasting: (() => void) | undefined;
let retireGenreCard: (() => void) | undefined;
let reconcileGenreCard: (() => void) | undefined;
let genreCardObserver: MutationObserver | undefined;

type PanelState = {
  artistId: string;
  historyIds: string[];
  scrollTop: number;
  at: number;
};
const panelState = new Map<string, PanelState>();
const panelArtists = new WeakMap<PanelState, Map<string, PanelArtist>>();
const panelTtl = 30 * 60 * 1000;

function expirePanelState(now: number) {
  for (const [genreId, entry] of panelState) {
    if (now - entry.at >= panelTtl) panelState.delete(genreId);
  }
}

function removeGenreCard(card: HTMLElement) {
  card.hidden = true;
  card.inert = true;
  card.remove();
}

function watchGenreCards() {
  if (genreCardObserver || typeof MutationObserver === "undefined") return;
  genreCardObserver = new MutationObserver(() => {
    if (reconcileGenreCard) reconcileGenreCard();
    else
      document
        .querySelectorAll<HTMLElement>("[data-wtg-popup]")
        .forEach(removeGenreCard);
  });
  genreCardObserver.observe(document.body, { childList: true, subtree: true });
}

export default async function main() {
  teardownPrevious?.();
  teardownPrevious = undefined;
  disposed = false;

  while (!Spicetify?.Player || !Spicetify?.showNotification) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (disposed) return;

  const genreContainer = document.createElement("div");
  genreContainer.className = "main-trackInfo-genres";

  const paintRowStyle = () => {
    const style = currentRowStyle(safeStorage());
    if (genreContainer.dataset.style === style) return;
    genreContainer.dataset.style = style;
    if (genreContainer.isConnected) updateOverflow(genreContainer);
  };
  const onRowStyleStorage = (event: StorageEvent) => {
    if (
      event.storageArea === safeStorage() &&
      (event.key === ROW_STYLE_KEY || event.key === null)
    )
      paintRowStyle();
  };
  const paintPlayback = () => {
    const data = Spicetify.Player.data;
    genreContainer.toggleAttribute(
      "data-playing",
      Boolean(data?.item && data.isPaused === false),
    );
  };
  paintRowStyle();
  paintPlayback();

  const panelHooks = {
    storage: safeStorage,
    rowStyleChanged: paintRowStyle,
    refreshNow: () => forceRefreshHook?.(),
    changed: () => void refresh(),
  };
  attachSettingsGestures(genreContainer, panelHooks);
  if (!settingsButtonRegistered)
    settingsButtonRegistered = registerSettingsButton(panelHooks);

  const refresh = async (event?: Event) => {
    if (disposed) return;
    paintRowStyle();
    paintPlayback();
    try {
      await injectGenres(
        genreContainer,
        event?.type === "online" || event?.type === "offline",
      );
    } catch (error) {
      console.error("[HermesGenre] render failed", error);
    }
  };

  const onResize = debounce(() => {
    if (!disposed && genreContainer.parentElement)
      layoutGenreContainer(genreContainer);
  });

  Spicetify.Player.addEventListener("songchange", refresh);
  Spicetify.Player.addEventListener("onplaypause", paintPlayback);
  window.addEventListener("storage", onRowStyleStorage);
  window.addEventListener("resize", onResize);
  // Back online: re-validate the current track (offline/stale records).
  window.addEventListener("online", refresh);
  window.addEventListener("offline", refresh);

  // Spotify can restore a playing track without emitting songchange.
  const initialItem = Spicetify.Player.data?.item?.uri;
  const restoreTimer = setTimeout(() => {
    if (Spicetify.Player.data?.item?.uri !== initialItem) void refresh();
  }, 1200);

  teardownPrevious = () => {
    disposed = true;
    retireGenreCard?.();
    disposeGenreTasting?.();
    genreCardObserver?.disconnect();
    genreCardObserver = undefined;
    // Present at runtime (spicetify-cli Player) but missing from the bundled typings.
    (
      Spicetify.Player as unknown as {
        removeEventListener(t: string, f: () => void): void;
      }
    ).removeEventListener("songchange", refresh);
    Spicetify.Player.removeEventListener?.("onplaypause", paintPlayback);
    window.removeEventListener("storage", onRowStyleStorage);
    window.removeEventListener("resize", onResize);
    onResize.cancel();
    disposeGenreLayoutWatch();
    clearDockMeta();
    clearTimeout(restoreTimer);
    window.removeEventListener("online", refresh);
    window.removeEventListener("offline", refresh);
    trackLookup?.abort();
    trackLookup = undefined;
    forceRefreshHook = undefined;
    flushCacheIndex(safeStorage());
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = undefined;
    genreContainer.remove();
    if (hostRestore) {
      hostRestore.host.style.position = hostRestore.position;
      hostRestore = undefined;
    }
  };

  await refresh();
}

async function injectGenres(
  genreContainer: HTMLDivElement,
  connectionChanged = false,
) {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = undefined;

  const data = Spicetify.Player.data;
  const item = data?.item;
  if (!item) {
    trackLookup?.abort();
    forceRefreshHook = undefined;
    if (!disposed)
      retryTimer = setTimeout(() => injectGenres(genreContainer), 1000);
    return;
  }

  const metadata = item.metadata || ({} as Spicetify.PlayerTrack["metadata"]);
  const title = item.name || metadata.title || "";
  let artist =
    item.artists?.[0]?.name ||
    metadata.artist_name ||
    metadata.album_artist_name ||
    "";
  if (!artist && String(metadata.title || "").includes(" • ")) {
    artist = String(metadata.title).split(" • ").at(-1) || "";
  }
  const album = item.album?.name || metadata.album_title || "";
  const durationMs =
    item.duration?.milliseconds || Number(metadata.duration || 0);
  const leadUri =
    (item.artists?.[0] as { uri?: string } | undefined)?.uri ??
    metadata.artist_uri;
  const artistId =
    /^spotify:artist:([A-Za-z0-9]{22})$/.exec(leadUri ?? "")?.[1] ?? "";
  const trackUri = item.uri;
  const albumUri =
    (item.album as { uri?: string } | undefined)?.uri ?? metadata.album_uri;
  trackLookup?.abort();
  const controller = new AbortController();
  trackLookup = controller;
  const artistNames = item.artists?.map(({ name }) => name).filter(Boolean);
  const track = {
    artistId,
    albumUri,
    title,
    artist,
    artistNames,
    album,
    durationMs,
    uri: trackUri,
  };
  const storage = safeStorage();
  const deps: LookupDeps = {
    fetch: (url, init) => fetch(url, init),
    storage,
  };
  const credits = [
    ...(item.artists ?? []),
    { name: artist, uri: metadata.artist_uri },
  ].flatMap((credit) => {
    const uri = (credit as { uri?: string }).uri;
    return uri && /^spotify:artist:[A-Za-z0-9]{22}$/.test(uri)
      ? [{ spotifyId: uri.slice(15), name: credit.name }]
      : [];
  });
  const familySeed: FamilySeed = {
    track,
    artist: credits[0],
    artistIds: new Set(credits.map((credit) => credit.spotifyId)),
    albumUri,
  };
  const manual = getManualGenre(storage, trackUri);
  const saved = manual ? undefined : savedTrackGenre(track, deps);
  // A verified host genre is also eligible for the offline dictionary. A title
  // that merely looks like a genre is not evidence about the recording.
  const local = [
    metadata.genre,
    localTracks.get(cacheKeyFor(artist, title)),
  ].find((name) => name && seedNoteFor("tr", name));
  let visible: GenreResult | undefined = manual
    ? { genres: [manual], source: "manual", confidence: 1 }
    : (saved ??
      (local
        ? { genres: [local], source: "local", confidence: 1 }
        : undefined));
  let running = false;
  const current = () => !disposed && !controller.signal.aborted;
  const lang = currentLang(storage);
  const family = setupTrackActions(
    genreContainer,
    item,
    controller.signal,
    lang,
    familySeed,
    deps,
  );
  let painted: string | undefined;
  const paint = (result?: GenreResult, observedAt?: number) => {
    family.setGenres(
      result?.genres.map((name) => ({ name, source: result.source })) ?? [],
    );
    const chips = artistChips(track, result, deps, observedAt);
    const primary = chips[0]?.result;
    if (!primary) return;
    const signature = JSON.stringify(
      chips.map(({ name, result }) => [
        name,
        result.source,
        result.confidence,
        result.corroboratedBy,
      ]),
    );
    if (signature === painted) return;
    painted = signature;
    return renderGenres(
      genreContainer,
      chips.map(({ name }) => name),
      primary.source,
      primary.confidence,
      family.mount,
      primary.corroboratedBy,
      chips,
    );
  };
  const loading = () => {
    painted = undefined;
    const span = document.createElement("span");
    span.className = "genre-loading";
    span.textContent = T(MSG_LOOKING);
    span.setAttribute("role", "status");
    genreContainer.replaceChildren(span);
    family.mount();
    layoutGenreContainer(genreContainer);
  };
  const run = async (force = false) => {
    if (!current() || running || manual) return;
    running = true;
    const started = performance.now();
    if (
      !visible &&
      !genreContainer.querySelector(".genre-tag") &&
      !genreContainer.querySelector(".genre-loading")
    )
      loading();
    let found: GenreResult | undefined;
    try {
      found = await lookupChipGenre(track, {
        ...deps,
        signal: controller.signal,
        force,
      });
      if (!found && !visible && !artistChips(track, undefined, deps).length)
        await waitForGenreMiss(started, controller.signal);
    } finally {
      running = false;
    }
    if (!current()) return;
    if (
      found &&
      (!visible ||
        !isArtistGenre(found.source) ||
        isArtistGenre(visible.source))
    ) {
      visible = found;
      if (found.confidence >= 0.85) genreContainer.dataset.genreCache = "fresh";
      await paint(
        found,
        "cachedAt" in found && typeof found.cachedAt === "number"
          ? found.cachedAt
          : Date.now(),
      );
      if (!current()) return;
      const baseline = found;
      void refineTrackGenre(
        track,
        baseline,
        {
          ...deps,
          signal: controller.signal,
        },
        isChipRendition(track),
      )
        .then(async (refined) => {
          if (!refined || !current() || visible !== baseline) return;
          // Do not steal focus or rebuild the row while its controls are in use.
          if (genreContainer.contains(document.activeElement)) return;
          visible = refined;
          await paint(refined, Date.now());
        })
        .catch(() => undefined);
    } else if (!visible) {
      if (artistChips(track, undefined, deps).length) {
        await paint();
        return;
      }
      painted = undefined;
      const message = document.createElement("span");
      message.className = "genre-unavailable";
      message.textContent = T(MSG_NOT_FOUND);
      message.setAttribute("role", "status");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "genre-retry";
      button.textContent = T(MSG_RETRY);
      button.addEventListener("click", () => void run(true));
      genreContainer.replaceChildren(message, button);
      family.mount();
      layoutGenreContainer(genreContainer);
    }
  };
  forceRefreshHook = () => void run(true);
  if (visible || artistChips(track, undefined, deps).length)
    await paint(visible, saved?.cachedAt);
  else {
    loading();
    // Do not spend the network budget waiting for the host to attach.
    void mountGenreContainer(genreContainer);
  }
  if (!current()) return;
  // A fresh value is also revalidated on track entry. The TTL distinguishes
  // fresh/stale records for that entry; neither age is a deletion cutoff.
  if (saved)
    genreContainer.dataset.genreCache = trackGenreIsStale(saved)
      ? "stale"
      : "fresh";
  else delete genreContainer.dataset.genreCache;
  if (!connectionChanged || isOnline() || !visible) await run();
  if (current() && isOnline()) {
    // Run after the interactive lookup so the canary cannot consume its slot.
    void runCanary(deps).catch(() => undefined);
  }
}

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * The byline column is a grid, so a child added to it would trigger implicit
 * placement into a new column and squeeze the title and artist to one character
 * each. The row is therefore taken out of flow (absolute) and positioned from
 * measurements, see layoutGenreContainer.
 */
async function mountGenreContainer(genreContainer: HTMLDivElement) {
  const host = (await waitForElement(
    findTrackInfoHost,
    5000,
  )) as HTMLElement | null;
  if (!host) {
    if (!hasWarnedAboutMissingHost) {
      hasWarnedAboutMissingHost = true;
      console.warn("[WTG] host: none of the selectors matched");
      Spicetify.showNotification(
        "What's That Genre? Plus: could not find the now-playing track info.",
        true,
      );
    }
    return;
  }
  if (disposed) return;

  if (genreContainer.parentElement !== host && !host.contains(genreContainer)) {
    // Undo a previous host's forced positioning before moving on.
    if (hostRestore && hostRestore.host !== host) {
      hostRestore.host.style.position = hostRestore.position;
      hostRestore = undefined;
    }
    if (getComputedStyle(host).position === "static") {
      if (!hostRestore) hostRestore = { host, position: host.style.position };
      host.style.position = "relative";
    }
    genreContainer.style.position = "absolute";
    genreContainer.style.left = "0";
    genreContainer.style.flex = "";
    genreContainer.style.order = "";
    genreContainer.style.margin = "0";
    host.appendChild(genreContainer);
  }
  layoutGenreContainer(genreContainer);
}

/** Gap kept between the cover's right edge and the row's left start, px. */
const COVER_GAP = 8;

/** Content boundary the row anchors to, in viewport coordinates. */
interface ContentAnchor {
  /** Vertical gap under `.bottom`; lift floor at `.top`. `.left` is the row's left start. */
  box: Box;
  /** Elements whose resize must re-trigger the layout (host + byline). */
  watch: Element[];
}

/**
 * The row must not collide with the cover or the full title+artist byline:
 *  - host contains title+artist and is not widget/bar-wide (legacy trackInfo,
 *    byline wrapper) -> the host box itself is the boundary (unchanged legacy
 *    placement);
 *  - host is as wide as the widget/bar scope (cover included) -> the real
 *    track/byline rect is the boundary, and when the cover rect is included
 *    the row's left start never stays left of cover.right + COVER_GAP.
 */
function resolveContentAnchor(host: HTMLElement): ContentAnchor {
  const scope =
    host.closest<HTMLElement>(
      '[data-testid="now-playing-widget"], [data-testid="now-playing-bar"]',
    ) ?? host;
  const pick = (sel: string): HTMLElement | null => {
    const local = host.matches(sel)
      ? host
      : host.querySelector<HTMLElement>(sel);
    if (local) return local;
    return scope === host ? null : scope.querySelector<HTMLElement>(sel);
  };
  const title = pick('a[href*="/track/"]');
  let artist = pick('a[href*="/artist/"]');
  const cover = pick('[data-testid^="CoverSlot"]');
  if (!artist && title) {
    // A non-link byline can be a sibling of the title or of its wrapper.
    // Only accept a unique text leaf below the title in that content branch;
    // controls elsewhere in the widget and our own row are not boundaries.
    const titleBox = title.getBoundingClientRect();
    for (let branch: Element = title; branch.parentElement;) {
      const parent = branch.parentElement;
      const candidates: HTMLElement[] = [];
      for (const sibling of Array.from(parent.children)) {
        if (
          sibling === branch ||
          (cover && sibling.contains(cover)) ||
          sibling.closest(".main-trackInfo-genres")
        )
          continue;
        const leaves = [
          ...(sibling.matches("span, button") ? [sibling] : []),
          ...Array.from(sibling.querySelectorAll("span, button")),
        ];
        for (const leaf of leaves) {
          if (
            leaf.children.length ||
            !leaf.textContent?.trim() ||
            leaf.closest(".main-trackInfo-genres")
          )
            continue;
          const rect = leaf.getBoundingClientRect();
          if (
            rect.width > 0 &&
            rect.height > 0 &&
            rect.top >= titleBox.bottom - 1 &&
            rect.left < titleBox.right &&
            rect.right > titleBox.left
          )
            candidates.push(leaf as HTMLElement);
        }
      }
      if (candidates.length) {
        if (candidates.length === 1) artist = candidates[0];
        break; // Ambiguous text must retain the existing fallback.
      }
      if (parent === scope) break;
      branch = parent;
    }
  }

  const hostRect = host.getBoundingClientRect();
  const wide =
    scope === host || hostRect.width >= scope.getBoundingClientRect().width - 1;
  const bylineInHost =
    !!title && !!artist && host.contains(title) && host.contains(artist);

  let box: Box;
  const watch: Element[] = [host];
  if (bylineInHost && !wide) {
    box = hostRect;
  } else if (title || artist) {
    for (const el of [title, artist]) if (el) watch.push(el);
    const parent = title && artist ? title.parentElement : null;
    if (parent && parent !== host && artist && parent.contains(artist)) {
      box = parent.getBoundingClientRect();
      watch.push(parent);
    } else {
      const rects = [title, artist]
        .filter((el): el is HTMLElement => !!el)
        .map((el) => el.getBoundingClientRect());
      box = {
        left: Math.min(...rects.map((r) => r.left)),
        right: Math.max(...rects.map((r) => r.right)),
        top: Math.min(...rects.map((r) => r.top)),
        bottom: Math.max(...rects.map((r) => r.bottom)),
      };
    }
  } else {
    box = hostRect;
  }

  if (cover && host.contains(cover)) {
    // Cover rect included in the host: keep the row's left start clear of it.
    box = {
      ...box,
      left: Math.max(box.left, cover.getBoundingClientRect().right + COVER_GAP),
    };
  }
  return { box, watch };
}

/** Debounced relayout watcher for byline re-flows without a window.resize. */
interface AnchorWatch {
  observer: ResizeObserver;
  mutations?: MutationObserver;
  relayout: { (): void; cancel(): void };
  targets: Set<Element>;
  dead: boolean;
}
let anchorWatch: AnchorWatch | undefined;

function localTextScope(host: HTMLElement): HTMLElement {
  const widget = host.closest<HTMLElement>(
    '[data-testid="now-playing-widget"]',
  );
  const bar = host.closest<HTMLElement>('[data-testid="now-playing-bar"]');
  if (bar) return bar;
  const shell = widget?.parentElement;
  // Older clients can attach the widget and progress bar to an unnamed shell.
  // Never fall back to a document-wide scan or observer.
  if (
    shell &&
    shell !== document.body &&
    shell !== document.documentElement &&
    shell.querySelector(':scope > [data-testid="playback-progressbar"]')
  )
    return shell;
  return widget ?? host;
}

function watchAnchor(
  genreContainer: HTMLDivElement,
  els: Element[],
  scope: HTMLElement,
): void {
  if (typeof ResizeObserver === "undefined") return;
  if (!anchorWatch) {
    const watch: AnchorWatch = {
      observer: undefined as unknown as ResizeObserver,
      relayout: debounce(() => {
        if (!disposed && genreContainer.parentElement)
          layoutGenreContainer(genreContainer);
      }),
      targets: new Set<Element>(),
      dead: false,
    };
    watch.observer = new ResizeObserver(() => {
      // The row itself is never observed, so this cannot feed back into it.
      if (!watch.dead) watch.relayout();
    });
    if (typeof MutationObserver !== "undefined") {
      watch.mutations = new MutationObserver((records) => {
        if (watch.dead) return;
        // Ignore all our own row DOM writes to avoid feedback.
        if (
          records.some((record) => {
            if (genreContainer.contains(record.target)) return false;
            if (record.type !== "childList") return true;
            return [
              ...Array.from(record.addedNodes),
              ...Array.from(record.removedNodes),
            ].some(
              (node) =>
                node !== genreContainer && !genreContainer.contains(node),
            );
          })
        )
          watch.relayout();
      });
      watch.mutations.observe(scope, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["class", "style", "hidden", "aria-hidden"],
      });
    }
    anchorWatch = watch;
  }
  const watch = anchorWatch;
  for (const el of els) {
    if (el && !watch.targets.has(el)) {
      watch.targets.add(el);
      watch.observer.observe(el);
    }
  }
}

/** Tears down the reflow watcher (disconnect + pending debounce cancel). */
function disposeGenreLayoutWatch(): void {
  const watch = anchorWatch;
  anchorWatch = undefined;
  if (!watch) return;
  watch.dead = true;
  watch.observer.disconnect();
  watch.mutations?.disconnect();
  watch.relayout.cancel();
}

/**
 * Size and place the row from live measurements:
 *  - width: the space between the row's left start (content boundary, clear of
 *    the cover) and the now-playing widget's right edge, clamped to
 *    MAX_GENRE_WIDTH;
 *  - top: directly under the content boundary (host bottom, or the byline's
 *    real rect for a widget/bar-wide host), but only if the row fits above the
 *    seek bar. If it would overlap the progress bar (or be clipped by an
 *    overflow:hidden ancestor) it is hidden and the genres go to the host's
 *    tooltip instead.
 */
/** Reserve rendered local text, including Spotify's optional quality line.
 * No client-specific quality class or translated label is required. Only text
 * intersecting the proposed row matters; unrelated controls stay out of scope.
 */
function hasEmptyTextClip(element: HTMLElement, style: CSSStyleDeclaration) {
  // Range and element rects still have area when an inset clips all paint.
  // Handle simple insets (including zero) and legacy rects; do not guess at
  // arbitrary clip shapes, calc(), or non-default reference boxes.
  const inset = /^inset\(([^()]*)\)$/.exec(style.clipPath);
  if (inset) {
    const sides = inset[1].split(" round ")[0].trim().split(/\s+/);
    if (
      sides.length <= 4 &&
      sides.every((side) => /^-?(?:\d*\.)?\d+(?:px|%)?$/.test(side))
    ) {
      const [top, right = top, bottom = top, left = right] = sides;
      const rect = element.getBoundingClientRect();
      const px = (side: string, size: number) =>
        parseFloat(side) * (side.endsWith("%") ? size / 100 : 1);
      // CSS normalizes over-constrained inset pairs down to zero extent.
      return (
        (rect.height > 0 &&
          px(top, rect.height) + px(bottom, rect.height) >= rect.height) ||
        (rect.width > 0 &&
          px(left, rect.width) + px(right, rect.width) >= rect.width)
      );
    }
  }
  const legacy = /^rect\(([^()]*)\)$/.exec(style.clip);
  if (legacy && (style.position === "absolute" || style.position === "fixed")) {
    const [top, right, bottom, left] = legacy[1].split(/,\s*/);
    return (
      parseFloat(right) <= parseFloat(left) ||
      parseFloat(bottom) <= parseFloat(top)
    );
  }
  return false;
}

function avoidLocalText(
  scope: HTMLElement,
  row: HTMLElement,
  box: Box,
  height: number,
): Box {
  const obstacles: DOMRect[] = [];
  for (const parent of Array.from(scope.querySelectorAll<HTMLElement>("*"))) {
    if (
      parent.children.length ||
      row.contains(parent) ||
      !parent.textContent?.trim()
    )
      continue;
    if (parent.closest("script, style")) continue;
    const style = getComputedStyle(parent);
    if (style.visibility === "hidden" || style.visibility === "collapse")
      continue;
    const rect = parent.getBoundingClientRect();
    // Ignore clock controls, not translated quality labels. All other visible
    // local text uses horizontal intersection, not an x-start tolerance.
    if (/^\d{1,2}:\d{2}$/.test(parent.textContent.trim())) continue;
    if (
      rect.width < 4 ||
      rect.height < 4 ||
      rect.height > Math.max(height * 2, box.bottom - box.top) ||
      rect.right <= box.left ||
      rect.left >= box.right
    )
      continue;
    // Accessibility and pointer targeting do not determine whether text paints.
    let unpainted = false;
    for (let el: HTMLElement | null = parent; el; el = el.parentElement) {
      const css = el === parent ? style : getComputedStyle(el);
      if (
        css.display === "none" ||
        Number(css.opacity) === 0 ||
        hasEmptyTextClip(el, css)
      ) {
        unpainted = true;
        break;
      }
    }
    // Reserve the complete rendered label line, not just its glyph bounds.
    if (!unpainted) obstacles.push(rect);
  }
  let bottom = box.bottom;
  for (let pass = 0; pass <= obstacles.length; pass++) {
    const top = anchorTop({ ...box, bottom }, 0);
    const hits = obstacles.filter(
      (r) =>
        r.width > 0 &&
        r.height > 0 &&
        r.left < box.right &&
        r.right > box.left &&
        r.top < top + height &&
        r.bottom > top,
    );
    const next = Math.max(bottom, ...hits.map((r) => r.bottom));
    if (next === bottom) break;
    bottom = next;
  }
  return bottom === box.bottom ? box : { ...box, top: bottom, bottom };
}

/** Clock labels inside the now-playing bar ("0:00", "-3:36"); the row must not cover them. */
function clockLabels(host: HTMLElement): DOMRect[] {
  const scope =
    host.closest<HTMLElement>('[data-testid="now-playing-bar"]') ??
    document.body;
  const out: DOMRect[] = [];
  for (const el of Array.from(scope.querySelectorAll("span, div"))) {
    if (el.children.length) continue;
    const text = (el.textContent ?? "").trim();
    if (!/^-?\d{1,2}:\d{2}$/.test(text)) continue;
    if (el.closest(".main-trackInfo-genres") !== null) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) out.push(rect);
    if (out.length >= 4) break;
  }
  return out;
}

const clockTimers = new WeakMap<HTMLDivElement, number>();

/**
 * The elapsed-time label widens as playback advances ("0:02" -> "12:59"), so a
 * row that fit at zero can start covering the clock minutes later. Re-measure
 * the ceiling once a second and re-lay out only when it really moved.
 */
function scheduleClockRefit(genreContainer: HTMLDivElement, host: HTMLElement) {
  if (typeof window === "undefined" || typeof window.setInterval !== "function")
    return;
  if (clockTimers.has(genreContainer)) return;
  const id = window.setInterval(() => {
    if (!genreContainer.isConnected) {
      window.clearInterval(id);
      clockTimers.delete(genreContainer);
      return;
    }
    const { box } = resolveContentAnchor(host);
    const barEl = document.querySelector(
      '[data-testid="playback-progressbar"]',
    );
    const barRect = barEl ? barEl.getBoundingClientRect() : null;
    const positionEl = document.querySelector(
      '[data-testid="playback-position"]',
    );
    const positionRect = positionEl ? positionEl.getBoundingClientRect() : null;
    const ceiling = rowCeiling(box, positionRect, barRect, clockLabels(host));
    if (ceiling === null) return;
    const current = Number.parseFloat(genreContainer.style.width || "0");
    if (Math.abs(Math.floor(ceiling) - current) > 2) {
      layoutGenreContainer(genreContainer);
    }
  }, 1000);
  clockTimers.set(genreContainer, id);
}

const dockMeta = new Map<HTMLElement, string>();

function clearDockMeta() {
  for (const el of dockMeta.keys()) el.removeAttribute("data-wtg-dock-meta");
  dockMeta.clear();
}

/** Append inside the native byline without moving any Spotify-owned nodes. */
function prepareDockMeta(host: HTMLElement, row: HTMLDivElement) {
  const title = host.querySelector('a[href*="/track/"]');
  const artist = host.querySelector('a[href*="/artist/"]');
  const branch = (el: Element | null) => {
    while (el?.parentElement && el.parentElement !== host)
      el = el.parentElement;
    return el instanceof HTMLElement && el.parentElement === host ? el : null;
  };
  const titleLine = branch(title);
  const line = branch(artist);
  const next = new Map<HTMLElement, string>();
  if (
    titleLine &&
    line &&
    line !== titleLine &&
    line !== artist &&
    !Array.from(line.querySelectorAll('button, input, [role="button"]')).some(
      (el) => !row.contains(el),
    )
  ) {
    next.set(host, "column");
    next.set(titleLine, "title");
    next.set(line, "line");
    if (row.parentElement !== line) line.appendChild(row);
  }
  for (const el of dockMeta.keys()) {
    if (!next.has(el)) el.removeAttribute("data-wtg-dock-meta");
  }
  dockMeta.clear();
  for (const [el, value] of next) {
    if (el.dataset.wtgDockMeta !== value) el.dataset.wtgDockMeta = value;
    dockMeta.set(el, value);
  }
  return next.size ? line : null;
}

function layoutGenreContainer(genreContainer: HTMLDivElement) {
  const parent = genreContainer.parentElement;
  const host =
    parent?.dataset.wtgDockMeta === "line" ? parent.parentElement : parent;
  if (!host) return;

  const playbackBar = genreContainer.dataset.style
    ? host.closest<HTMLElement>('[data-testid="now-playing-bar"]')
    : null;
  const safe = playbackBar?.getBoundingClientRect();
  if (playbackBar && safe) {
    const line = prepareDockMeta(host, genreContainer);
    genreContainer.style.position = "static";
    genreContainer.style.left = "";
    genreContainer.style.top = "";
    genreContainer.style.visibility = line ? "" : "hidden";
    genreContainer.hidden = !line;
    if (!line) return;
    genreContainer.dataset.dock = "inline";
    genreContainer.style.width = "";
    genreContainer.style.maxWidth = "";
    genreContainer.removeAttribute("data-wtg-hidden");
    coverBindings.get(genreContainer)?.(host);
    watchAnchor(genreContainer, [host, playbackBar], localTextScope(host));
    updateOverflow(genreContainer);
    return;
  }
  clearDockMeta();
  delete genreContainer.dataset.dock;
  genreContainer.hidden = false;
  genreContainer.style.position = "absolute";
  coverBindings.get(genreContainer)?.(host);
  const { box, watch } = resolveContentAnchor(host);
  // Re-measure on byline/host reflow (title/artist re-wrap) without a
  // window.resize; the watcher dedupes targets and never observes the row.
  const scope = localTextScope(host);
  watchAnchor(genreContainer, watch, scope);
  const widget = host.closest(
    '[data-testid="now-playing-widget"], [data-testid="now-playing-bar"]',
  );
  const limitRight = widget ? widget.getBoundingClientRect().right : box.right;
  const barEl = document.querySelector('[data-testid="playback-progressbar"]');
  const barRect = barEl ? barEl.getBoundingClientRect() : null;
  const positionEl = document.querySelector(
    '[data-testid="playback-position"]',
  );
  const positionRect = positionEl ? positionEl.getBoundingClientRect() : null;
  const ceiling = rowCeiling(box, positionRect, barRect, clockLabels(host));
  const available = Math.floor(
    ceiling !== null
      ? ceiling
      : Math.max(box.right - box.left, limitRight - box.left),
  );
  const left = box.left;
  const width = Math.max(0, Math.min(MAX_GENRE_WIDTH, available));
  genreContainer.style.width = `${width}px`;
  genreContainer.style.maxWidth = `${width}px`;
  const anchorParent =
    (genreContainer.offsetParent as HTMLElement | null) || host;
  const parentRect = anchorParent.getBoundingClientRect();
  const parentTop = parentRect.top + (anchorParent.clientTop || 0);
  const parentLeft = parentRect.left + (anchorParent.clientLeft || 0);
  const defaultTop = anchorTop(box, parentTop);
  genreContainer.style.top = `${defaultTop}px`;

  const rowHeight = genreContainer.offsetHeight;
  const barTop = barRect ? barRect.top : Number.POSITIVE_INFINITY;
  let clipBottom = Number.POSITIVE_INFINITY;
  for (
    let el = host.parentElement;
    el && el !== document.body;
    el = el.parentElement
  ) {
    if (getComputedStyle(el).overflow !== "visible") {
      clipBottom = el.getBoundingClientRect().bottom;
      break;
    }
  }
  // placeRowGeo anchors below `bottom`, lifts no higher than `top`, and runs
  // the progress-bar x-test against the box given here: hand it the row's REAL
  // x-range so a full-width host never fakes a bar collision.
  const rowBox: Box = {
    top: box.top,
    bottom: box.bottom,
    left,
    right: left + width,
  };
  const obstacleBox = avoidLocalText(scope, genreContainer, rowBox, rowHeight);
  const geo = placeRowGeo({
    host: obstacleBox,
    bar: barRect,
    rowHeight,
    clipBottom,
  });
  const placed = {
    left: left - parentLeft,
    top: geo.top - parentTop,
    hidden: geo.hidden,
    action: geo.action,
    overlaps: geo.overlaps,
  };
  console.info("[WTG] layout", {
    height: rowHeight,
    left: placed.left,
    top: placed.top,
    barTop,
    overlaps: placed.overlaps,
    action: placed.action,
  });
  genreContainer.style.left = `${placed.left}px`;
  genreContainer.style.top = `${placed.top}px`;
  if (placed.hidden) {
    // LAST RESORT: row cannot fit even after shifting up; fall back to tooltip.
    genreContainer.style.visibility = "hidden";
    genreContainer.setAttribute("data-wtg-hidden", "1");
    host.title = genreContainer.textContent || "";
  } else {
    genreContainer.style.visibility = "";
    genreContainer.removeAttribute("data-wtg-hidden");
    if (host.title && host.title === (genreContainer.textContent || "")) {
      host.removeAttribute("title");
    }
  }
  updateOverflow(genreContainer);
  scheduleClockRefit(genreContainer, host);
}

/** Fit interactive labels first; the badge only uses spare space. */
function updateOverflow(genreContainer: HTMLDivElement) {
  const existing = genreContainer.querySelector(".genre-more-chip");
  const tags = Array.from(
    genreContainer.querySelectorAll<HTMLElement>(".genre-tag"),
  );
  tags.forEach((tag) => {
    tag.style.display = "";
  });
  const badge = genreContainer.querySelector<HTMLElement>(
    ".genre-source-badge",
  );
  const family = genreContainer.querySelector<HTMLElement>(".wtg-family-all");
  const controls =
    genreContainer.querySelector<HTMLElement>(".wtg-row-controls");
  const inline = genreContainer.dataset.dock === "inline";
  const capsule =
    !inline && genreContainer.dataset.style === "capsule" && controls;
  if (family && controls) family.hidden = false;
  let compactSourceWidth = 0;
  if (badge?.dataset.label)
    paintSourceMark(
      badge,
      Boolean((capsule || inline) && matchMedia("(width < 900px)").matches),
    );
  // Measure the controls without the source (including its gap) in the way.
  if (badge) badge.hidden = true;
  const artist = inline
    ? genreContainer.parentElement?.firstElementChild
    : null;
  const rowGap = parseFloat(getComputedStyle(genreContainer).columnGap);
  const width = genreContainer.clientWidth;
  const protectedArtist = artist ? Math.min(artist.scrollWidth, 48) : 0;
  const dockBudget = inline
    ? (genreContainer.parentElement?.clientWidth ?? 0) - 9
    : 0;
  let dockUsed = 0;
  existing?.remove();
  if (
    (width > 0 || dockBudget > 0) &&
    (tags.length > 1 || ((capsule || inline) && tags.length))
  ) {
    const widths = tags.map((tag) =>
      Math.ceil(Math.max(tag.scrollWidth, tag.getBoundingClientRect().width)),
    );
    const familyWidth = family
      ? Math.ceil(family.getBoundingClientRect().width)
      : 0;
    const gap = controls
      ? Number.parseFloat(getComputedStyle(controls).columnGap)
      : undefined;
    let fit;
    if (inline && controls) {
      const spacing = gap ?? 4;
      const room = dockBudget - familyWidth - (family ? spacing : 0);
      fit = fitCapsuleTags(
        Math.max(CHIP_WIDTH, room - protectedArtist),
        widths,
        spacing,
      );
      dockUsed =
        familyWidth +
        fit.show.reduce((sum, i) => sum + widths[i], 0) +
        (fit.hidden ? CHIP_WIDTH : 0) +
        Math.max(
          0,
          fit.show.length +
            Number(Boolean(fit.hidden)) +
            Number(Boolean(family)) -
            1,
        ) *
          spacing;
    } else if (capsule && controls) {
      const css = getComputedStyle(controls);
      const rowGap = parseFloat(getComputedStyle(genreContainer).columnGap);
      const gap = parseFloat(css.columnGap);
      const border =
        parseFloat(css.borderLeftWidth) + parseFloat(css.borderRightWidth);
      const note = genreContainer.querySelector(".genre-local-note");
      const available = width - (note ? rowGap : 0) - border;
      let room = Math.min(parseFloat(css.maxWidth) - border, available);
      if (badge && badge.dataset.noMark !== "true") {
        badge.hidden = false;
        const sourceWidth = Math.ceil(badge.scrollWidth);
        if (badge.hasAttribute("data-compact"))
          compactSourceWidth = sourceWidth + rowGap;
        badge.hidden = true;
        // Keep the compact source intact; at extreme widths preserve the counter first.
        const withSource = available - sourceWidth - rowGap;
        if (withSource >= CHIP_WIDTH) room = Math.min(room, withSource);
      }
      fit = fitCapsuleTags(room, widths, gap);
      if (family) {
        const withFamily = fitCapsuleTags(
          room - familyWidth - gap,
          widths,
          gap,
        );
        // Preserve the whole labels first; the action remains in the cover menu.
        family.hidden =
          withFamily.hidden !== fit.hidden ||
          room < familyWidth + gap + CHIP_WIDTH;
        if (!family.hidden) fit = withFamily;
      }
    } else {
      fit = fitTags(
        controls ? width - 2 : width,
        familyWidth,
        widths,
        Number.isFinite(gap) ? gap : undefined,
      );
    }
    const visible = new Set(fit.show);
    tags.forEach((tag, index) => {
      tag.style.display = visible.has(index) ? "" : "none";
    });
    if (fit.hidden > 0) {
      const hidden = tags.filter((_, index) => !visible.has(index));
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "genre-more-chip";
      chip.textContent = `+${fit.hidden}`;
      chip.title = `${fit.hidden} hidden genres: ${hidden.map((tag) => tag.textContent ?? "").join(", ")}`;
      chip.setAttribute(
        "aria-label",
        `${chip.textContent} hidden genre${fit.hidden === 1 ? "" : "s"}`,
      );
      chip.setAttribute("aria-haspopup", "listbox");
      chip.setAttribute("aria-expanded", "false");
      chip.addEventListener("click", () => toggleHiddenGenres(chip, hidden));
      chip.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          toggleHiddenGenres(chip, hidden);
        }
      });
      if (capsule) capsule.appendChild(chip);
      else if (controls) controls.insertBefore(chip, family);
      else genreContainer.insertBefore(chip, family ?? badge);
    }
  }
  if (badge) {
    // The badge may only claim space that is unused by the controls.
    const remaining = width - (controls?.scrollWidth ?? 0) - (controls ? 2 : 0);
    if (inline) {
      badge.hidden = badge.dataset.noMark === "true";
      if (
        !badge.hidden &&
        dockUsed + rowGap + Math.ceil(badge.getBoundingClientRect().width) >
          dockBudget - protectedArtist
      )
        badge.hidden = true;
      return;
    }
    badge.hidden =
      badge.dataset.noMark === "true" || remaining < (compactSourceWidth || 20);
  }
}

function toggleHiddenGenres(chip: HTMLButtonElement, hidden: HTMLElement[]) {
  const previous = document.querySelector(".genre-more-popover");
  if (previous) {
    previous.remove();
    chip.setAttribute("aria-expanded", "false");
    return;
  }
  const list = document.createElement("div");
  list.className = "genre-more-popover";
  list.setAttribute("role", "listbox");
  hidden.forEach((tag) => {
    const item = document.createElement("button");
    item.type = "button";
    item.setAttribute("role", "option");
    item.textContent = tag.textContent ?? "";
    item.addEventListener("click", () => {
      list.remove();
      chip.setAttribute("aria-expanded", "false");
      void clickGenreTag(tag.getAttribute("genre") ?? item.textContent ?? "");
    });
    list.appendChild(item);
  });
  document.body.appendChild(list);
  const { top, left } = popoverPosition(
    chip.getBoundingClientRect(),
    list.getBoundingClientRect(),
    { width: window.innerWidth, height: window.innerHeight },
  );
  list.style.top = `${top}px`;
  list.style.left = `${left}px`;
  chip.setAttribute("aria-expanded", "true");
  hidden[0] && list.querySelector<HTMLElement>("button")?.focus();
  const close = (event: Event) => {
    if (!list.contains(event.target as Node) && event.target !== chip) {
      list.remove();
      chip.setAttribute("aria-expanded", "false");
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    }
  };
  const key = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      list.remove();
      chip.setAttribute("aria-expanded", "false");
      chip.focus();
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    }
  };
  const closeOnViewportChange = (event: Event) => {
    close(event);
    if (!list.isConnected) {
      window.removeEventListener("resize", closeOnViewportChange);
      window.removeEventListener("scroll", closeOnViewportChange, true);
    }
  };
  window.addEventListener("resize", closeOnViewportChange);
  window.addEventListener("scroll", closeOnViewportChange, true);
  document.addEventListener("pointerdown", closeOnViewportChange);
  document.addEventListener("keydown", key);
}

async function renderGenres(
  genreContainer: HTMLDivElement,
  genres: string[],
  source: GenreResult["source"],
  confidence = 1,
  mountFamily?: (target: HTMLElement) => void,
  corroboratedBy?: string[],
  evidence?: ChipEvidence[],
) {
  const controls = document.createElement("div");
  controls.className = "wtg-row-controls";
  genreContainer.replaceChildren(controls);

  const lang = currentLang(safeStorage());
  const sb = sourceBadge({ source, confidence, corroboratedBy }, lang);
  for (const [index, genre] of genres.entries()) {
    const origin = evidence?.[index]?.result;
    const chipBadge = origin ? sourceBadge(origin, lang) : sb;
    const genreTag = document.createElement("button");
    genreTag.type = "button";
    genreTag.className =
      "TextElement-marginal-textSubdued-text encore-text-marginal genre-tag";
    genreTag.textContent = camelize(genre);
    genreTag.setAttribute("genre", genre);
    const note = seedNoteFor(lang, genre);
    genreTag.title = note ? `${note}\n${chipBadge.title}` : chipBadge.title;
    genreTag.addEventListener("click", () => clickGenreTag(genre, chipBadge));
    controls.appendChild(genreTag);
  }

  mountFamily?.(controls);
  if (source === "local") {
    const note = seedNoteFor(lang, genres[0]) ?? seedNoteFor("tr", genres[0]);
    if (note) {
      const line = document.createElement("span");
      line.className = "genre-local-note";
      line.lang = "tr";
      line.textContent = note;
      line.title = note;
      genreContainer.appendChild(line);
    }
  }
  const label =
    source === "Deezer" ? `${tr("Track", lang)} · ${sb.text}` : sb.text;
  if (source?.trim() && label.trim()) {
    const badge = document.createElement("span");
    badge.className = "genre-source-badge";
    badge.lang = lang;
    badge.setAttribute("role", "img");
    badge.dataset.ariaTemplate = tr("source: {label}", lang);
    const mark = sourceMark(source, lang);
    if (mark) {
      badge.dataset.provider = mark.provider;
      badge.dataset.scope = mark.scope;
      badge.dataset.markLabel = mark.label;
    }
    badge.dataset.label = label;
    badge.dataset.tooltip = sb.title;
    paintSourceMark(badge, false);
    genreContainer.appendChild(badge);
  }

  await mountGenreContainer(genreContainer);
  requestAnimationFrame(() => {
    if (!disposed) layoutGenreContainer(genreContainer);
  });
}

function hostFamilyGenres(item: Spicetify.PlayerTrack) {
  const artists = (item.artists ?? []) as Array<{ genres?: unknown }>;
  return [
    item.metadata?.genre,
    ...(Array.isArray(item.metadata?.genres) ? item.metadata.genres : []),
    ...artists.flatMap(({ genres }) => (Array.isArray(genres) ? genres : [])),
  ].filter(
    (value): value is string =>
      typeof value === "string" && Boolean(value.trim()),
  );
}

function setupTrackActions(
  container: HTMLDivElement,
  item: Spicetify.PlayerTrack,
  lifetime: AbortSignal,
  lang: Lang,
  seed: FamilySeed,
  deps: LookupDeps,
) {
  const title = item.name || item.metadata?.title;
  const validTrack = /^spotify:track:[A-Za-z0-9]{22}$/.test(item.uri);
  const hostEvidence = hostFamilyGenres(item).map((name) => ({
    name,
    source: "Spotify",
  }));
  let evidence = hostEvidence;
  let cached: TrackFamily | undefined;
  let empty = false;
  let opening = false;
  let playing = false;
  let chip: HTMLButtonElement | undefined;
  let cover: HTMLElement | null = null;
  let unbind: (() => void) | undefined;
  const active = () =>
    !lifetime.aborted &&
    container.isConnected &&
    Spicetify.Player.data?.item?.uri === item.uri;
  const hasGenres = () =>
    validTrack && Boolean(title && evidence.some(({ name }) => name.trim()));
  const canOpen = () =>
    !empty &&
    hasGenres() &&
    typeof Spicetify.PopupModal?.display === "function";
  const notify = (message: string) =>
    Spicetify.showNotification(tr(message, lang), true);
  async function openFamily(from: HTMLElement) {
    const debug = artistPanelDebug()?.family;
    if (debug) debug.calls++;
    if (!active()) {
      if (debug) debug.last = "stale";
      return;
    }
    if (opening) {
      if (debug) debug.last = "busy";
      return;
    }
    if (!canOpen() || !title) {
      if (debug) debug.last = empty ? "empty" : "disabled";
      notify("Could not find track family");
      return;
    }
    if (debug) debug.last = "loading";
    opening = true;
    const currentChip = chip;
    currentChip?.setAttribute("aria-busy", "true");
    const request = genreRequestId;
    const snapshot = evidence;
    try {
      const result =
        cached ??
        (await readTrackFamily(
          Spicetify.GraphQL,
          evidence,
          seed,
          discoveryLocale(),
          lifetime,
          deps,
        ));
      if (!active() || request !== genreRequestId) {
        if (debug) debug.last = "stale";
        return;
      }
      if (!result) {
        if (debug) debug.last = "empty";
        if (evidence === snapshot) {
          empty = true;
          const focused = chip === document.activeElement;
          chip?.remove();
          layoutGenreContainer(container);
          if (focused) cover?.focus({ preventScroll: true });
        }
        notify("No genre combination for this track");
        return;
      }
      if (evidence === snapshot) cached = result;
      const opened = showFamily(result, item, title, lang, from);
      if (debug) debug.last = opened ? "opened" : "error";
      if (!opened) notify("Could not find track family");
    } catch {
      if (debug)
        debug.last = active() && request === genreRequestId ? "error" : "stale";
      if (active() && request === genreRequestId)
        notify("Could not find track family");
    } finally {
      opening = false;
      currentChip?.removeAttribute("aria-busy");
    }
  }
  async function startRadio() {
    if (playing || !active()) return;
    playing = true;
    try {
      const context = await trackRadioContext(
        Spicetify.Platform?.RequestBuilder,
        item.uri,
      );
      if (!active()) return;
      if (!context) throw Error("Unavailable playback context");
      await Spicetify.Player.playUri(context);
    } catch {
      if (active()) notify("Could not start playback");
    } finally {
      playing = false;
    }
  }
  const actions = (): CoverAction[] => {
    if (!active()) return [];
    const result: CoverAction[] = [];
    if (canOpen())
      result.push({
        label: tr("This track’s family", lang),
        run: (from) => void openFamily(from),
      });
    if (
      validTrack &&
      typeof Spicetify.Platform?.RequestBuilder?.build === "function" &&
      typeof Spicetify.Player.playUri === "function"
    )
      result.push({
        label: tr("Start radio", lang),
        run: () => void startRadio(),
      });
    const artist = seed.artist;
    if (
      artist &&
      typeof Spicetify.PopupModal?.display === "function" &&
      typeof Spicetify.GraphQL?.Request === "function"
    )
      result.push({
        label: tr("Artist profile", lang),
        run: (from) => {
          if (!active()) return;
          const shell = openTrackPanel(
            tr("Artist profile", lang),
            lang,
            `track-artist:${item.uri}`,
            from,
          );
          if (shell) void shell.sidebar.openFromGrid(artist, from);
        },
      });
    return result;
  };
  coverBindings.set(container, (host) => {
    const scope =
      host.closest(
        '[data-testid="now-playing-widget"], .main-nowPlayingWidget',
      ) ??
      host.closest('[data-testid="now-playing-bar"]') ??
      host;
    const next = actions().length
      ? scope.querySelector<HTMLElement>(
          '[data-testid^="CoverSlot"], .main-nowPlayingWidget-coverArt',
        )
      : null;
    if (next === cover) return;
    unbind?.();
    cover = next;
    unbind = cover
      ? bindCoverMenu(cover, tr("Album cover", lang), actions, lifetime)
      : undefined;
  });
  lifetime.addEventListener(
    "abort",
    () => {
      coverBindings.delete(container);
      unbind?.();
    },
    { once: true },
  );
  return {
    setGenres(genres: GenreEvidence[]) {
      evidence = [...genres, ...hostEvidence];
      cached = undefined;
      empty = false;
    },
    mount(target: HTMLElement = container) {
      chip = undefined;
      if (!canOpen() || !title) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "wtg-family-all";
      const label = document.createElement("span");
      label.textContent = familyChipLabel(safeStorage(), lang);
      button.dataset.label = label.textContent;
      button.lang = lang;
      button.append(label);
      button.title = tr("Artists, tracks and albums close to this track", lang);
      button.setAttribute("aria-label", button.title);
      button.setAttribute("aria-haspopup", "dialog");
      button.setAttribute("aria-expanded", "false");
      artistPanelDebug(); // Exposes calls=0 even when a pointer never reaches the chip.
      button.addEventListener("click", () => void openFamily(button));
      target.append(button);
      chip = button;
    },
  };
}

function mountGrain(surface: HTMLElement) {
  const grain = document.createElement("span");
  grain.className = "wtg-grain";
  grain.setAttribute("aria-hidden", "true");
  surface.append(grain);
}

function designSource(text: string) {
  const source = document.createElement("span");
  source.className = "wtg-design-source";
  source.textContent = text;
  return source;
}

function familySource(text: string, prefix = "") {
  const badge = document.createElement("span");
  badge.className = "wtg-family-source";
  badge.textContent = prefix + text;
  return badge;
}

function familyRowDetail(name: string, source: HTMLElement) {
  const detail = document.createElement("span");
  detail.className = "wtg-family-row-detail";
  detail.append(relatedName(name), source);
  return detail;
}

function openTrackPanel(
  label: string,
  lang: Lang,
  stateKey: string,
  from: HTMLElement,
  family = false,
) {
  retireGenreCard?.();
  disposeGenreTasting?.();
  const requestId = ++genreRequestId;
  const card = document.createElement("div");
  card.className = "wtg-info-card wtg-family-card";
  card.dataset.wtgPopup = String(requestId);
  const active = () => card.isConnected && requestId === genreRequestId;
  const sidebar = attachArtistPanel(
    card,
    lang,
    () => stateKey,
    active,
    undefined,
    (reason) => {
      retire(reason);
      Spicetify.PopupModal.hide();
      if (from.isConnected) from.focus({ preventScroll: true });
    },
  );
  sidebar.panel.classList.add("wtg-track-panel");
  if (family) {
    card.classList.add("wtg-design-neighbors");
    sidebar.panel.classList.add("wtg-family-panel");
  }
  let missing = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const opener =
    family && from.classList.contains("wtg-family-all") ? from : null;
  const replace = () => retire("replaced");
  const retire = (reason: PanelDismissReason) => {
    opener?.setAttribute("aria-expanded", "false");
    clearInterval(timer);
    sidebar.dismiss(reason);
    removeGenreCard(card);
    if (retireGenreCard === replace) retireGenreCard = undefined;
    if (reconcileGenreCard === reconcile) reconcileGenreCard = undefined;
  };
  const reconcile = () => {
    if (!active()) {
      const copy = document.querySelector(`[data-wtg-popup="${requestId}"]`);
      if (!copy) return;
      copy.replaceWith(card);
    }
    missing = 0;
    if (sidebar.needsAnchor()) sidebar.reanchor();
  };
  retireGenreCard = replace;
  reconcileGenreCard = reconcile;
  try {
    Spicetify.PopupModal.display({
      title: label.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`),
      content: card,
    });
  } catch {
    replace();
    return;
  }
  if (!active()) {
    replace();
    return;
  }
  if (typeof MutationObserver !== "undefined") {
    watchGenreCards();
    timer = setInterval(() => {
      reconcile();
      if (active()) missing = 0;
      else if (++missing === 2) retire("popup-detached");
    }, 500);
  }
  opener?.setAttribute("aria-expanded", "true");
  return { sidebar, active };
}

function showFamily(
  family: TrackFamily,
  item: Spicetify.PlayerTrack,
  title: string,
  lang: Lang,
  from: HTMLElement,
) {
  const label = tr("Around {track}", lang).replace("{track}", () => title);
  const shell = openTrackPanel(label, lang, `family:${item.uri}`, from, true);
  if (!shell) return;
  const { sidebar, active } = shell;

  const buttonFor = (
    label: string,
    css: string,
    action: (button: HTMLButtonElement) => void,
    staysInPanel = false,
  ) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = css;
    button.textContent = label;
    button.addEventListener("click", (event) => {
      if (staysInPanel) {
        event.preventDefault();
        event.stopPropagation();
      }
      if (active()) action(button);
    });
    return button;
  };
  const imageFor = (image: string | undefined, name: string, css: string) =>
    rowImage(image, Array.from(name)[0] ?? "", css);
  const disclose = (
    parent: HTMLElement,
    nodes: HTMLElement[],
    count: number,
    css: string,
    label: string,
  ) => {
    parent.append(...nodes);
    if (nodes.length <= count) return;
    const toggle = buttonFor(label, css, () =>
      paint(toggle.getAttribute("aria-expanded") !== "true"),
    );
    const paint = (expanded: boolean) => {
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.textContent = expanded ? tr("Show less", lang) : label;
      nodes.slice(count).forEach((node) => {
        node.hidden = !expanded;
      });
    };
    paint(false);
    parent.append(toggle);
  };
  const body = document.createElement("div");
  body.className = "wtg-family-body";
  const chips = document.createElement("div");
  chips.className = "wtg-family-chips";
  disclose(
    chips,
    family.genres.map(({ name, source, broad }) => {
      const chip = buttonFor(
        "",
        `wtg-family-chip${broad ? " wtg-family-chip--broad" : ""}`,
        () => void clickGenreTag(name),
      );
      const label = document.createElement("span");
      label.textContent = camelize(name);
      chip.append(label, familySource(sourceLabel(source, lang), " · "));
      return chip;
    }),
    4,
    "wtg-family-more-genres",
    `+${family.genres.length - 4}`,
  );
  if (family.genres.length) {
    const primary = family.genres[0];
    const context = document.createElement("div");
    context.className = "wtg-design-context";
    const source = sourceLabel(primary.source, lang);
    const why = document.createElement("p");
    const scope = tr(primary.broad ? "Broad genre" : "Fine genre", lang);
    const count = new Intl.NumberFormat(lang).format(family.tracks.length);
    why.textContent = `${camelize(primary.name)} · ${scope} · ${source} · ${count} ${tr("neighbors", lang)}`;
    context.append(chips, designSource(source), why);
    body.append(context);
  }
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  const trackRows = new Map<string, HTMLButtonElement>();
  const player = Spicetify.Player;
  const syncPlayingRows = () => {
    const data = player.data;
    for (const [uri, row] of trackRows) {
      if (data?.item?.uri === uri && data.isPaused === false)
        row.setAttribute("aria-current", "true");
      else row.removeAttribute("aria-current");
    }
  };
  let playing = false;
  const play = async (uri: string, radio: boolean) => {
    if (playing) return;
    playing = true;
    status.textContent = "";
    try {
      const context = radio
        ? await trackRadioContext(Spicetify.Platform?.RequestBuilder, uri)
        : uri;
      if (!active()) return;
      if (!context) throw Error("Unavailable playback context");
      await player.playUri(context);
      if (active()) syncPlayingRows();
    } catch {
      if (active()) status.textContent = tr("Could not start playback", lang);
    } finally {
      playing = false;
    }
  };
  const attribution = ({ reason, source }: FamilyAttribution) => {
    const labels = {
      seed: "Artist",
      album: "Album",
      label: "Record label",
      fine: "Style",
      related: "Similar artists",
      broad: "Broad",
    } as const;
    return familySource(
      `${tr(labels[reason], lang)} · ${sourceLabel(source, lang)}`,
    );
  };
  if (family.tracks.length) {
    const count = new Intl.NumberFormat(lang).format(family.tracks.length);
    const { group, heading } = discoverySection(tr("Nearest tracks", lang));
    group.classList.add("wtg-design-neighbor-tracks");
    const pagination = document.createElement("div");
    pagination.className = "wtg-design-pagination";
    const counter = document.createElement("span");
    const limit = 6;
    const rows: HTMLButtonElement[] = [];
    heading.classList.add("wtg-track-count");

    family.tracks.forEach((track, index) => {
      const row = buttonFor(
        "",
        "wtg-artist-track wtg-family-track",
        () => void play(track.uri, false),
      );
      const rank = document.createElement("span");
      rank.className = "wtg-artist-rank";
      rank.textContent = String(index + 1);
      const duration = document.createElement("span");
      duration.className = "wtg-artist-duration";
      if (track.duration !== undefined) {
        const seconds = Math.floor(track.duration / 1000);
        duration.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
      }
      row.title = track.name;
      trackRows.set(track.uri, row);
      const detail = document.createElement("span");
      detail.className = "wtg-family-row-detail";
      detail.append(relatedName(track.name));
      if (track.artistName) {
        const credit = document.createElement("span");
        credit.className = "wtg-family-credit";
        credit.textContent = track.artistName;
        detail.append(credit);
      }
      detail.append(attribution(track));
      row.append(
        rank,
        imageFor(track.image, track.name, "wtg-info-cover"),
        detail,
        duration,
      );
      rows.push(row);
      group.append(row);
    });
    const more = buttonFor("", "wtg-design-more", () =>
      paint(more.getAttribute("aria-expanded") !== "true"),
    );
    const paint = (expanded: boolean) => {
      const visible = expanded ? rows.length : Math.min(limit, rows.length);
      rows.forEach((row, i) => {
        row.hidden = i >= visible;
      });
      heading.textContent = `${tr("Nearest tracks", lang)} · ${new Intl.NumberFormat(lang).format(visible)}`;
      counter.textContent = `${visible} / ${count} ${tr("neighbors", lang)}`;
      more.setAttribute("aria-expanded", String(expanded));
      more.textContent = expanded
        ? tr("Show less", lang)
        : tr("Show more", lang);
    };
    pagination.append(counter);
    if (rows.length > limit) pagination.append(more);
    paint(false);
    group.append(pagination);
    body.append(group);
  }
  if (family.artists.length) {
    const { group } = discoverySection(tr("Similar artists", lang));
    const rows = family.artists.map((artist) => {
      const row = buttonFor(
        "",
        "wtg-info-related-artist wtg-family-artist",
        () => sidebar.openFromGrid(artist, from),
        true,
      );
      row.title = artist.name;
      row.append(
        imageFor(artist.image, artist.name, "wtg-info-related-avatar"),
        familyRowDetail(artist.name, attribution(artist)),
      );
      return row;
    });
    disclose(
      group,
      rows,
      6,
      "wtg-family-more-artists",
      tr("+{count} more", lang).replace(
        "{count}",
        String(family.artists.length - 6),
      ),
    );
    body.append(group);
  }
  if (family.albums.length) {
    const { group } = discoverySection(tr("Albums", lang));
    for (const album of family.albums) {
      const row = infoLink("", album.uri, `/album/${album.uri.slice(14)}`);
      row.className = "wtg-info-related-artist wtg-family-album";
      row.title = album.name;
      row.append(
        imageFor(album.image, album.name, "wtg-info-cover"),
        familyRowDetail(album.name, attribution(album)),
      );
      group.append(row);
    }
    body.append(group);
  }
  const artist =
    item.artists
      ?.map((a) => a.name)
      .filter(Boolean)
      .join(", ") ||
    item.metadata?.artist_name ||
    "";
  const byline = document.createElement("span");
  byline.className = "wtg-family-byline";
  const trackTitle = document.createElement("span");
  trackTitle.className = "wtg-artist-name wtg-family-title";
  trackTitle.textContent = trackTitle.title = tr("Neighbors", lang);
  byline.textContent = [title, artist].filter(Boolean).join(" · ");
  const cover = imageFor(
    spotifyImage(item.metadata?.image_url) ??
      spotifyImage(item.metadata?.image_xlarge_url),
    title,
    "wtg-info-cover wtg-family-cover",
  );
  const radio = buttonFor(
    tr("Start radio", lang),
    "wtg-artist-radio wtg-family-radio",
    () => void play(item.uri, true),
  );
  const paintFamily = () =>
    sidebar.showCustom(
      from,
      label,
      cover,
      [trackTitle, byline],
      body,
      [radio, status],
      paintFamily,
      () => {
        syncPlayingRows();
        for (const event of ["songchange", "onplaypause"])
          player.addEventListener?.(event, syncPlayingRows);
        return () => {
          for (const event of ["songchange", "onplaypause"])
            player.removeEventListener?.(event, syncPlayingRows);
        };
      },
    );
  paintFamily();
  return true;
}

const genreTranslations = {
  englishSource: "English source",
  source: "Source",
  topArtists: "Top Artists",
  related: "Related genres",
} as const;

const spotifyId = (id: unknown): id is string =>
  typeof id === "string" && /^[a-zA-Z0-9]{22}$/.test(id);

export async function clickGenreTag(
  genre: string,
  badge?: ReturnType<typeof sourceBadge>,
) {
  retireGenreCard?.();
  disposeGenreTasting?.();
  const requestId = ++genreRequestId;
  // Provisional identity is for genres without a verified Spotify ID and for
  // selections made while the existing genre lookup is still in flight.
  const fallbackId = `term:${genre.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ")}`;
  let genreId = fallbackId;
  const stateKey = () => genreId;
  expirePanelState(Date.now());
  const title = camelize(genre);
  const lang = currentLang(safeStorage());
  const oneLiner = seedNoteFor(lang, genre);
  const fallback: PopupInfo = {
    query: genre,
    lang,
    description: null,
    fallbackNote: false,
    attribution: [],
  };
  const card = document.createElement("div");
  card.className = "wtg-info-card wtg-design-genre";
  card.dataset.wtgPopup = String(requestId);
  const main = document.createElement("div");
  main.className = "wtg-info-main";
  const header = document.createElement("header");
  const head = document.createElement("div");
  head.className = "wtg-design-head";
  const eyebrow = document.createElement("span");
  eyebrow.className = "wtg-design-label";
  eyebrow.textContent = tr("Genre", lang);
  const name = document.createElement("h2");
  name.textContent = title;
  const summary = document.createElement("div");
  summary.className = "wtg-design-summary";
  head.append(eyebrow, name, summary);
  if (badge?.text) {
    const source = designSource(badge.text);
    source.title = badge.title;
    head.append(source);
  }
  const close = document.createElement("button");
  close.type = "button";
  close.className = "wtg-design-close";
  close.textContent = "×";
  close.setAttribute("aria-label", tr("Close", lang));
  close.addEventListener("click", () => {
    if (!current()) return;
    retire("popup-detached");
    Spicetify.PopupModal.hide();
  });
  head.append(close);
  const intro = document.createElement("div");
  const cachedInfo = savedGenreInfo(genre, lang)?.info;
  if (oneLiner || cachedInfo)
    renderIntro(intro, cachedInfo ?? fallback, oneLiner);
  header.append(head, intro);
  const artists = discoverySection(tr(genreTranslations.topArtists, lang));
  const artistHead = document.createElement("div");
  artistHead.className = "wtg-design-section-head";
  artistHead.append(artists.heading);
  artists.group.prepend(artistHead);
  const playlists = discoverySection(tr("Community playlists", lang));
  artists.group.className += " wtg-design-artists";
  playlists.group.className += " wtg-design-playlists";
  const artistBody = document.createElement("div");
  artists.group.appendChild(artistBody);
  const showArtistLoading = () => {
    artists.group.setAttribute("aria-busy", "true");
    artistBody.replaceChildren(artistSkeleton());
  };
  showArtistLoading();
  playlists.group.setAttribute("aria-busy", "true");
  const discovery = discoverySection(tr("Explore", lang));
  const links = document.createElement("div");
  links.className = "wtg-info-links";
  const targets = discoveryTargets(genre, lang);
  targets.forEach((target) => links.appendChild(discoveryLink(target, lang)));
  const footer = discovery.group;
  footer.className += " wtg-design-footer";
  const explore = document.createElement("details");
  const trigger = document.createElement("summary");
  trigger.textContent = `${tr("Explore", lang)} →`;
  explore.append(trigger, links);
  footer.replaceChildren(explore);
  const column = document.createElement("div");
  column.className = "wtg-design-column";
  main.append(header, artists.group, playlists.group);
  column.append(main);
  if (targets.length) column.append(footer);
  card.append(column);
  mountGrain(card);
  // The host interpolates the title into HTML and an attribute.
  Spicetify.PopupModal.display({
    title: title.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`),
    content: card,
  });
  const cardNetwork = new AbortController();
  let activeCard = true;
  const current = () =>
    activeCard &&
    requestId === genreRequestId &&
    document.contains?.(card) !== false;
  const player = Spicetify.Player;
  const tasting =
    typeof player?.playUri === "function" && typeof player?.pause === "function"
      ? createTasting(player, current)
      : undefined;
  const sidebar = attachArtistPanel(card, lang, stateKey, current, tasting);
  let shell = card.closest("generic-modal");
  let popup = card.closest(".spicetify-popup-content");
  const onHostClose = (event: MouseEvent) => {
    const target = event.target as Element | null;
    if (
      shell?.contains(target) &&
      (target?.closest(".spicetify-popup-closeBtn") ||
        target?.matches(".GenericModal__overlay"))
    )
      retire("popup-detached");
  };
  document.addEventListener?.("click", onHostClose, true);
  let missing = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  function retire(reason: "popup-detached" | "replaced") {
    activeCard = false;
    cardNetwork.abort();
    window.removeEventListener?.("online", onCardOnline);
    window.removeEventListener?.("offline", onCardOffline);
    clearInterval(timer);
    document.removeEventListener?.("click", onHostClose, true);
    sidebar.dismiss(reason);
    disposeGenreTasting?.();
    if (retireGenreCard === replace) retireGenreCard = undefined;
    if (reconcileGenreCard === reconcile) reconcileGenreCard = undefined;
    removeGenreCard(card);
  }
  const replace = () => retire("replaced");
  function reconcile() {
    if (!activeCard) return;
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>("[data-wtg-popup]"),
    );
    if (!current()) {
      const copy = candidates.find(
        (node) => node.dataset.wtgPopup === String(requestId),
      );
      if (copy) copy.replaceWith(card);
      else {
        // The host can replace all inner content without copying our marker.
        // Only reclaim a blank surface inside the same, still-open popup.
        const host = popup?.isConnected
          ? popup
          : shell?.querySelector(".spicetify-popup-content");
        const liveTitle = shell?.querySelector(
          ".spicetify-popup-title",
        )?.textContent;
        if (
          host &&
          liveTitle === title &&
          !host.textContent?.trim() &&
          !host.querySelector("button, a, input")
        ) {
          (host.querySelector("main") ?? host).append(card);
        }
      }
      if (current()) {
        missing = 0;
        shell = card.closest("generic-modal");
        popup = card.closest(".spicetify-popup-content");
        sidebar.reanchor();
      }
    } else if (column.parentElement !== card || sidebar.needsAnchor()) {
      card.replaceChildren(column, sidebar.backdrop, sidebar.panel);
      sidebar.reanchor();
    }
    for (const node of candidates) if (node !== card) removeGenreCard(node);
  }
  retireGenreCard = replace;
  reconcileGenreCard = reconcile;
  if (typeof MutationObserver !== "undefined") {
    watchGenreCards();
    reconcile();
    timer = setInterval(() => {
      reconcile();
      if (current()) missing = 0;
      else if (++missing === 2) retire("popup-detached");
    }, 500);
  }
  if (tasting) {
    const changed = () => tasting.check();
    const dispose = () => {
      player.removeEventListener?.("songchange", changed);
      player.removeEventListener?.("onplaypause", changed);
      tasting.stop();
      if (disposeGenreTasting === dispose) disposeGenreTasting = undefined;
    };
    disposeGenreTasting = dispose;
    player.addEventListener?.("songchange", changed);
    player.addEventListener?.("onplaypause", changed);
  }
  const api = Spicetify.GraphQL;
  let cardLookup = new AbortController();
  const cardSignal = () =>
    AbortSignal.any([cardNetwork.signal, cardLookup.signal]);
  const resolveMapping = (signal: AbortSignal) =>
    resolveGenreUri(api, genre, safeStorage(), Date.now(), signal);
  const getDescription = (signal: AbortSignal) =>
    fetchGenreInfo(genre, lang, { interactive: true, signal }).catch(
      () => undefined,
    );
  const syncPanel = (uri?: string | null) => {
    if (!current()) return;
    const resolvedId = pathForGenreUri(uri)?.slice("/genre/".length);
    if (resolvedId) {
      const provisional = panelState.get(fallbackId);
      const canonical = panelState.get(resolvedId);
      if (provisional && (!canonical || provisional.at >= canonical.at)) {
        panelState.set(resolvedId, provisional);
      }
      panelState.delete(fallbackId);
      genreId = resolvedId;
    }
    sidebar.restore();
  };
  const cardStart = cardSignal();
  const genreUri = resolveMapping(cardStart);
  const savedUri = staleGenreUri(genre, safeStorage());
  const restorePanel = savedUri
    ? (syncPanel(savedUri), Promise.resolve())
    : genreUri.then((uri) => {
        if (!cardStart.aborted) syncPanel(uri);
      });
  const description = getDescription(cardStart);
  let notes = cachedInfo;
  const updateDetails = (found?: GenreInfo) => {
    if (!current()) return;
    if (found?.description || !notes?.description) notes = found;
    const info = notes ?? fallback;
    renderIntro(intro, info, oneLiner);
    discovery.group.querySelector(".wtg-info-related")?.remove();
    if (found?.related.length && targets.length) {
      const related = document.createElement("div");
      related.className = "wtg-info-related";
      const label = document.createElement("span");
      label.className = "wtg-design-label";
      label.textContent = tr(genreTranslations.related, lang);
      const strip = document.createElement("div");
      strip.className = "wtg-design-related-strip";
      related.append(label, strip);
      for (const item of found.related) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.textContent = item.name;
        chip.addEventListener("click", () => void clickGenreTag(item.name));
        strip.append(chip);
      }
      footer.prepend(related);
    }
  };
  const updateIntro = description.then((found) => {
    if (!cardStart.aborted) updateDetails(found);
  });
  const loadArtists = async () => {
    const rows = await withinDiscoveryBudget(async (signal) => {
      const info = await description;
      if (signal.aborted || !current()) return;
      return findArtists(
        api,
        genre,
        info?.artists ?? [],
        discoveryLocale(),
        signal,
      );
    }, 8000);
    if (!current()) return;
    artists.group.removeAttribute("aria-busy");
    if (rows?.length) {
      artistCount = rows.length;
      updateSummary();
      artists.heading.textContent = `${tr(genreTranslations.topArtists, lang)} ${rows.length}`;
      const radio = artistRadio(rows[0], lang, current, "wtg-info-radio");
      if (radio) {
        const icon = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "svg",
        );
        icon.setAttribute("viewBox", "0 0 16 16");
        icon.setAttribute("width", "14");
        icon.setAttribute("height", "14");
        icon.setAttribute("aria-hidden", "true");
        const waves = document.createElementNS(icon.namespaceURI, "path");
        waves.setAttribute(
          "d",
          "M5.2 10.8a4 4 0 0 1 0-5.6m5.6 0a4 4 0 0 1 0 5.6M3.1 12.9a7 7 0 0 1 0-9.8m9.8 0a7 7 0 0 1 0 9.8M8 8h.01",
        );
        waves.setAttribute("fill", "none");
        waves.setAttribute("stroke", "currentColor");
        waves.setAttribute("stroke-width", "1.5");
        waves.setAttribute("stroke-linecap", "round");
        icon.append(waves);
        radio[0].prepend(icon);
        radio[0].title = radio[0].ariaLabel ?? "";
        artistHead.append(radio[0]);
        artists.group.append(radio[1]);
      }
      artistBody.replaceChildren(
        renderArtists(rows, lang, current, sidebar, tasting),
      );
      return;
    }
    const row = document.createElement("div");
    row.className = "wtg-info-artists-state";
    const status = document.createElement("span");
    status.setAttribute("role", "status");
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "wtg-info-artists-retry";
    retry.textContent =
      lang === "tr" ? tr("Retry artist search", lang) : "Try again";
    retry.addEventListener(
      "click",
      () => {
        if (!current()) return;
        showArtistLoading();
        void loadArtists();
      },
      { once: true },
    );
    row.append(status, retry);
    artistBody.replaceChildren(row);
    status.textContent = tr(
      rows ? "No artists found for this genre" : "Could not load artists",
      lang,
    );
  };
  let artistCount: number | undefined;
  let trackCount: number | undefined;
  const updateSummary = () => {
    const format = new Intl.NumberFormat(lang);
    summary.textContent = [
      trackCount === undefined
        ? ""
        : `${format.format(trackCount)} ${tr("tracks", lang)}`,
      artistCount === undefined
        ? ""
        : `${format.format(artistCount)} ${tr("artists", lang)}`,
    ]
      .filter(Boolean)
      .join(" · ");
  };
  const updateArtists = loadArtists();
  if (tasting)
    void genreTastingTracks(api, genre).then((result) => {
      if (!current() || !result?.tracks.length) return;
      trackCount = result.total;
      updateSummary();
      const { group } = discoverySection(tr("Top tracks · 30 sec taste", lang));
      group.className += " wtg-design-tastes";
      result.tracks.forEach((track, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "wtg-artist-track";
        button.setAttribute("aria-pressed", "false");
        const rank = document.createElement("span");
        rank.className = "wtg-artist-rank";
        rank.textContent = String(index + 1);
        rank.setAttribute("aria-hidden", "true");
        const identity = document.createElement("span");
        identity.className = "wtg-design-identity";
        identity.append(relatedName(track.name));
        if (track.album) {
          const album = document.createElement("small");
          album.className = "wtg-design-meta";
          album.textContent = track.album;
          identity.append(album);
        }
        const time = document.createElement("span");
        time.className = "wtg-artist-duration";
        time.textContent = "0:30";
        button.append(
          rank,
          rowImage(track.image, "♫", "wtg-info-cover"),
          identity,
          time,
        );
        let ticker: ReturnType<typeof setInterval> | undefined;
        const paint = (state: "idle" | "playing") => {
          clearInterval(ticker);
          button.setAttribute("aria-pressed", String(state === "playing"));
          time.textContent = state === "playing" ? "0:00 / 0:30" : "0:30";
          if (state === "playing") {
            const start = performance.now();
            ticker = setInterval(() => {
              const seconds = Math.min(
                30,
                Math.floor((performance.now() - start) / 1000),
              );
              time.textContent = `0:${String(seconds).padStart(2, "0")} / 0:30`;
            }, 250);
          }
        };
        button.addEventListener(
          "click",
          () => void tasting.toggle(track.uri, paint),
        );
        group.append(button);
      });
      artists.group.after(group);
    });
  const curated = targets.length
    ? curatorPlaylist(api, genre)
    : Promise.resolve(undefined);
  const updateOfficial = (
    targets.length
      ? officialPlaylist(genre, safeStorage())
      : Promise.resolve(undefined)
  ).then((id) => {
    if (!current() || !targets.length) return;
    links.prepend(
      discoveryLink(
        id
          ? { key: "official", href: `/playlist/${id}` }
          : {
              key: "playlistSearch",
              href: `/search/${encodeDiscoveryTerm(genre.trim())}/playlists`,
            },
        lang,
      ),
    );
  });
  const updatePlaylists = withinDiscoveryBudget((signal) =>
    findPlaylists(
      (term) => searchGenre(api, "playlists", term, signal),
      genre,
      description.then((info) => info?.related ?? []),
      signal,
    ),
  ).then(async (result) => {
    const curatedRow = await curated;
    if (!current()) return;
    playlists.group.removeAttribute("aria-busy");
    const rows = result?.rows.filter((row) => row.id !== curatedRow?.id) ?? [];
    if (!rows.length && !curatedRow) return playlists.group.remove();
    if (result?.near)
      playlists.heading.textContent = tr(
        "No results for {genre} — {near} playlists",
        lang,
      )
        .replace("{genre}", () => title)
        .replace("{near}", () => result.near!);
    const grid = renderPlaylists(rows, lang, current, false, tasting);
    if (curatedRow) {
      const featured = renderPlaylists([curatedRow], lang, current, true);
      grid.prepend(...Array.from(featured.children));
    }
    playlists.group.append(grid);
  });
  let genreLink: HTMLElement | undefined;
  let genreLinkPath: string | undefined;
  const updateMapping = (uri?: string | null) => {
    if (!current() || !targets.length) return;
    const path = pathForGenreUri(uri);
    if (path === genreLinkPath) return;
    genreLinkPath = path;
    genreLink?.remove();
    genreLink = undefined;
    if (!path) return;
    const target = discoveryTargets(genre, lang, path).find(
      (item) => item.key === "genre",
    );
    if (target) {
      genreLink = discoveryLink(target, lang);
      links.prepend(genreLink);
    }
  };
  if (savedUri) updateMapping(savedUri);
  const updateGenre = genreUri.then((uri) => {
    if (!cardStart.aborted) updateMapping(uri);
  });
  function onCardOffline() {
    cardLookup.abort();
  }
  function onCardOnline() {
    if (!current()) return;
    cardLookup.abort();
    cardLookup = new AbortController();
    const signal = cardSignal();
    void getDescription(signal).then((info) => {
      if (!signal.aborted) updateDetails(info);
    });
    void resolveMapping(signal).then((uri) => {
      if (!signal.aborted && current()) {
        updateMapping(uri);
        if (genreId === fallbackId && pathForGenreUri(uri)) syncPanel(uri);
      }
    });
  }
  window.addEventListener?.("offline", onCardOffline);
  window.addEventListener?.("online", onCardOnline);
  await Promise.all([
    updateIntro,
    restorePanel,
    updateArtists,
    updatePlaylists,
    updateGenre,
    updateOfficial,
  ]);
}

type PopupInfo = Pick<
  GenreInfo,
  "query" | "lang" | "description" | "fallbackNote" | "attribution"
> &
  Partial<Pick<GenreInfo, "descUrl" | "descSource" | "descLang">>;

function discoverySection(label: string) {
  const group = document.createElement("section");
  const heading = document.createElement("h3");
  heading.textContent = label;
  group.appendChild(heading);
  return { group, heading };
}

function artistSkeleton() {
  const grid = document.createElement("div");
  grid.className = "wtg-info-artists";
  grid.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 3; i++) {
    const cell = document.createElement("div");
    cell.className = "wtg-info-artist-skeleton";
    const circle = document.createElement("span");
    circle.className = "wtg-info-avatar";
    const bar = document.createElement("span");
    bar.className = "wtg-info-artist-skeleton-bar";
    cell.append(circle, bar);
    grid.appendChild(cell);
  }
  return grid;
}

function infoLink(name: string, href: string, path?: string) {
  const a = document.createElement("a");
  a.textContent = name;
  a.href = href;
  if (path) {
    a.addEventListener("click", (event) => {
      if (
        event?.defaultPrevented ||
        event?.metaKey ||
        event?.ctrlKey ||
        event?.altKey ||
        event?.shiftKey
      )
        return;
      const history = Spicetify.Platform?.History;
      if (typeof history?.push === "function") {
        try {
          history.push(path);
          event?.preventDefault();
        } catch {
          /* Keep the native link as a fallback. */
        }
      }
      Spicetify.PopupModal.hide();
    });
  } else {
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  return a;
}

const discoveryActions: Record<string, [string, string]> = {
  official: ["Genre’s official playlist", "♫"],
  playlistSearch: ["Search genre playlists", "♫"],
  genre: ["Genre page", "▦"],
  wiki: ["Wikipedia", "W"],
  discogs: ["Discogs", "◉"],
  search: ["Search on Spotify", "⌕"],
};

function discoveryLink(target: { key: string; href: string }, lang: Lang) {
  const [label, glyph] = discoveryActions[target.key];
  const path = target.href.startsWith("/") ? target.href : undefined;
  const a = infoLink(
    tr(label, lang),
    path ? `https://open.spotify.com${path}` : target.href,
    path,
  );
  const icon = document.createElement("span");
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = glyph;
  a.prepend(icon);
  return a;
}

function renderIntro(
  container: HTMLElement,
  info: PopupInfo,
  oneLiner?: string,
) {
  container.replaceChildren();
  const label = (key: keyof typeof genreTranslations) =>
    tr(genreTranslations[key], info.lang);
  if (oneLiner?.trim()) {
    const line = document.createElement("p");
    line.className = "wtg-info-oneliner";
    line.textContent = oneLiner.trim();
    line.lang = info.lang === "tr" ? "tr" : "en";
    container.appendChild(line);
  }
  if (!info.description && !info.attribution.length && !info.fallbackNote)
    return;
  const desc = document.createElement("p");
  desc.className = "wtg-info-description";
  const bilingual =
    info.lang === "tr" && info.descLang === "tr" && info.fallbackNote;
  const split = bilingual ? (info.description?.indexOf("\n") ?? -1) : -1;
  if (split >= 0 && info.description) {
    const lead = document.createElement("p");
    lead.className = "wtg-info-lead";
    lead.lang = "tr";
    lead.textContent = info.description.slice(0, split);
    container.appendChild(lead);
  }
  desc.lang = split >= 0 ? "en" : (info.descLang ?? info.lang);
  if (info.description) {
    desc.textContent = info.description.slice(split + 1);
    desc.tabIndex = 0;
    desc.title = desc.textContent;
    container.appendChild(desc);
  }
  if (info.attribution.length || info.fallbackNote) {
    const attribution = document.createElement("small");
    attribution.className = "wtg-info-attribution";
    attribution.append(`${label("source")}: `);
    const credits = [
      ...info.attribution.map((name) => [
        info.lang === "tr" && name.startsWith("Wikipedia")
          ? name.replace("Wikipedia", "Vikipedi")
          : name,
        name.startsWith("Wikipedia")
          ? safeHttps(info.descUrl)
          : name.startsWith("Wikidata")
            ? info.descSource === "wikidata"
              ? safeHttps(info.descUrl)
              : "https://www.wikidata.org/"
            : name.startsWith("Musicalyst")
              ? info.descSource === "musicalyst"
                ? safeHttps(info.descUrl)
                : "https://lucasoe.github.io/spicetify-genres/"
              : "https://musicbrainz.org/",
      ]),
    ];
    credits.forEach(([name, href], index) => {
      if (!name) return;
      if (index) attribution.append(" · ");
      if (href) attribution.appendChild(infoLink(name, href));
      else attribution.append(name);
    });
    if (info.fallbackNote) attribution.append(` · ${label("englishSource")}`);
    container.appendChild(attribution);
  }
}

function rowImage(
  image: string | undefined,
  fallback: string,
  className: string,
) {
  const circle = document.createElement("div");
  circle.className = className;
  circle.setAttribute("aria-hidden", "true");
  circle.textContent = fallback;
  if (image) {
    const img = document.createElement("img");
    img.alt = "";
    img.draggable = false;
    img.addEventListener("error", () => img.remove(), { once: true });
    img.src = image;
    circle.appendChild(img);
  }
  return circle;
}

function relatedIcon(kind: "panel" | "profile") {
  const icon = document.createElement("span");
  icon.className = `wtg-info-related-icon wtg-info-related-icon-${kind}`;
  icon.setAttribute("aria-hidden", "true");
  return icon;
}

function relatedName(name: string) {
  const label = document.createElement("span");
  label.className = "wtg-info-related-name";
  label.textContent = name;
  return label;
}

function relatedAvatar(
  name: string,
  lang: Lang,
  getPhoto: (
    signal: AbortSignal,
  ) => string | undefined | Promise<string | undefined>,
  current: () => boolean,
) {
  const circle = document.createElement("span");
  circle.className = "wtg-info-related-avatar";
  circle.setAttribute("aria-hidden", "true");
  const letters = document.createElement("span");
  letters.textContent =
    (name.normalize("NFC").match(/\p{L}\p{M}*/gu) ?? Array.from(name))
      .slice(0, 2)
      .join("")
      .toLocaleUpperCase(lang) || "?";
  let hash = 0;
  for (const char of name.normalize("NFC").toLowerCase())
    hash = (Math.imul(hash, 31) + char.codePointAt(0)!) >>> 0;
  circle.dataset.color = String(hash % 6);
  circle.appendChild(letters);
  // Keep initials painted until the CDN image loads, within the same budget
  // as the lookup. Late or failed responses cannot replace the fallback.
  void withinDiscoveryBudget(async (signal) => {
    const url = await getPhoto(signal);
    if (!url || signal.aborted || !current()) return;
    await new Promise<void>((resolve) => {
      const img = document.createElement("img");
      img.alt = "";
      img.hidden = true;
      img.draggable = false;
      const discard = () => {
        img.remove();
        finish();
      };
      const finish = () => {
        signal.removeEventListener("abort", discard);
        resolve();
      };
      signal.addEventListener("abort", discard, { once: true });
      img.addEventListener("error", discard, { once: true });
      img.addEventListener(
        "load",
        () => {
          if (signal.aborted || !current()) return discard();
          img.hidden = false;
          finish();
        },
        { once: true },
      );
      circle.appendChild(img);
      img.src = url;
    });
  });
  return circle;
}

function renderRelatedArtists(
  panel: HTMLElement,
  rows: PanelArtist[],
  lang: Lang,
  current: () => boolean,
) {
  const body = document.createElement("div");
  body.className = "wtg-info-related-body";
  const heading = document.createElement("h5");
  heading.textContent = tr("Similar artists", lang);
  const related = document.createElement("div");
  related.className = "wtg-info-artist-related-list";
  function createRow(row: PanelArtist) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "wtg-info-related-artist";
    button.title = tr("Open {artist} panel", lang).replace(
      "{artist}",
      () => row.name,
    );
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-controls", panel.id);
    button.dataset.artistUri = `spotify:artist:${row.spotifyId}`;
    button.dataset.artistId = row.spotifyId;
    button.append(
      relatedAvatar(row.name, lang, () => row.image, current),
      relatedName(row.name),
      relatedIcon("panel"),
    );
    return button;
  }
  const initialLimit = 6;
  related.append(...rows.slice(0, initialLimit).map(createRow));
  body.append(heading, related);
  if (rows.length > initialLimit) {
    const more = document.createElement("button");
    const collapsedLabel = tr("+{count} more", lang).replace(
      "{count}",
      String(rows.length - initialLimit),
    );
    related.id = `${panel.id}-list`;
    more.type = "button";
    more.className = "wtg-info-related-more";
    more.textContent = collapsedLabel;
    more.setAttribute("aria-controls", related.id);
    more.setAttribute("aria-expanded", "false");
    let expanded = false;
    let extra: HTMLButtonElement[] | undefined;
    more.addEventListener("click", () => {
      expanded = !expanded;
      more.setAttribute("aria-expanded", String(expanded));
      more.textContent = expanded ? tr("Show less", lang) : collapsedLabel;
      if (expanded) {
        extra ??= rows.slice(initialLimit).map(createRow);
        related.append(...extra);
        const first = extra[0];
        first.focus({ preventScroll: true });
        first.scrollIntoView({ block: "nearest" });
      } else {
        extra?.forEach((link) => link.remove());
        more.focus({ preventScroll: true });
        more.scrollIntoView({ block: "nearest" });
      }
    });
    body.append(more);
  }
  return body;
}

function artistRadio(
  artist: PanelArtist,
  lang: Lang,
  current: () => boolean,
  className: string,
) {
  const builder = Spicetify.Platform?.RequestBuilder;
  const history = Spicetify.Platform?.History;
  if (!builder?.build || !history?.push) return;
  const radio = document.createElement("button");
  radio.type = "button";
  radio.className = className;
  radio.textContent = tr("Radio", lang);
  radio.setAttribute("aria-label", `${tr("Radio", lang)} · ${artist.name}`);
  const status = document.createElement("p");
  status.className = "wtg-info-radio-status";
  status.setAttribute("role", "status");
  radio.addEventListener("click", async () => {
    if (radio.disabled) return;
    radio.disabled = true;
    status.textContent = tr("Opening artist radio…", lang);
    const playlist = await radioPlaylist(builder, artist.spotifyId);
    if (!current()) return;
    radio.disabled = false;
    if (playlist) {
      try {
        history.push!(`/playlist/${playlist}`);
        status.textContent = "";
        Spicetify.PopupModal.hide();
        return;
      } catch {
        /* A host navigation failure is recoverable. */
      }
    }
    status.textContent = tr("Could not open artist radio", lang);
  });
  return [radio, status] as const;
}

type PanelDismissReason =
  "escape" | "close" | "backdrop" | "popup-detached" | "replaced";
type PanelDebug = {
  click: number;
  select: number;
  dismiss: Partial<Record<PanelDismissReason, number>>;
  refetch: number;
  render: number;
  family: {
    calls: number;
    last:
      | "idle"
      | "loading"
      | "opened"
      | "empty"
      | "disabled"
      | "busy"
      | "stale"
      | "error";
  };
};

function artistPanelDebug() {
  try {
    if (safeStorage()?.getItem("wtg:debug") !== "1") return;
    const host = window as Window & { __wtgPanelDebug?: PanelDebug };
    return (host.__wtgPanelDebug ??= {
      click: 0,
      select: 0,
      dismiss: {},
      refetch: 0,
      render: 0,
      family: { calls: 0, last: "idle" },
    });
  } catch {
    // Storage can be unavailable in the host.
  }
}

function attachArtistPanel(
  card: HTMLElement,
  lang: Lang,
  stateKey: () => string,
  current: () => boolean,
  tasting?: ReturnType<typeof createTasting>,
  closeCard?: (reason: "close" | "escape") => void,
) {
  const backdrop = document.createElement("div");
  backdrop.className = "wtg-artist-backdrop";
  backdrop.hidden = true;
  backdrop.setAttribute("aria-hidden", "true");
  const panel = document.createElement("div");
  panel.className = "wtg-info-artist-panel";
  panel.hidden = true;
  panel.id = `wtg-related-${genreRequestId}`;
  const player = Spicetify.Player;
  const debug = artistPanelDebug();
  let open = false;
  let custom = false;
  let returnToCustom: (() => void) | undefined;
  const customBack = document.createElement("button");
  customBack.type = "button";
  customBack.className = "wtg-artist-back wtg-family-return";
  customBack.textContent = "←";
  customBack.setAttribute("aria-label", tr("Back to track family", lang));
  customBack.hidden = true;
  customBack.addEventListener("click", (event) => {
    event.stopPropagation();
    returnToCustom?.();
  });
  let changedVisibility = false;
  const isOpen = () => open;
  const state = () => panelState.get(stateKey());
  const similarArtists = new Map<string, PanelArtist>();
  let opener: HTMLElement | undefined;
  const gridButtons = new Map<string, HTMLButtonElement>();
  let readyToScroll = false;
  // Render data, not navigation state: retained across a host redraw so a
  // redraw need not repeat a request or restart playback.
  let repaint: (() => void) | undefined;
  let request: AbortController | undefined;
  let owned:
    | {
        artist: string;
        track: string;
        playbackId?: string | null;
        sessionId?: string;
      }
    | undefined;
  let pendingPlayback = false;
  let detach: (() => void) | undefined;
  const header = document.createElement("header");
  header.className = "wtg-artist-header";
  const heading = document.createElement("h4");
  heading.className = "wtg-artist-heading";
  heading.tabIndex = -1;
  const back = document.createElement("button");
  back.type = "button";
  back.className = "wtg-artist-back";
  back.textContent = "←";
  back.title = tr("Previous artist", lang);
  back.setAttribute("aria-label", back.title);
  back.setAttribute("aria-keyshortcuts", "Alt+ArrowLeft Backspace");
  back.hidden = true;
  const content = document.createElement("div");
  content.className = "wtg-artist-content";
  const scroll = document.createElement("div");
  scroll.className = "wtg-artist-scroll";
  scroll.append(content);
  const syncHeader = () => {
    header.className =
      (custom ? scroll.scrollTop : (state()?.scrollTop ?? 0)) > 0
        ? "wtg-artist-header wtg-artist-header-scrolled"
        : "wtg-artist-header";
  };
  scroll.addEventListener(
    "scroll",
    () => {
      const entry = state();
      if (!open || !current()) return;
      if (custom) return syncHeader();
      if (!readyToScroll || !entry) return;
      const top = scroll.scrollTop;
      if (top !== entry.scrollTop) {
        entry.scrollTop = top;
        entry.at = Date.now();
      }
      syncHeader();
    },
    { passive: true },
  );
  const actions = document.createElement("div");
  actions.className = "wtg-artist-actions";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "wtg-artist-close";
  close.textContent = "×";
  close.setAttribute("aria-label", tr("Close artist panel", lang));
  panel.setAttribute("role", "complementary");
  // DOM order gives Tab heading → back; CSS places back on the left.
  header.append(heading, back, customBack);
  panel.append(header, scroll, actions, close);

  mountGrain(panel);
  card.append(backdrop, panel);

  function publish() {
    const host = window as Window & {
      __wtgPanel?: {
        open: boolean;
        genreId: string;
        artistId: string | null;
        history: string[];
      };
    };
    if (safeStorage()?.getItem("wtg:debug") !== "1") {
      delete host.__wtgPanel;
      return;
    }
    const entry = state();
    host.__wtgPanel = {
      open,
      genreId: stateKey(),
      artistId: entry?.artistId ?? null,
      history: entry?.historyIds.slice() ?? [],
    };
  }

  function projectNavigation() {
    const entry = state();
    back.hidden = custom || !entry?.historyIds.length;
    customBack.hidden = custom || !returnToCustom || !back.hidden;
    for (const [id, button] of gridButtons) {
      if (open && id === entry?.artistId)
        button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    }
    panel.hidden = !open;
    backdrop.hidden = !open;
    publish();
  }

  function dismiss(reason: PanelDismissReason, returnFocus = false) {
    if (!open) return;
    open = false;
    changedVisibility = true;
    if (debug) debug.dismiss[reason] = (debug.dismiss[reason] ?? 0) + 1;
    similarArtists.clear();
    request?.abort();
    request = undefined;
    detach?.();
    detach = undefined;
    repaint = undefined;
    readyToScroll = false;
    projectNavigation();
    document.removeEventListener?.("keydown", onPanelKey, true);
    content.removeAttribute("aria-busy");
    content.replaceChildren();
    actions.replaceChildren();
    if (opener?.getAttribute?.("aria-haspopup") !== "menu")
      opener?.setAttribute("aria-expanded", "false");
    if (returnFocus && opener?.isConnected !== false)
      opener?.focus({ preventScroll: true });
    opener = undefined;
  }
  function goBack() {
    const entry = state();
    const previous = entry?.historyIds.at(-1);
    const artist = entry && previous && panelArtists.get(entry)?.get(previous);
    if (artist && open && current()) void select(artist, false);
  }
  back.addEventListener("click", (event) => {
    event.stopPropagation();
    goBack();
  });
  close.addEventListener("click", () =>
    closeCard ? closeCard("close") : dismiss("close", true),
  );
  backdrop.addEventListener("click", () => dismiss("backdrop", true));
  panel.addEventListener("click", (event) => {
    // Use the original path: the host may redraw the content earlier in this click.
    const path = event.composedPath();
    const row = path.find(
      (node): node is HTMLButtonElement =>
        (node as Element).matches?.(
          "button.wtg-info-related-artist[data-artist-id]",
        ) === true,
    );
    if (!row || !path.includes(content)) return;
    event.preventDefault();
    // Loading removes the target synchronously; the host overlay would see it as outside.
    event.stopPropagation();
    if (debug) debug.click++;
    const id = row.dataset.artistId;
    const artist = similarArtists.get(id ?? "");
    if (artist) return select(artist);
  });
  function onPanelKey(event: KeyboardEvent) {
    if (!isOpen() || !current()) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (closeCard) closeCard("escape");
      else dismiss("escape", true);
    } else if (
      state()?.historyIds.length &&
      !event.defaultPrevented &&
      !event.isComposing &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      (event.altKey ? event.key === "ArrowLeft" : event.key === "Backspace") &&
      !(
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable ||
          event.target.matches("input, textarea, select"))
      )
    ) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) goBack();
    } else if (event.key === "Tab") {
      const controls = Array.from(
        panel.querySelectorAll<HTMLElement>(
          "button:not(:disabled):not([hidden]), a[href]",
        ),
      );
      const first = controls[0];
      const last = controls.at(-1);
      const active = document.activeElement;
      const outside = !panel.contains(active);
      if (
        outside ||
        (event.shiftKey
          ? active === first || active === heading
          : active === last)
      ) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
  }

  function headerFor(artist: PanelArtist, active: () => boolean) {
    const name = document.createElement("span");
    name.className = "wtg-artist-name";
    name.textContent = artist.name;
    name.title = artist.name;
    panel.setAttribute(
      "aria-label",
      tr("{artist} panel", lang).replace("{artist}", () => artist.name),
    );
    heading.replaceChildren(name);
    if (artist.monthlyListeners !== undefined) {
      const listeners = document.createElement("span");
      listeners.className = "wtg-artist-listeners";
      listeners.textContent = `${new Intl.NumberFormat(lang).format(artist.monthlyListeners)} ${tr("monthly listeners", lang)}`;
      heading.append(listeners);
    }
    header.querySelector(".wtg-family-cover")?.remove();
    const avatar = relatedAvatar(artist.name, lang, () => artist.image, active);
    header.querySelector(".wtg-info-related-avatar")?.remove();
    heading.before(avatar);
  }

  async function select(artist: PanelArtist, remember = true) {
    // The owning card retires/dismisses on replacement. Physical attachment
    // can temporarily be false during a host redraw, even for a valid click.
    if (!open) return;
    const wasCustom = custom;
    custom = false;
    const previous = wasCustom ? undefined : state();
    if (previous?.artistId === artist.spotifyId && request) {
      heading.focus({ preventScroll: true });
      return;
    }
    const historyIds = previous?.historyIds.slice() ?? [];
    if (previous?.artistId !== artist.spotifyId) {
      if (!remember) historyIds.pop();
      else if (previous) historyIds.push(previous.artistId);
      if (historyIds.length > 10) historyIds.shift();
    }
    const entry: PanelState = {
      artistId: artist.spotifyId,
      historyIds,
      scrollTop:
        previous?.artistId === artist.spotifyId ? previous.scrollTop : 0,
      at: Date.now(),
    };
    const metadata = previous && panelArtists.get(previous);
    const knownArtists = new Map<string, PanelArtist>();
    for (const id of historyIds) {
      const prior = metadata?.get(id);
      if (prior) knownArtists.set(id, prior);
    }
    knownArtists.set(artist.spotifyId, artist);
    panelArtists.set(entry, knownArtists);
    panelState.set(stateKey(), entry);
    if (debug) debug.select++;
    projectNavigation();
    await loadArtist(artist, true);
  }

  function restoreScroll() {
    scroll.scrollTop = state()?.scrollTop ?? 0;
    syncHeader();
  }

  async function loadArtist(artist: PanelArtist, focus: boolean) {
    request?.abort();
    detach?.();
    detach = undefined;
    readyToScroll = false;
    const controller = new AbortController();
    request = controller;
    const active = () => isOpen() && !controller.signal.aborted;
    similarArtists.clear();
    const loading = () => {
      headerFor(artist, active);
      content.setAttribute("aria-busy", "true");
      content.replaceChildren(artistSkeleton());
      if (debug) debug.render++;
      scroll.scrollTop = 0;
      syncHeader();
    };
    repaint = loading;
    loading();
    actions.replaceChildren();
    const radio = artistRadio(artist, lang, active, "wtg-artist-radio");
    if (radio) actions.append(...radio);
    const profile = infoLink(
      "",
      `spotify:artist:${artist.spotifyId}`,
      `/artist/${artist.spotifyId}`,
    );
    profile.className = "wtg-info-related-profile";
    profile.append(relatedIcon("profile"), tr("Open profile", lang));
    actions.append(profile);
    if (focus) heading.focus({ preventScroll: true });
    const result = await readArtistPanel(
      Spicetify.GraphQL,
      artist,
      discoveryLocale(),
      controller.signal,
    );
    if (!active()) return;
    repaint = () => {
      if (!active()) return;
      if (result) headerFor(result.artist, active);
      else headerFor(artist, active);
      detach?.();
      detach = undefined;
      paintContent();
      readyToScroll = !!result;
      if (readyToScroll) restoreScroll();
    };
    repaint();
    function paintContent() {
      content.removeAttribute("aria-busy");
      content.replaceChildren();
      if (debug) debug.render++;
      if (!result) {
        const failure = document.createElement("div");
        failure.className = "wtg-artist-failure";
        const status = document.createElement("span");
        status.setAttribute("role", "status");
        status.textContent = `${tr("Could not load artist information", lang)} · `;
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "wtg-info-artists-retry";
        retry.textContent =
          lang === "tr" ? tr("Retry artist search", lang) : "Try again";
        retry.addEventListener(
          "click",
          (event) => {
            event.stopPropagation();
            if (!active()) return;
            if (debug) debug.refetch++;
            void loadArtist(artist, true);
          },
          { once: true },
        );
        failure.append(status, retry);
        content.append(failure);
        return;
      }
      const artistUri = `spotify:artist:${artist.spotifyId}`;
      if (result.biography) {
        const bio = document.createElement("p");
        bio.className = "wtg-artist-bio";
        bio.textContent = result.biography;
        content.append(bio);
      }
      if (result.tracks.length) {
        const tracks = document.createElement("div");
        tracks.className = "wtg-artist-tracks";
        const title = document.createElement("h5");
        title.className = "wtg-track-count";
        const count = new Intl.NumberFormat(lang).format(result.tracks.length);
        title.textContent = `${tr("Top tracks", lang)} · ${count}`;
        const status = document.createElement("p");
        status.setAttribute("role", "status");
        tracks.append(title);
        function playing(uri: string) {
          const data = player?.data;
          return (
            data?.item?.uri === uri &&
            data.context?.uri === artistUri &&
            data.isPaused === false
          );
        }
        const renderers = result.tracks.map((track, index) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "wtg-artist-track";
          button.title = track.name;
          const rank = document.createElement("span");
          rank.className = "wtg-artist-rank";
          rank.textContent = String(index + 1);
          rank.setAttribute("aria-hidden", "true");
          const label = document.createElement("span");
          label.className = "wtg-design-identity";
          label.append(relatedName(track.name));
          if (track.albumName) {
            const album = document.createElement("small");
            album.className = "wtg-design-meta";
            album.textContent = track.albumName;
            label.append(album);
          }
          const duration = document.createElement("span");
          duration.className = "wtg-artist-duration";
          if (track.duration !== undefined) {
            const seconds = Math.floor(track.duration / 1000);
            duration.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
          }
          const paint = () => {
            const active = playing(track.uri);
            button.setAttribute("aria-pressed", String(active));
            button.setAttribute(
              "aria-label",
              `${tr(active ? "Pause track" : "Play track", lang)} · ${track.name}`,
            );
          };
          button.append(
            rank,
            rowImage(track.image, "♫", "wtg-info-cover"),
            label,
            duration,
          );
          button.addEventListener("click", async () => {
            if (!active() || pendingPlayback) return;
            const data = player?.data;
            status.textContent = "";
            pendingPlayback = true;
            try {
              const own = owned;
              if (
                playing(track.uri) &&
                own?.artist === artistUri &&
                own.track === track.uri &&
                own.playbackId === data?.playbackId &&
                own.sessionId === data?.sessionId
              ) {
                await player.pause();
              } else {
                tasting?.relinquish();
                owned = undefined;
                await player.playUri(
                  artistUri,
                  {},
                  { seekTo: 0, skipTo: { uri: track.uri } },
                );
                // Spotify updates Player.data asynchronously after the command.
                const started = await withinDiscoveryBudget(async (signal) => {
                  while (!signal.aborted) {
                    const observed = player.data;
                    if (observed !== data && playing(track.uri))
                      return observed;
                    await new Promise<void>((resolve) =>
                      setTimeout(resolve, 50),
                    );
                  }
                });
                if (
                  started?.item?.uri === track.uri &&
                  started.context?.uri === artistUri
                ) {
                  owned = {
                    artist: artistUri,
                    track: track.uri,
                    playbackId: started.playbackId,
                    sessionId: started.sessionId,
                  };
                }
              }
            } catch {
              status.textContent = tr("Could not play track", lang);
            } finally {
              pendingPlayback = false;
              paintAll();
            }
          });
          tracks.append(button);
          paint();
          return paint;
        });
        const paintAll = () => renderers.forEach((paint) => paint());
        for (const event of ["songchange", "onplaypause"])
          player?.addEventListener?.(event, paintAll);
        detach = () => {
          for (const event of ["songchange", "onplaypause"])
            player?.removeEventListener?.(event, paintAll);
        };
        tracks.append(status);
        content.append(tracks);
      }
      const genres = artistGenreObservations(artist.spotifyId, {
        storage: safeStorage(),
      });
      if (genres.length) {
        const block = document.createElement("aside");
        block.className = "wtg-design-artist-genres";
        const label = document.createElement("h5");
        label.textContent = tr("Genres", lang);
        block.append(label);
        for (const [name, count] of genres) {
          const row = document.createElement("div");
          const total = document.createElement("span");
          total.textContent = `${new Intl.NumberFormat(lang).format(count)} ${tr(count === 1 ? "track" : "tracks", lang)}`;
          total.title = tr("Observed tracks in memory", lang);
          row.append(camelize(name), total);
          block.append(row);
        }
        content.append(block);
      }
      if (result.related.length) {
        for (const row of result.related)
          similarArtists.set(row.spotifyId, row);
        content.append(
          renderRelatedArtists(panel, result.related, lang, active),
        );
      }
    }
  }
  function setOpener(from: HTMLElement | undefined) {
    if (opener?.getAttribute?.("aria-haspopup") !== "menu")
      opener?.setAttribute("aria-expanded", "false");
    opener = from;
    if (opener?.getAttribute?.("aria-haspopup") !== "menu")
      opener?.setAttribute("aria-expanded", "true");
  }
  function show() {
    open = true;
    projectNavigation();
    document.addEventListener?.("keydown", onPanelKey, true);
  }
  function openFromGrid(artist: PanelArtist, from: HTMLElement) {
    if (!current()) return;
    changedVisibility = true;
    setOpener(from);
    if (!open) show();
    return select(artist);
  }
  function registerGridButton(id: string, button: HTMLButtonElement) {
    gridButtons.set(id, button);
    const entry = state();
    if (open && entry?.artistId === id) {
      button.setAttribute("aria-current", "true");
      if (!changedVisibility) setOpener(button);
    } else if (open && !opener && entry?.historyIds.includes(id)) {
      setOpener(button);
    }
  }
  function restore() {
    expirePanelState(Date.now());
    if (!changedVisibility) {
      const entry = state();
      const artist = entry && panelArtists.get(entry)?.get(entry.artistId);
      if (artist) {
        setOpener(
          gridButtons.get(artist.spotifyId) ??
            entry.historyIds.map((id) => gridButtons.get(id)).find(Boolean),
        );
        show();
        void loadArtist(artist, true);
      }
    }
    publish();
  }
  publish();
  return {
    backdrop,
    panel,
    openFromGrid,
    showCustom(
      from: HTMLElement,
      label: string,
      cover: HTMLElement,
      title: HTMLElement[],
      body: HTMLElement,
      footer: HTMLElement[],
      returnToFamily: () => void,
      subscribe: () => () => void,
    ) {
      request?.abort();
      request = undefined;
      detach?.();
      detach = undefined;
      repaint = undefined;
      readyToScroll = false;
      custom = true;
      returnToCustom = returnToFamily;
      setOpener(from);
      if (!open) show();
      else projectNavigation();
      panel.setAttribute("aria-label", label);
      header
        .querySelector(".wtg-info-related-avatar, .wtg-family-cover")
        ?.remove();
      heading.before(cover);
      heading.replaceChildren(...title);
      content.removeAttribute("aria-busy");
      content.replaceChildren(body);
      actions.replaceChildren(...footer);
      scroll.scrollTop = 0;
      syncHeader();
      detach = subscribe();
      heading.focus({ preventScroll: true });
    },
    registerGridButton,
    restore,
    dismiss,
    needsAnchor: () =>
      panel.parentElement !== card || backdrop.parentElement !== card,
    reanchor() {
      projectNavigation();
      if (open) repaint?.();
    },
  };
}

function discoveryLocale() {
  try {
    const locale = Spicetify.Locale?.getUrlLocale?.();
    if (locale) return `intl-${locale}`;
  } catch {}
  return "";
}

function renderArtists(
  artists: Awaited<ReturnType<typeof findArtists>>,
  lang: Lang,
  current: () => boolean,
  {
    openFromGrid,
    registerGridButton,
    panel,
  }: ReturnType<typeof attachArtistPanel>,
  tasting?: ReturnType<typeof createTasting>,
) {
  const row = document.createElement("div");
  row.className = "wtg-info-artists";
  for (const artist of artists.slice(0, 8)) {
    const a = document.createElement("button");
    a.type = "button";
    a.className = "wtg-info-artist";
    a.title = artist.name;
    a.dataset.artistUri = `spotify:artist:${artist.spotifyId}`;
    a.setAttribute("aria-label", artist.name);
    a.setAttribute("aria-controls", panel.id);
    a.setAttribute("aria-expanded", "false");
    registerGridButton(artist.spotifyId, a);
    const circle = rowImage(
      artist.image,
      Array.from(artist.name)[0]?.toLocaleUpperCase(lang) ?? "?",
      "wtg-info-avatar",
    );
    const photo = document.createElement("span");
    photo.className = "wtg-artist-photo";
    photo.append(circle);
    const name = document.createElement("span");
    name.textContent = artist.name;
    name.className = "wtg-design-name";
    const identity = document.createElement("span");
    identity.className = "wtg-design-identity";
    identity.append(name);
    if (artist.monthlyListeners !== undefined) {
      const listeners = document.createElement("small");
      listeners.className = "wtg-design-meta";
      listeners.textContent = `${new Intl.NumberFormat(lang, { notation: "compact", maximumFractionDigits: 1 }).format(artist.monthlyListeners)} ${tr("monthly listeners", lang)}`;
      listeners.title = listeners.textContent;
      identity.append(listeners);
    }
    circle.dataset.tint = String(
      (artist.name.toLocaleUpperCase(lang).codePointAt(0) ?? 0) % 6,
    );
    a.append(photo, identity);
    a.addEventListener("click", () => {
      if (current()) return openFromGrid(artist, a);
    });
    const tile = document.createElement("div");
    tile.className = "wtg-info-artist-tile";
    tile.append(a);
    if (tasting) {
      const overlay = document.createElement("div");
      overlay.className = "wtg-tasting-overlay wtg-tasting-overlay-artist";
      void mountTastingButton(
        overlay,
        artistTastingUri(Spicetify.GraphQL, artist, discoveryLocale()),
        artist.name,
        lang,
        tasting,
        current,
        tile,
      );
    }
    row.appendChild(tile);
  }
  return row;
}

function renderPlaylists(
  rows: PlaylistRow[],
  lang: Lang,
  current: () => boolean,
  curated = false,
  tasting?: ReturnType<typeof createTasting>,
) {
  const list = document.createElement("div");
  list.className = "wtg-info-playlists";
  const format = new Intl.NumberFormat(lang, {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  for (const row of rows) {
    const a = infoLink("", `spotify:playlist:${row.id}`, `/playlist/${row.id}`);
    a.className = "wtg-info-playlist";
    a.title = row.name;
    a.setAttribute("aria-label", row.name);
    const cover = rowImage(row.image, "♫", "wtg-info-cover");
    const body = document.createElement("div");
    const name = document.createElement("span");
    name.className = "wtg-info-playlist-name";
    name.textContent = row.name;
    body.appendChild(name);
    const meta = document.createElement("small");
    meta.className = "wtg-info-playlist-meta";
    const showMeta = (count?: number) => {
      const countLabel = !count
        ? ""
        : `${format.format(count).replace(/\s+(?=[BMK]$)/, "")} ${tr(count === 1 ? "follower" : "followers", lang)}`;
      const text = [row.owner, countLabel].filter(Boolean).join(" · ");
      if (text) {
        meta.textContent = text;
        body.appendChild(meta);
      }
    };
    if (row.trackCount !== undefined && !curated) {
      meta.textContent = `Spotify · ${new Intl.NumberFormat(lang).format(row.trackCount)} ${tr("tracks", lang)}`;
      body.append(meta);
    } else if (curated) {
      meta.textContent = tr("Spotify curator", lang);
      body.appendChild(meta);
    } else {
      showMeta();
      void withinDiscoveryBudget(async () =>
        playlistFollowers(Spicetify.Platform?.PlaylistAPI, row.id),
      ).then((count) => {
        if (current() && count !== undefined) showMeta(count);
      });
    }
    a.append(cover, body);
    const wrapper = document.createElement("div");
    wrapper.className = "wtg-tasting-playlist-row";
    wrapper.appendChild(a);
    if (tasting && spotifyId(row.id)) {
      const overlay = document.createElement("div");
      overlay.className = "wtg-tasting-overlay wtg-tasting-overlay-playlist";
      void mountTastingButton(
        overlay,
        `spotify:playlist:${row.id}`,
        row.name,
        lang,
        tasting,
        current,
        wrapper,
      );
    }
    list.appendChild(wrapper);
  }
  return list;
}

// Legacy API helper; the discovery card does not call it.
export async function fetchSpotifyPlaylistURI(
  genre: string,
): Promise<SpotifyApi.SinglePlaylistResponse | undefined> {
  const name = `The Sound of ${camelize(genre)}`;
  try {
    const search: SpotifyApi.PlaylistSearchResponse =
      await Spicetify.CosmosAsync.get(
        `https://api.spotify.com/v1/search?q=${encodeURIComponent(name)}&type=playlist&limit=10`,
      );
    for (const item of search?.playlists?.items ?? []) {
      if (
        item?.owner?.id === "thesoundsofspotify" &&
        item.name.toLowerCase() === name.toLowerCase()
      ) {
        return await Spicetify.CosmosAsync.get(
          `https://api.spotify.com/v1/playlists/${encodeURIComponent(item.id)}`,
        );
      }
    }
  } catch {
    /* No playlist is an ordinary absence. */
  }
}
