import {
  SHELF_PIN_KEY,
  SHELF_STATE_KEY,
  type KV,
  type Lang,
} from "./settings/store";
import {
  beginPlay,
  resolvePlay,
  type PlayIntent,
} from "./sources/shelf-signals";
import {
  COLUMN_WIDTH,
  DEEP_WIDTH,
  FLYOUT_WIDTH,
  NARROW_WIDTH,
  createColumns,
  type ColumnsSource,
} from "./flyout-columns";
import { hostLayerOpen, popLayer, pushLayer, topLayerId } from "./layer-stack";

export type ShelfState = "collapsed" | "open" | "deep";
const LEVELS: ShelfState[] = ["collapsed", "open", "deep"];
// The overlay is only attached while Spotify's own shell is on the page.
const HOST = ".Root__top-container";
// The playback bar is the anchor: the flyout opens upward from its top edge.
const BAR = '.Root__now-playing-bar, [data-testid="now-playing-bar"], footer';
// The flyout is anchored to the main view, never to the window: the library
// column (and its collapsed 72 px rail) is not ours to cover.
const MAIN = ".Root__main-view";
const LIBRARY = ".Root__nav-bar";
// Gap between the anchored overlay and the playback bar, and between the
// capsule and the flyout above it. px.
export const SHELF_DROP = 8;
export const SHELF_INSET = 16;
// 2.83: the flyout sits above the capsule with the 8 px panel gap.
export const SHELF_GAP = 8;
// A pending neighbor lookup draws three rows, so the body never collapses and
// the panel does not jump when the rows arrive.
export const SKELETON_ROWS = 3;
/**
 * 2.82: a press is a click only when it releases on the same spot. Anything
 * further than this is a drag — a scrollbar, a marquee, a swipe — and a drag
 * never dismisses the flyout.
 */
export const POINTER_SLOP = 6;

export type ShelfGenre = {
  name: string;
  label: string;
  note?: string;
  /**
   * The language of `note`, when the host knows it (2.72's `definitionLang`).
   * A Turkish interface that has to draw an English definition says so with a
   * small «EN» tag; without this field nothing is claimed.
   */
  definitionLang?: Lang;
  source?: string;
  count?: number;
  explore(): void;
};
/** A late definition: its text and, when known, the language it is written in. */
export type ShelfNote = { text: string; definitionLang?: Lang };
export type ShelfTrack = {
  uri: string;
  name: string;
  artist?: string;
  /** The artist's Spotify id, so a row can open the artist's column. */
  artistId?: string;
  image?: string;
  duration?: number;
  /** Short "why this track" label the row's own evidence supports. */
  reason?: string;
};
export type ShelfModel = {
  lang: Lang;
  track: string;
  /** The playing track's own name: S3's list is that track's, so it says so. */
  trackName?: string;
  seedArtistId?: string;
  genres: ShelfGenre[];
  cover(image: string | undefined, fallback: string, css: string): HTMLElement;
  describe?(genre: string): Promise<string | ShelfNote | undefined>;
  /**
   * The neighbor lookup. `again` is a real retry: the host forgets a previous
   * empty verdict and asks the catalog again.
   */
  neighbors?(again?: boolean): Promise<ShelfTrack[]>;
  /** Fields the 2.62 data card adds; drawn only when the host supplies them. */
  loading?: boolean;
  partial?: boolean;
  radio?(): void;
  playing?(): string | undefined;
  play?(uri: string): void;
  /**
   * 2.74: the flyout's child columns. One connection object, built by the host
   * from the sources it already has — the shelf never fetches on its own.
   */
  columns?: ColumnsSource;
};

// Neighbour rows: five in the flyout — the design's «5 komşu yeter» (SPEC §6).
export const OPEN_ROWS = 5;
export const DEEP_ROWS = 5;

const TEXT = {
  en: {
    open: "Open shelf",
    close: "Close",
    pin: "Keep open",
    source: "Source",
    radio: "Start track radio",
    explore: "Genre card",
    nearest: "Nearby tracks",
    genres: "Genres",
    observed: "Observed tracks in memory",
    detail: "Detail",
    play: "Play",
    queue: "Add to queue",
    all: "Open all",
    missing: "No nearby results for this track",
    sameArtist: "Same artist",
    retry: "Try again",
    explored: "Explored genre",
    nowPlaying: "now playing",
    nearTrack: "Near this track",
    listByTrack: "list follows the playing track",
    why: "why",
    english: "English definition",
    tracks: "Tracks",
    artists: "Artists",
    nearbyArtists: "Nearby artists",
    nearbyTrack: "Nearby track",
    noArtists: "No nearby artists for this track",
    more: "More",
    sourceTag: "tag",
    inHistory: "{n} tracks in its history",
    artistGenre: "Artist genre",
  },
  tr: {
    open: "Rafı aç",
    close: "Kapat",
    pin: "Açık tut",
    source: "Kaynak",
    radio: "Parça radyosunu başlat",
    explore: "Tür kartı",
    nearest: "Yakın parçalar",
    genres: "Türler",
    observed: "Hafızada gözlenen parça sayısı",
    detail: "Detay",
    play: "Çal",
    queue: "Sıraya ekle",
    all: "Tümünü aç",
    missing: "Bu parçaya yakın sonuç bulunamadı",
    sameArtist: "Aynı sanatçı",
    retry: "Yeniden dene",
    explored: "Keşfedilen tür",
    nowPlaying: "şimdi çalan",
    nearTrack: "Bu parçaya yakın",
    listByTrack: "liste çalan parçaya göre",
    why: "neden",
    english: "İngilizce tanım",
    tracks: "Parçalar",
    artists: "Sanatçılar",
    nearbyArtists: "Yakın sanatçılar",
    nearbyTrack: "Yakın parça",
    noArtists: "Bu parçaya yakın sanatçı bulunamadı",
    more: "Daha fazla",
    sourceTag: "etiketi",
    inHistory: "geçmişinde {n} parça",
    artistGenre: "Sanatçı türü",
  },
} as const;

const line = (path: string, size = 14) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
const ICON = {
  up: line('<path d="M4 10l4-4 4 4"/>'),
  pin: line(
    '<circle cx="8" cy="8" r="4"/><path d="M8 1v3M8 12v3M1 8h3M12 8h3"/>',
  ),
  radio: line(
    '<circle cx="8" cy="8" r="1.5"/><path d="M5 5a4.2 4.2 0 000 6M11 5a4.2 4.2 0 010 6M3 3a7 7 0 000 10M13 3a7 7 0 010 10"/>',
  ),
  neighbors: line(
    '<circle cx="5" cy="8" r="3"/><circle cx="11" cy="8" r="3"/>',
  ),
  arrow: line('<path d="M3 8h10M9 4l4 4-4 4"/>'),
  play: '<svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M5 3l8 5-8 5z"/></svg>',
  check: line('<path d="M3 8.5l3.5 3.5L13 4"/>', 12),
  more: line(
    '<circle cx="3.2" cy="8" r="1.1" fill="currentColor"/><circle cx="8" cy="8" r="1.1" fill="currentColor"/><circle cx="12.8" cy="8" r="1.1" fill="currentColor"/>',
    16,
  ),
};
/**
 * 2.83 — the row keeps the evidence, never the source name: «Benzer sanatçı ·
 * Spotify» draws as «Benzer sanatçı». One rule, one place, so every row (and a
 * future one) shortens the same way.
 */
export function shortReason(reason: string | undefined): string | undefined {
  const cut = reason?.split(" · ")[0]?.trim();
  return cut ? cut : undefined;
}

/** The saved level survives a reload; a pinned shelf never comes back closed. */
export function readShelf(storage: KV | undefined) {
  let state: ShelfState = "collapsed";
  let pinned = false;
  try {
    const saved = storage?.getItem(SHELF_STATE_KEY) as ShelfState;
    if (LEVELS.includes(saved)) state = saved;
    pinned = storage?.getItem(SHELF_PIN_KEY) === "1";
  } catch {} // Storage may be disabled; start collapsed.
  if (pinned && state === "collapsed") state = "open";
  return { state, pinned };
}

export const closeOne = (state: ShelfState) =>
  LEVELS[Math.max(0, LEVELS.indexOf(state) - 1)];

const clock = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

/** Viewport rect of the playback bar, or undefined when the host lacks one. */
function barBox(): { top: number } | undefined {
  const node =
    typeof document === "undefined"
      ? null
      : (document.querySelector(BAR) as HTMLElement | null);
  const rect = node?.getBoundingClientRect?.();
  return rect && rect.height > 0 ? rect : undefined;
}

/** Viewport rect of Spotify's main view, or undefined when it is not drawn. */
function mainBox(): { left: number; width: number } | undefined {
  const node =
    typeof document === "undefined"
      ? null
      : (document.querySelector(MAIN) as HTMLElement | null);
  const rect = node?.getBoundingClientRect?.();
  return rect && rect.width > 0 ? rect : undefined;
}

/**
 * Left edge of the overlay: the main view's own left edge plus the 16 px
 * inset. The library column sits to its left, so collapsed (72 px) and
 * expanded (280 px) rails both stay uncovered. Without a main view the
 * overlay keeps the plain window inset.
 */
export function shelfLeft(main: { left: number; width: number } | undefined) {
  return main && main.width > 0
    ? Math.round(main.left) + SHELF_INSET
    : SHELF_INSET;
}

/**
 * Bottom offset of the anchored overlay: the bar's top edge minus the drop.
 * Falls back to a 72 px bar when the host draws no playback bar.
 */
export function shelfBottom(
  bar: { top: number } | undefined,
  viewport: number,
) {
  return bar
    ? Math.round(viewport - bar.top + SHELF_DROP)
    : 72 + SHELF_DROP * 2;
}

/**
 * How long a neighbour lookup may stay «loading» before the shelf stops
 * claiming to wait. Past this the answer is treated as unanswered — the same
 * honest state an error produces — so a dead promise can never leave the panel
 * on a skeleton with no way out (and `loading` stuck true blocks every later
 * load()).
 */
export const SHELF_STALL_MS = 15_000;

export function createShelf(
  storage: () => KV | undefined,
  options: { stallMs?: number } = {},
) {
  const stallMs = options.stallMs ?? SHELF_STALL_MS;
  const el = (tag: string, css: string, text?: string) => {
    const node = document.createElement(tag);
    node.className = css;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (css: string) => {
    const node = el("button", css) as HTMLButtonElement;
    node.type = "button";
    return node;
  };
  const glyph = (icon: string, css = "wtg-shelf-icon") => {
    const node = el("span", css);
    node.setAttribute("aria-hidden", "true");
    node.innerHTML = icon;
    return node;
  };

  const root = el("div", "wtg-shelf");
  const capsule = el("div", "wtg-shelf-bar");
  const row = el("div", "main-trackInfo-genres") as HTMLDivElement;
  const toggle = button("wtg-shelf-ib wtg-shelf-toggle");
  const pin = button("wtg-shelf-ib wtg-shelf-pin");
  const panel = el("div", "wtg-shelf-panel");
  capsule.append(row, toggle);
  // The flyout opens upward: panel first, capsule on the bar.
  root.append(panel, capsule);

  let { state, pinned } = readShelf(storage());
  let model: ShelfModel | undefined;
  let genre = "";
  let mode: "tracks" | "artists" = "tracks";
  let branch: string | undefined;
  let detailOrigin: string | undefined;
  let neighbors: ShelfTrack[] | undefined;
  let fresh = false;
  let loading = false;
  // Set while the next lookup is a user-asked retry.
  let retrying = false;
  // The shelf's own Play, recorded with 2.62's `playIntent` (expected URI +
  // operation id). `setModel` is the single place that reads it.
  let playIntent: PlayIntent | undefined;
  let wanted = false;
  let keys = new Map<string, HTMLElement>();
  // 2.74: the child columns beside the flyout. The chain lives in the panel, so
  // the shelf owns the one mount point and everything else stays in
  // `flyout-columns`; the host supplies the data through `model.columns`.
  //
  // 2.77: the column's own `Çal` is the shelf's request too. Recording the URI
  // here (2.62's `playIntent`) is what lets the coming seed change keep the
  // chain instead of wiping the column the click just opened.
  /**
   * 2.82 — the chain stands on the window's own budget. The flyout node is
   * kept so a narrow window can take it out of the row while a column stands,
   * and a standing column joins the one Escape stack above the flyout.
   */
  let flyoutNode: HTMLElement | undefined;
  let viewWidth = 0;
  const applyChain = (count: number) => {
    const cut = count > 0 && viewWidth > 0 && viewWidth < NARROW_WIDTH;
    if (flyoutNode) flyoutNode.hidden = cut;
    root.dataset.cut = cut ? "1" : "0";
    if (!count && detailOrigin) {
      const origin = detailOrigin;
      detailOrigin = undefined;
      keys.get(origin)?.focus();
    }
    if (count > 0) pushLayer("columns", () => void cols.closeOne());
    else popLayer("columns");
  };
  /**
   * 2.83 — the one genre switch. The artist column's «Türler» chip closes the
   * loop through it (SPEC §1): the flyout turns to that genre, the loop ends.
   * A chip the seed track does not carry still opens its column — it never
   * blanks the flyout, and it never invents a heading.
   */
  const pickGenre = (name: string, label?: string) => {
    const key = name.trim().toLowerCase();
    const entry =
      model?.genres.find((item) => item.name === name) ??
      model?.genres.find((item) => item.name.trim().toLowerCase() === key);
    if (!entry) {
      cols.openGenre({ name, label: label ?? name });
      return;
    }
    genre = entry.name;
    set(state === "collapsed" ? "open" : state);
    cols.openGenre({ name: entry.name, label: entry.label });
  };
  const cols = createColumns(() => {
    const source = model?.columns;
    if (!source) return undefined;
    return {
      ...source,
      onGenre: (entry) => pickGenre(entry.name, entry.label),
      play: source.play
        ? (uri: string) => {
            playIntent = beginPlay(uri);
            source.play?.(uri);
          }
        : undefined,
    };
  }, applyChain);

  const save = () => {
    try {
      storage()?.setItem(SHELF_STATE_KEY, state);
      storage()?.setItem(SHELF_PIN_KEY, pinned ? "1" : "0");
    } catch {} // The level still applies for this session.
  };
  /** The neighbor lookup settled — with rows or without. */
  const ready = () => fresh && !loading && !model?.loading;
  const rowsOf = () => neighbors ?? [];
  const hasRows = () => rowsOf().length > 0;
  /**
   * The deep level no longer depends on neighbours (2.74): the genre list and
   * the child columns are useful on their own, so a track whose neighbours are
   * missing still opens S3 — where the neighbour slot says «bulunamadı» and the
   * genre list keeps working. Only a shelf with no genres at all stays at S2.
   */
  const canExpand = () => Boolean(model && model.genres.length > 0);
  const canLoad = () => Boolean(model?.neighbors);
  const set = (next: ShelfState, focusToggle = false) => {
    // A new opening is a new question: an earlier «no neighbours» answer must
    // not keep it from asking. `fresh` used to survive the reopen, so the second
    // opening never called the host again and the panel repeated the old verdict
    // — the live «0 neighbours, 0 requests» case.
    if (
      state === "collapsed" &&
      next !== "collapsed" &&
      ready() &&
      !hasRows()
    ) {
      fresh = false;
      neighbors = undefined;
    }
    state = next === "deep" && !canExpand() ? "open" : next;
    if (state === "collapsed") pinned = false;
    save();
    paint();
    if (focusToggle) toggle.focus();
  };

  /** Anchor the overlay to the bar's top edge and the main view's left edge. */
  const position = () => {
    const viewport =
      typeof window === "undefined"
        ? 0
        : ((window as unknown as { innerHeight?: number }).innerHeight ?? 0);
    const width =
      typeof window === "undefined"
        ? 0
        : ((window as unknown as { innerWidth?: number }).innerWidth ?? 0);
    const bar = barBox();
    const main = mainBox();
    root.dataset.dock = bar ? "bar" : "fallback";
    const left = shelfLeft(main);
    const room = width ? Math.max(240, width - left - SHELF_INSET) : 0;
    // 2.82: the surface budget is the WINDOW's width — what the user drags —
    // and the room the panel actually has is what keeps it from overflowing
    // (a 280 px library rail shrinks the room, not the budget). Measured
    // before any style is written, so a host that hides the overlay still
    // folds its chain to the right number of columns.
    viewWidth = Math.round(width || main?.width || 0);
    // The chain folds itself to fit: three columns need 960 px of room, two
    // need 660, and a narrower window still keeps the chain intact.
    cols.setWidths({
      available: room,
      flyout: state === "deep" ? DEEP_WIDTH : FLYOUT_WIDTH,
      width: viewWidth,
    });
    // A resize re-decides whether the flyout yields its place to a column.
    applyChain(cols.count());
    const style = (root as unknown as HTMLElement).style;
    if (!style) return;
    style.bottom = `${shelfBottom(bar, viewport)}px`;
    style.left = `${left}px`;
    // Never overflow the window on a narrow main view.
    if (width) style.maxWidth = `${room}px`;
  };

  let stall: ReturnType<typeof setTimeout> | undefined;
  const stopStall = () => {
    if (stall === undefined) return;
    clearTimeout(stall);
    stall = undefined;
  };

  function load() {
    const current = model;
    const forced = retrying;
    if (!current || loading || (fresh && !forced)) return;
    retrying = false;
    if (current.loading) return;
    const run = current.neighbors;
    if (!run) {
      // No neighbor capability at all: settled, empty, nothing to retry.
      loading = false;
      fresh = true;
      neighbors = [];
      return;
    }
    loading = true;
    fresh = false;
    if (forced) neighbors = undefined;
    // An answer that never lands must not leave `loading` true: the panel would
    // sit on a skeleton with no way out and every later load() would return on
    // the flag. Past the stall window the lookup counts as unanswered — the
    // state an error already produces, with a working retry.
    stopStall();
    stall = setTimeout(() => {
      stall = undefined;
      if (model?.track !== current.track || !loading) return;
      loading = false;
      fresh = true;
      neighbors = neighbors ?? [];
      paint();
    }, stallMs);
    (stall as unknown as { unref?: () => void }).unref?.();
    void run(forced)
      .then((rows) => {
        if (model?.track !== current.track) return;
        stopStall();
        loading = false;
        fresh = true;
        neighbors = Array.isArray(rows) ? rows : [];
        paint();
      })
      .catch(() => {
        if (model?.track !== current.track) return;
        stopStall();
        loading = false;
        fresh = true;
        neighbors = [];
        // 2.74: an empty or failed neighbour answer no longer demotes S3 — the
        // genre list and the child columns work without rows; the neighbour
        // slot says «bulunamadı» in place.
        paint();
      });
  }

  /** A real retry: forget the empty verdict and ask the catalog again. */
  const retry = () => {
    if (!model) return;
    stopStall();
    fresh = false;
    loading = false;
    neighbors = undefined;
    retrying = true;
    paint();
  };

  function listbox(
    css: string,
    label: string,
    options: HTMLElement[],
    current: number,
  ) {
    const list = el("div", css);
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", label);
    options.forEach((option, index) => {
      option.setAttribute("role", "option");
      option.tabIndex = index === current ? 0 : -1;
    });
    // One Tab stop per list; arrows move inside it.
    list.addEventListener("keydown", (event) => {
      const { key } = event as KeyboardEvent;
      const at = options.indexOf(document.activeElement as HTMLElement);
      if ((key !== "ArrowDown" && key !== "ArrowUp") || at < 0) return;
      event.preventDefault();
      const next =
        options[
          (at + (key === "ArrowDown" ? 1 : -1) + options.length) %
            options.length
        ];
      for (const option of options) option.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    });
    list.append(...options);
    return list;
  }

  /**
   * A neighbor row's Play is the shelf's own request: remember the exact URI
   * with 2.62's `playIntent` before handing it to the host, so the coming
   * track change can be attributed instead of guessed.
   */
  const playNeighbor = (uri: string) => {
    playIntent = beginPlay(uri);
    model?.play?.(uri);
  };

  /**
   * A neighbor row: 40 px cover, 14/20 name, one 12/16 line «artist · evidence»
   * — 2.83's 52 px row. The duration column is gone: it zigzagged the eye from
   * the name to the far right edge and back seven times (`GOZ-IZI.md`).
   */
  function trackRow(track: ShelfTrack, selected: boolean, pick: () => void) {
    const t = TEXT[model?.lang ?? "en"];
    const item = button("wtg-shelf-row");
    item.title = track.name;
    item.setAttribute("aria-selected", String(selected));
    if (model!.playing?.() === track.uri)
      item.setAttribute("aria-current", "true");
    const parts = [track.name];
    if (track.artist) parts.push(track.artist);
    const reason =
      track.reason ??
      (track.artistId && track.artistId === model?.seedArtistId
        ? t.sameArtist
        : undefined);
    if (reason) parts.push(`${t.why}: ${reason}`);
    item.setAttribute("aria-label", parts.join(" — "));
    const text = el("span", "wtg-shelf-tx");
    text.append(el("b", "", track.name));
    const sub = el("span", "wtg-shelf-sub");
    if (track.artist) sub.append(el("span", "wtg-shelf-by", track.artist));
    // 2.83: the evidence, shortened — the source name lives in the why line.
    const why = shortReason(reason);
    if (why) {
      if (sub.children.length) sub.append(el("span", "wtg-shelf-dot", " · "));
      sub.append(el("span", "wtg-shelf-reason", why));
    }
    if (sub.children.length) text.append(sub);
    const slot = el("span", "wtg-shelf-covslot");
    slot.append(
      model!.cover(
        track.image,
        Array.from(track.name)[0] ?? "",
        "wtg-shelf-cov",
      ),
    );
    if (model!.play) {
      const play = el("span", "wtg-shelf-play");
      play.title = `${t.play}: ${track.name}`;
      play.setAttribute("aria-hidden", "true");
      play.innerHTML = ICON.play;
      play.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        playNeighbor(track.uri);
      });
      slot.append(play);
    }
    item.append(slot, text);
    item.addEventListener("click", pick);
    keys.set(`n:${track.uri}`, item);
    return item;
  }

  const rule = () => el("div", "wtg-shelf-rule");
  /** The flyout's one section label — 11/16, sentence case, never all-caps. */
  const label = (text: string) => el("div", "wtg-shelf-lbl", text);
  /** The flyout header: the genre name; paint() adds the pin and the `…` menu. */
  const titleRow = (text: string) => {
    const node = el("div", "wtg-shelf-head");
    const title = el("div", "wtg-shelf-title", text);
    title.title = text;
    node.append(title);
    return node;
  };

  /**
   * Three fixed rows while the lookup runs: the body keeps one height until
   * the real rows arrive, so the panel never breathes.
   */
  function skeleton(
    t: (typeof TEXT)["en"] | (typeof TEXT)["tr"],
    count = SKELETON_ROWS,
    css = "wtg-shelf-nbrs wtg-shelf-skel",
  ) {
    const list = el("div", css);
    list.setAttribute("aria-busy", "true");
    list.setAttribute("role", "list");
    list.setAttribute(
      "aria-label",
      mode === "artists" ? t.nearbyArtists : t.nearest,
    );
    for (let index = 0; index < count; index++) {
      const row = el("div", "wtg-shelf-row wtg-shelf-sk");
      row.setAttribute("aria-hidden", "true");
      const text = el("span", "wtg-shelf-tx");
      text.append(el("i", "wtg-shelf-sk-l"), el("i", "wtg-shelf-sk-s"));
      row.append(el("span", "wtg-shelf-cov wtg-shelf-sk-c"), text);
      list.append(row);
    }
    return list;
  }

  /** The one line a track with no neighbors gets — with a real retry. */
  function missingRow(t: (typeof TEXT)[Lang], message: string = t.missing) {
    const box = el("div", "wtg-shelf-none");
    box.append(el("span", "wtg-shelf-none-tx", `${message} · `));
    if (!canLoad()) return box;
    const again = button("wtg-shelf-retry");
    again.append(el("span", "", t.retry));
    again.title = t.retry;
    again.setAttribute("aria-label", `${t.retry}: ${message}`);
    again.addEventListener("click", retry);
    keys.set("retry", again);
    box.append(again);
    return box;
  }

  /** Rows, a fixed skeleton, or one honest line — never an empty box. */
  function neighborBody(
    t: (typeof TEXT)["en"] | (typeof TEXT)["tr"],
    count: number,
    css = "wtg-shelf-nbrs",
  ) {
    if (!ready()) return skeleton(t);
    if (!hasRows()) return missingRow(t);
    return listbox(
      css,
      t.nearest,
      rowsOf()
        .slice(0, count)
        .map((track) =>
          trackRow(track, false, () => {
            // 2.77: the body opens the column; playing is the ▶ and the
            // column's own `Çal`. Never both from one click.
            openDetail(track, `n:${track.uri}`);
          }),
        ),
      0,
    );
  }

  /**
   * 2.83 — the why line: where the genre comes from, and how many tracks of it
   * the plugin has actually recorded for this artist. `count` is the artist's
   * observed-recording tally (`artistGenreObservations` in `app.tsx` — one rule,
   * one place); without it the line stops at the source, never an invented N.
   */
  function whyLine(selected: ShelfGenre) {
    const lang = model?.lang ?? "en";
    const t = TEXT[lang];
    const provider = selected.source?.split("·").pop()?.trim();
    const head = provider ? `${provider} ${t.sourceTag}` : t.artistGenre;
    if (selected.count === undefined) return el("div", "wtg-shelf-why", head);
    const n = new Intl.NumberFormat(lang).format(selected.count);
    return el(
      "div",
      "wtg-shelf-why",
      `${head} · ${t.inHistory.replace("{n}", n)}`,
    );
  }

  // The projection uses only the current seed’s already-loaded rows.

  function artistBody(t: (typeof TEXT)[Lang], count: number) {
    if (!ready()) return skeleton(t);
    const artists = new Map<string, ShelfTrack>();
    for (const track of rowsOf().slice(0, count)) {
      if (
        track.artistId &&
        track.artist &&
        track.artistId !== model?.seedArtistId &&
        !artists.has(track.artistId)
      )
        artists.set(track.artistId, track);
    }
    if (!artists.size) return missingRow(t, t.noArtists);
    const list = el("div", "wtg-shelf-nbrs");
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", t.nearbyArtists);
    for (const [id, track] of artists) {
      const group = el("div", "");
      const item = button("wtg-shelf-row");
      const open = id === branch;
      const name = track.artist!;
      item.setAttribute("aria-expanded", String(open));
      item.append(
        model!.cover(undefined, Array.from(name)[0] ?? "", "wtg-shelf-cov"),
      );
      const text = el("span", "wtg-shelf-tx");
      text.append(el("b", "", name));
      item.append(text);
      item.addEventListener("click", () => {
        branch = open ? undefined : id;
        paint();
        keys.get(`a:${id}`)?.focus();
      });
      keys.set(`a:${id}`, item);
      group.append(item);
      if (open) {
        const child = el("div", "wtg-shelf-branch");
        const near = button("wtg-col-row");
        near.append(el("span", "wtg-col-name", track.name));
        near.title = track.name;
        near.addEventListener("click", () => {
          const selected = model?.genres.find(({ name }) => name === genre);
          if (selected) cols.openGenre(selected);
          cols.openArtist({ id, name });
          openDetail(track, `n:${track.uri}`, true);
        });
        keys.set(`n:${track.uri}`, near);
        child.append(label(t.nearbyTrack), near);
        group.append(child);
      }
      list.append(group);
    }
    return list;
  }

  function openDetail(track: ShelfTrack, key: string, showFullPath = false) {
    detailOrigin = key;
    cols.openTrack(track, showFullPath);
  }

  /** «Tür kartı →», bottom right: the flyout's one secondary link. */
  function cardLink(selected: ShelfGenre) {
    const t = TEXT[model?.lang ?? "en"];
    const strip = el("div", "wtg-shelf-foot");
    const card = button("wtg-shelf-card");
    card.append(el("span", "wtg-shelf-lbl", t.explore), glyph(ICON.arrow));
    card.title = t.explore;
    card.setAttribute("aria-label", `${t.explore}: ${selected.label}`);
    card.addEventListener("click", () => selected.explore());
    keys.set("explore", card);
    strip.append(card);
    return strip;
  }

  /**
   * S2/S3 — one flyout, one reading path: genre name (20/24) → why line (12/16)
   * → «Yakınlar» → neighbour rows (52 px) → «Tür kartı →» bottom right. The
   * genre list and the three-button strip of 2.82 are gone (SPEC §6); the chain
   * lives above the columns, never inside the flyout (Jack 1).
   */
  function flyout(current: ShelfModel, selected: ShelfGenre) {
    const t = TEXT[current.lang];
    const wrap = el("div", "wtg-shelf-open");
    const head = titleRow(selected.label);
    const scope = el(
      "div",
      "wtg-shelf-why wtg-shelf-scope",
      `${t.nearTrack}${current.trackName?.trim() ? `: ${current.trackName.trim()}` : ""}`,
    );
    scope.setAttribute("aria-label", `${t.listByTrack}: ${scope.textContent}`);
    const segment = el("div", "wtg-shelf-segment");
    segment.setAttribute("role", "group");
    segment.setAttribute("aria-label", t.listByTrack);
    for (const view of ["tracks", "artists"] as const) {
      const tab = button("");
      tab.textContent = t[view];
      tab.setAttribute("aria-pressed", String(mode === view));
      tab.addEventListener("click", () => {
        mode = view;
        paint();
        keys.get(view)?.focus();
      });
      keys.set(view, tab);
      segment.append(tab);
    }
    wrap.append(head, whyLine(selected), scope, segment);
    if (current.radio) {
      const radio = button("wtg-shelf-radio");
      radio.append(glyph(ICON.radio), el("span", "", t.radio));
      radio.addEventListener("click", current.radio);
      keys.set("radio", radio);
      wrap.append(radio);
    }
    const count = state === "deep" ? DEEP_ROWS : OPEN_ROWS;
    wrap.append(label(mode === "tracks" ? t.nearest : t.nearbyArtists));
    wrap.append(
      mode === "tracks" ? neighborBody(t, count) : artistBody(t, count),
    );
    wrap.append(cardLink(selected));
    return wrap;
  }

  function paint() {
    const t = TEXT[model?.lang ?? "en"];
    root.dataset.state = state;
    root.dataset.pinned = String(pinned);
    // 2.82: the flyout is one layer on the single Escape stack. The columns
    // stack their own layer above it (`applyChain`), so one press steps back
    // through the chain, the next folds the flyout — never both at once.
    if (state === "collapsed") {
      popLayer("shelf");
      popLayer("columns");
    } else
      pushLayer("shelf", () => {
        // The chain's own layer is above; this is only reached with no
        // column standing.
        if (cols.closeOne()) return;
        if (mode === "artists" && branch) {
          const previous = branch;
          branch = undefined;
          paint();
          keys.get(`a:${previous}`)?.focus();
          return;
        }
        set(closeOne(state), true);
      });
    const label = state === "collapsed" ? t.open : t.close;
    toggle.setAttribute("aria-expanded", String(state !== "collapsed"));
    toggle.setAttribute("aria-label", label);
    toggle.title = label;
    toggle.innerHTML = ICON.up;
    pin.setAttribute("aria-pressed", String(pinned));
    pin.setAttribute("aria-label", t.pin);
    pin.title = t.pin;
    pin.innerHTML = ICON.pin;
    // A repaint must not drop keyboard focus from the control in use.
    const focused = [...keys].find(
      ([, node]) => node === document.activeElement,
    )?.[0];
    keys = new Map();
    const selected = model?.genres.find(({ name }) => name === genre);
    if (!model || !selected || state === "collapsed") {
      panel.replaceChildren();
      pin.remove();
      capsule.append(toggle);
      flyoutNode = undefined;
      position();
      return;
    }
    load();
    const node = flyout(model, selected);
    // The chain sits beside the flyout, inside the same panel. A repaint must
    // not steal focus from a column, so the active element is restored after
    // the flyout node is rebuilt.
    const active = doc?.activeElement as HTMLElement | null | undefined;
    const inside = active && cols.root.contains(active) ? active : undefined;
    flyoutNode = node as HTMLElement;
    panel.replaceChildren(node, cols.root);
    // 2.82: the surface row is re-decided on every paint — a narrow window
    // hides the flyout while a column stands, and the column's layer is kept.
    applyChain(cols.count());
    // The first ring is the playing track itself — never a genre guess.
    cols.setReference(model.trackName?.trim() ?? "");
    if (inside) inside.focus?.({ preventScroll: true });
    // 2.83: the header keeps the capsule's job (`Açık tut`) and one `…` menu;
    // the close caret now lives in the capsule only.
    const top = node.querySelector(".wtg-shelf-head") as HTMLElement | null;
    if (top) top.insertBefore(pin, top.children[1] ?? null);
    position();
    if (focused) keys.get(focused)?.focus();
  }

  toggle.addEventListener("click", () =>
    set(state === "collapsed" ? "open" : closeOne(state), true),
  );
  pin.addEventListener("click", () => {
    pinned = !pinned;
    if (pinned && state === "collapsed") state = "open";
    save();
    paint();
    pin.focus();
  });
  // A click outside the flyout closes it; the capsule is part of the overlay.
  const doc = typeof document === "undefined" ? undefined : document;
  /**
   * 2.82 — a press outside the overlay dismisses it: the surfaces fold to the
   * capsule and the chain stays, so the same track's next open brings the same
   * chain back. A press that moves is a drag (scrollbar, selection, swipe) and
   * never dismisses; `Açık tut` disables it; and while Spotify's own menu or
   * modal is drawn the press belongs to its backdrop, not to us.
   *
   * Escape is NOT here: every layer listens through `layer-stack`, which keeps
   * the release on an old focus bug out of the picture.
   */
  const OWN_LAYERS = new Set(["shelf", "columns"]);
  let press: { x: number; y: number; id: number } | undefined;
  const pressDown = (event: Event) => {
    press = undefined;
    if (state === "collapsed" || pinned) return;
    const pointer = event as PointerEvent;
    // A right or middle press opens a host menu; it is not a dismissal.
    if (typeof pointer.button === "number" && pointer.button > 0) return;
    const target = pointer.target as Node | null;
    if (target && root.contains(target)) return;
    // Decided at the press, not at the release: Spotify's own menu closes
    // itself on this very press, and by the release it is already gone — the
    // flyout must not read that as an empty stage. Our own popover, cover
    // menu and card are on the stack, so the top layer is not ours: they take
    // the press and the flyout stays.
    if (hostLayerOpen()) return;
    const top = topLayerId();
    if (top && !OWN_LAYERS.has(top)) return;
    press = {
      x: pointer.clientX ?? 0,
      y: pointer.clientY ?? 0,
      id: pointer.pointerId ?? 0,
    };
  };
  const pressUp = (event: Event) => {
    const held = press;
    press = undefined;
    if (!held || state === "collapsed" || pinned) return;
    const pointer = event as PointerEvent;
    if ((pointer.pointerId ?? 0) !== held.id) return;
    const moved = Math.max(
      Math.abs((pointer.clientX ?? 0) - held.x),
      Math.abs((pointer.clientY ?? 0) - held.y),
    );
    if (moved >= POINTER_SLOP) return;
    const target = pointer.target as Node | null;
    if (target && root.contains(target)) return;
    state = "collapsed";
    save();
    paint();
  };
  const CAPTURE = { capture: true };
  if (typeof doc?.addEventListener === "function") {
    // Capture: a Spotify handler that swallows the press lower in the tree
    // must not be able to hide it (2.82's live «stuck panel» defect).
    doc.addEventListener("pointerdown", pressDown, CAPTURE);
    doc.addEventListener("pointerup", pressUp, CAPTURE);
  }
  paint();
  const detachOutside = () => {
    doc?.removeEventListener?.("pointerdown", pressDown, CAPTURE);
    doc?.removeEventListener?.("pointerup", pressUp, CAPTURE);
  };

  const place = () => {
    const host = wanted ? document.querySelector(HOST) : null;
    if (!host) {
      root.remove();
      return;
    }
    if (root.parentElement !== doc?.body) {
      doc?.body?.append(root);
    }
    position();
  };

  return {
    root,
    row,
    place,
    detach: detachOutside,
    refresh: () => {
      position();
      paint();
    },
    /** Without genres there is nothing to shelve; the shell gets its row back. */
    show(visible: boolean) {
      wanted = visible;
      place();
    },
    setModel(next: ShelfModel) {
      if (model?.track !== next.track) {
        // The one decision the shelf makes about a track change: did it ask
        // for exactly this URI (2.62's `playIntent`: expected URI + operation
        // id, inside the window)? Only that is the shelf's own Play — the
        // level and the flyout stay. Anything else (a manual skip, another
        // device, a late answer) is not ours: an unpinned shelf closes, a
        // pinned one never does. The dead `startedAt` guess is gone.
        const own = resolvePlay(playIntent, next.track).verdict === "own";
        playIntent = undefined;
        // 2.77: a seed change the shelf itself asked for keeps the chain — the
        // column its click opened must survive the play it started. Only a
        // change made elsewhere (another device, a manual skip) invalidates the
        // rings, which described the old track.
        if (!own) cols.reset();
        if (model && !pinned && !own) {
          state = "collapsed";
          save();
        }
        // Either way the previous seed's rows no longer describe the new
        // track: the body is a skeleton until the new neighbors arrive.
        branch = undefined;
        detailOrigin = undefined;
        neighbors = undefined;
        fresh = false;
        loading = false;
        retrying = false;
        stopStall();
      }
      model = next;
      if (!next.genres.some(({ name }) => name === genre))
        genre = next.genres[0]?.name ?? "";
      paint();
    },
    select(name: string) {
      pickGenre(name);
    },
    deep: () => set("deep"),
  };
}

export type Shelf = ReturnType<typeof createShelf>;

/** Re-attach when Spotify rebuilds its shell; the shelf's own repaints are ignored. */
export function watchShelf(
  shelf: Pick<Shelf, "root" | "place">,
  syncCover: () => void,
  layout: () => void,
) {
  // The dock can change height without a window resize (Spotify's own bar
  // toggles); the overlay keeps its 8 px drop by watching the bar itself. The
  // main view is watched too: its left edge is the overlay's anchor, so a
  // library rail that collapses from 280 px to 72 px moves the flyout with it.
  let watched = new Set<Element>();
  let resizer: ResizeObserver | undefined;
  const anchors = () =>
    [BAR, MAIN, LIBRARY]
      .map((selector) => document.querySelector(selector))
      .filter((node): node is Element => node !== null);
  const track = () => {
    if (typeof ResizeObserver !== "function") return;
    const nodes = anchors();
    if (!nodes.length) return;
    if (
      nodes.length === watched.size &&
      nodes.every((node) => watched.has(node))
    )
      return;
    resizer ??= new ResizeObserver(() => shelf.place());
    for (const node of watched) resizer.unobserve(node);
    watched = new Set(nodes);
    for (const node of watched) resizer.observe(node);
  };
  const mutations = new MutationObserver((records) => {
    if (records.some(({ target }) => !shelf.root.contains(target))) {
      shelf.place();
      track();
      syncCover();
    }
  });
  mutations.observe(document.body, { childList: true, subtree: true });
  const resize = () => {
    shelf.place();
    layout();
  };
  window.addEventListener("resize", resize);
  shelf.place();
  track();
  syncCover();
  return () => {
    mutations.disconnect();
    resizer?.disconnect();
    watched = new Set();
    window.removeEventListener("resize", resize);
    shelf.root.remove();
  };
}
