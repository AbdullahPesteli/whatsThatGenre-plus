import { findTrackInfoHost } from "./host";
import {
  anchorTop,
  barWidthCeiling,
  placeRowGeo,
  rowWidth,
  fitTags,
  popoverPosition,
  type Box,
} from "./layout";
import "./styles.scss";
import {
  attachSettingsGestures,
  registerSettingsButton,
} from "./settings/panel";
import {
  fetchGenreInfo,
  seedNoteFor,
  safeHttps,
  spotifyImage,
  type GenreInfo,
} from "./sources/genre-info";
import { currentLang, loadSettings, tr } from "./settings/store";
import {
  MSG_LOOKING,
  MSG_RETRY,
  camelize,
  flushCacheIndex,
  debounce,
  lookupGenres,
  runCanary,
  sourceBadge,
  replaceAll,
  waitForElement,
  type GenreResult,
  type LookupOutcome,
} from "./utils";

// https://developer.spotify.com/documentation/web-api
// https://github.com/DefinitelyTyped/DefinitelyTyped/blob/master/types/spotify-api/index.d.ts

let cachedGenres: string[] = [];
let lastTrackKey = "";

/** Upper bound for the genre row, in px. The real width is measured from the host (see layoutGenreContainer). */
const MAX_GENRE_WIDTH = 640;
const MIN_GENRE_WIDTH = 120;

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

export default async function main() {
  teardownPrevious?.();
  teardownPrevious = undefined;
  disposed = false;

  while (
    !Spicetify?.Player ||
    !Spicetify?.CosmosAsync ||
    !Spicetify?.showNotification
  ) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (disposed) return;

  const genreContainer = document.createElement("div");
  genreContainer.className = "main-trackInfo-genres";

  const panelHooks = {
    storage: safeStorage,
    refreshNow: () => forceRefreshHook?.(),
    changed: () => void refresh(),
  };
  attachSettingsGestures(genreContainer, panelHooks);
  if (!settingsButtonRegistered)
    settingsButtonRegistered = registerSettingsButton(panelHooks);

  const refresh = async () => {
    if (disposed) return;
    try {
      await injectGenres(genreContainer);
    } catch (error) {
      console.error("[HermesGenre] render failed", error);
    }
  };

  const onResize = debounce(() => {
    if (!disposed && genreContainer.parentElement)
      layoutGenreContainer(genreContainer);
  });

  Spicetify.Player.addEventListener("songchange", refresh);
  window.addEventListener("resize", onResize);
  // Back online: re-validate the current track (offline/stale records).
  window.addEventListener("online", refresh);

  // Spotify can restore a playing track without emitting songchange.
  const restoreTimer = setTimeout(refresh, 1200);

  teardownPrevious = () => {
    disposed = true;
    // Present at runtime (spicetify-cli Player) but missing from the bundled typings.
    (
      Spicetify.Player as unknown as {
        removeEventListener(t: string, f: () => void): void;
      }
    ).removeEventListener("songchange", refresh);
    window.removeEventListener("resize", onResize);
    onResize.cancel();
    disposeGenreLayoutWatch();
    clearTimeout(restoreTimer);
    window.removeEventListener("online", refresh);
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

async function injectGenres(genreContainer: HTMLDivElement) {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = undefined;

  const data = Spicetify.Player.data;
  if (!data?.item) {
    if (!disposed)
      retryTimer = setTimeout(() => injectGenres(genreContainer), 1000);
    return;
  }

  const metadata =
    data.item.metadata || ({} as Spicetify.PlayerTrack["metadata"]);
  const title = data.item.name || metadata.title || "";
  let artist =
    data.item.artists?.[0]?.name ||
    metadata.artist_name ||
    metadata.album_artist_name ||
    "";
  if (!artist && String(metadata.title || "").includes(" • ")) {
    artist = String(metadata.title).split(" • ").at(-1) || "";
  }
  const album = data.item.album?.name || metadata.album_title || "";
  const durationMs =
    data.item.duration?.milliseconds || Number(metadata.duration || 0);
  const artistId = metadata.artist_uri?.split(":")[2] || "";
  const trackUri = data.item.uri;
  const trackKey = `${data.item.uri}|${title}|${artist}|${album}`;
  lastTrackKey = trackKey;

  genreContainer.className = "main-trackInfo-genres";
  genreContainer.innerHTML = `<span class="genre-loading">${T(MSG_LOOKING)}</span>`;
  await mountGenreContainer(genreContainer);
  // daily self-test (max 1/day, 2 fixed requests, no user data)
  void runCanary({
    fetch: (url, init) => fetch(url, init),
    storage: safeStorage(),
  }).catch(() => undefined);

  const run = async (force = false) => {
    const outcome = await lookupGenres(
      { artistId, title, artist, album, durationMs, uri: trackUri },
      {
        fetch: (url, init) => fetch(url, init),
        storage: safeStorage(),
        force,
        sourceOrder: loadSettings(safeStorage()).sourceOrder,
      },
    );
    if (disposed || lastTrackKey !== trackKey) return;
    await showOutcome(genreContainer, outcome, () => {
      genreContainer.innerHTML = `<span class="genre-loading">${T(MSG_LOOKING)}</span>`;
      void run(true);
    });
  };
  forceRefreshHook = () => {
    if (disposed || lastTrackKey !== trackKey) return;
    genreContainer.innerHTML = `<span class="genre-loading">${T(MSG_LOOKING)}</span>`;
    void run(true);
  };
  await run();
}

async function showOutcome(
  genreContainer: HTMLDivElement,
  outcome: LookupOutcome,
  retry: () => void,
) {
  if (outcome.status === "ok") {
    cachedGenres = outcome.result.genres;
    await renderGenres(
      genreContainer,
      outcome.result.genres,
      outcome.result.source,
      outcome.result.confidence,
    );
    if (outcome.label) {
      const note = document.createElement("span");
      note.className = "genre-state-note";
      note.textContent = T(outcome.label);
      genreContainer.appendChild(note);
    }
    if (outcome.canRetry)
      genreContainer.appendChild(retryButton(outcome, retry));
    if (outcome.refresh) {
      const trackKey = lastTrackKey;
      const next = await outcome.refresh;
      if (disposed || lastTrackKey !== trackKey) return;
      await showOutcome(genreContainer, next, retry);
    }
    return;
  }

  cachedGenres = [];
  genreContainer.innerHTML = "";
  const span = document.createElement("span");
  span.className =
    outcome.status === "error" ? "genre-error" : "genre-unavailable";
  span.textContent = T(outcome.message);
  genreContainer.appendChild(span);
  genreContainer.appendChild(retryButton(outcome, retry));
  layoutGenreContainer(genreContainer);
}

function retryButton(
  outcome: { retryLabel?: string } | object,
  retry: () => void,
): HTMLElement {
  const button = document.createElement("a");
  button.className = "genre-retry";
  button.textContent = T(
    (outcome as { retryLabel?: string }).retryLabel ?? MSG_RETRY,
  );
  button.setAttribute("role", "button");
  button.addEventListener("click", retry);
  return button;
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

  if (genreContainer.parentElement !== host) {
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
        // Ignore all our own row/marquee DOM writes to avoid feedback.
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
 *    [MIN_GENRE_WIDTH, MAX_GENRE_WIDTH];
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

function layoutGenreContainer(genreContainer: HTMLDivElement) {
  const host = genreContainer.parentElement as HTMLElement | null;
  if (!host) return;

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
  const ceiling = barWidthCeiling(box, barRect);
  const available = Math.floor(
    ceiling !== null
      ? ceiling
      : Math.max(box.right - box.left, limitRight - box.left),
  );
  const badgeEl = genreContainer.querySelector(
    ".genre-source-badge",
  ) as HTMLElement | null;
  const badgeW = badgeEl
    ? Math.ceil(badgeEl.getBoundingClientRect().width) + 4
    : 0;
  const { width } = rowWidth(
    available,
    badgeW,
    MIN_GENRE_WIDTH,
    MAX_GENRE_WIDTH,
  );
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
    left: box.left,
    right: box.left + width,
  };
  const geo = placeRowGeo({
    host: avoidLocalText(scope, genreContainer, rowBox, rowHeight),
    bar: barRect,
    rowHeight,
    clipBottom,
  });
  const placed = {
    left: box.left - parentLeft,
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
}

/** Marquee: clientWidth is the measured visible width (set above), so scrollWidth-clientWidth is the real overflow. */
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
  const width = genreContainer.clientWidth;
  if (width > 0 && tags.length > 1) {
    const badgeWidth = badge
      ? Math.ceil(badge.getBoundingClientRect().width) + 4
      : 0;
    const widths = tags.map((tag) =>
      Math.ceil(Math.max(tag.scrollWidth, tag.getBoundingClientRect().width)),
    );
    const fit = fitTags(width, badgeWidth, widths);
    const visible = new Set(fit.show);
    tags.forEach((tag, index) => {
      tag.style.display = visible.has(index) ? "" : "none";
    });
    existing?.remove();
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
      genreContainer.insertBefore(chip, badge);
    }
  } else existing?.remove();
  try {
    const overflowPx = genreContainer.scrollWidth - genreContainer.clientWidth;
    const overflow = overflowPx > 2;
    genreContainer.classList.toggle("genres-overflow", overflow);
    if (overflow)
      genreContainer.style.setProperty(
        "--genres-scroll",
        `${overflowPx + 12}px`,
      );
    else genreContainer.style.removeProperty("--genres-scroll");
  } catch (error) {
    console.warn("[HermesGenre] overflow check failed", error);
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
) {
  genreContainer.className = "main-trackInfo-genres";
  genreContainer.innerHTML = "";

  const sb = sourceBadge({ source, confidence });
  const lang = currentLang(safeStorage());
  for (const genre of genres) {
    const genreTag = document.createElement("a");
    genreTag.className =
      "TextElement-marginal-textSubdued-text encore-text-marginal genre-tag";
    genreTag.textContent = camelize(genre);
    genreTag.setAttribute("genre", genre);
    const note = seedNoteFor(lang, genre);
    genreTag.title = note ? `${note}\n${sb.title}` : sb.title;
    genreTag.addEventListener("click", () => clickGenreTag(genre));
    genreContainer.appendChild(genreTag);
  }

  const badge = document.createElement("span");
  badge.className = "genre-source-badge";
  badge.textContent = sb.text.toUpperCase();
  badge.title = sb.title;
  genreContainer.appendChild(badge);

  await mountGenreContainer(genreContainer);
  requestAnimationFrame(() => {
    if (!disposed) layoutGenreContainer(genreContainer);
  });
}

const genreTranslations = {
  noDescription: "This genre has no description available",
  loadingInfo: "Looking for genre information…",
  englishSource: "English source",
  source: "Source",
  topArtists: "Top Artists",
  related: "Related genres",
  searchArtists: "Find artists on Spotify",
  playlist: "Open genre playlist",
} as const;

const spotifyId = (id: unknown): id is string =>
  typeof id === "string" && /^[a-zA-Z0-9]{22}$/.test(id);

async function fetchSpotifyArtists(
  genre: string,
): Promise<GenreInfo["artists"]> {
  try {
    const query = encodeURIComponent(`genre:"${genre.replace(/["\\]/g, " ")}"`);
    const result = (await Spicetify.CosmosAsync.get(
      `https://api.spotify.com/v1/search?type=artist&q=${query}&limit=8`,
    )) as SpotifyApi.ArtistSearchResponse;
    return (Array.isArray(result?.artists?.items) ? result.artists.items : [])
      .slice(0, 8)
      .flatMap((a: SpotifyApi.ArtistObjectFull | null) =>
        a && spotifyId(a.id) && typeof a.name === "string" && a.name.trim()
          ? [
              {
                name: a.name,
                spotifyId: a.id,
                image:
                  spotifyImage(a.images?.[2]?.url) ??
                  spotifyImage(a.images?.[0]?.url),
              },
            ]
          : [],
      );
  } catch {
    return [];
  }
}

export async function clickGenreTag(genre: string) {
  const requestId = ++genreRequestId;
  const title = camelize(genre);
  const lang = currentLang(safeStorage());
  const waiting = document.createElement("div");
  waiting.className = "genre-description-container";
  waiting.setAttribute("aria-busy", "true");
  waiting.textContent = tr(genreTranslations.loadingInfo, lang);
  Spicetify.PopupModal.display({ title, content: waiting, isLarge: true });
  const [found, spotifyArtists] = await Promise.all([
    fetchGenreInfo(genre, lang).catch(() => undefined),
    new Promise<GenreInfo["artists"]>((resolve) => {
      const timer = setTimeout(() => resolve([]), 2000);
      void fetchSpotifyArtists(genre)
        .then(resolve)
        .finally(() => clearTimeout(timer));
    }),
  ]);
  if (requestId !== genreRequestId) return;
  const info = found ?? {
    query: genre,
    lang,
    description: null,
    title: null,
    fallbackNote: false,
    attribution: [],
    artists: [],
    related: [],
    playlistHint: null,
  };
  const useSpotify =
    !!spotifyArtists.length && !info.artists.some((a) => a.spotifyId);
  const card = createInfoContent(
    info,
    useSpotify ? spotifyArtists : info.artists,
    useSpotify,
    seedNoteFor(lang, genre),
  );
  waiting.replaceChildren(card);
  waiting.removeAttribute("aria-busy");
}

type PopupInfo = Pick<
  GenreInfo,
  | "query"
  | "lang"
  | "description"
  | "title"
  | "fallbackNote"
  | "attribution"
  | "artists"
  | "related"
  | "playlistHint"
> &
  Partial<Pick<GenreInfo, "descUrl" | "descSource" | "descLang">>;
function createInfoContent(
  info: PopupInfo,
  artists: GenreInfo["artists"],
  useSpotify: boolean,
  oneLiner?: string,
): HTMLDivElement {
  const label = (key: keyof typeof genreTranslations) =>
    tr(genreTranslations[key], info.lang);
  const container = document.createElement("div");
  container.className = "genre-description-container wtg-info-card";
  if (oneLiner?.trim()) {
    const line = document.createElement("p");
    line.className = "wtg-info-oneliner";
    line.textContent = oneLiner.trim();
    line.lang = info.lang === "tr" ? "tr" : "en";
    container.appendChild(line);
  }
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
  desc.textContent =
    info.description?.slice(split + 1) ?? label("noDescription");
  if (info.description) {
    desc.tabIndex = 0;
    desc.title = desc.textContent;
  }
  container.appendChild(desc);
  function link(name: string, href: string, external = true) {
    const a = document.createElement("a");
    a.textContent = name;
    a.href = href;
    if (external) {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    return a;
  }
  if (info.attribution.length || info.fallbackNote || useSpotify) {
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
      ...(useSpotify ? [["Spotify", "https://open.spotify.com/"]] : []),
    ];
    credits.forEach(([name, href], index) => {
      if (!name) return;
      if (index) attribution.append(" · ");
      if (href) attribution.appendChild(link(name, href));
      else attribution.append(name);
    });
    if (info.fallbackNote) attribution.append(` · ${label("englishSource")}`);
    container.appendChild(attribution);
  }
  function section(heading: string, body: HTMLElement) {
    const group = document.createElement("section");
    const h = document.createElement("h3");
    h.className = "main-type-alto";
    h.textContent = heading;
    group.append(h, body);
    container.appendChild(group);
  }
  const q = encodeURIComponent(info.query);
  const spotifySearch = `https://open.spotify.com/search/${q}`;
  if (artists.length) {
    const row = document.createElement("div");
    row.className = "wtg-info-artists";
    for (const artist of artists.slice(0, 8)) {
      const id = spotifyId(artist.spotifyId) ? artist.spotifyId : undefined;
      const card = link(
        "",
        id
          ? `spotify:artist:${id}`
          : `https://open.spotify.com/search/${encodeURIComponent(artist.name)}/artists`,
        !id,
      );
      card.className = "main-card-card wtg-info-artist";
      card.addEventListener("click", () => Spicetify.PopupModal.hide());
      const circle = document.createElement("div");
      circle.className = "main-cardImage-imageWrapper wtg-info-avatar";
      circle.setAttribute("aria-hidden", "true");
      circle.textContent =
        Array.from(artist.name)[0]?.toLocaleUpperCase(info.lang) ?? "?";
      const image = spotifyImage(artist.image);
      if (image) {
        const img = document.createElement("img");
        img.className = "main-image-image main-cardImage-image";
        img.alt = "";
        img.draggable = false;
        img.addEventListener("error", () => img.remove(), { once: true });
        img.src = image;
        circle.appendChild(img);
      }
      const name = document.createElement("span");
      name.textContent = artist.name;
      card.append(circle, name);
      row.appendChild(card);
    }
    section(label("topArtists"), row);
  } else {
    section(
      label("topArtists"),
      link(label("searchArtists"), `${spotifySearch}/artists`),
    );
  }
  if (info.related.length) {
    const related = document.createElement("div");
    related.className = "related-genres-container";
    for (const item of info.related.slice(0, 12)) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "genre-tag";
      chip.textContent = item.name;
      chip.addEventListener("click", () => void clickGenreTag(item.name));
      related.appendChild(chip);
    }
    section(label("related"), related);
  }
  const links = document.createElement("div");
  links.className = "related-genres-container wtg-info-links";
  const targets = [
    [
      info.lang === "tr" ? "Vikipedi" : "Wikipedia",
      `https://${info.lang}.wikipedia.org/wiki/Special:Search?search=${q}`,
    ],
    ["Discogs", `https://www.discogs.com/search/?q=${q}&type=all`],
    ["Spotify", spotifySearch],
  ];
  const playlistId = info.playlistHint?.replace(/^spotify:playlist:/, "");
  if (spotifyId(playlistId))
    targets.push([
      label("playlist"),
      `https://open.spotify.com/playlist/${playlistId}`,
    ]);
  for (const [name, href] of targets) {
    const a = link(name, href);
    a.className = "genre-tag";
    links.appendChild(a);
  }
  container.appendChild(links);
  return container;
}

// The information popup uses the source's playlist hint, not an additional playlist search.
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
