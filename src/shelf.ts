import {
  SHELF_PIN_KEY,
  SHELF_STATE_KEY,
  type KV,
  type Lang,
} from "./settings/store";

export type ShelfState = "collapsed" | "open" | "deep";
const LEVELS: ShelfState[] = ["collapsed", "open", "deep"];
// The overlay is only attached while Spotify's own shell is on the page.
const HOST = ".Root__top-container";
// The playback bar is the anchor: the flyout opens upward from its top edge.
const BAR = '.Root__now-playing-bar, [data-testid="now-playing-bar"], footer';
// Gap between the anchored overlay and the playback bar, and between the
// capsule and the flyout above it. px.
export const SHELF_DROP = 8;
export const SHELF_INSET = 16;
// Layers that own Escape above the shelf: the modal shell (Spotify's
// `generic-modal`, or any dialog) first, then the +N popover. While one of
// them is open the shelf must not react, or a single press closes both.
const ABOVE = [
  "generic-modal",
  ".generic-modal",
  "[role=dialog]",
  "[aria-modal=true]",
  ".genre-more-popover",
];
const layerAbove = () =>
  typeof document !== "undefined" &&
  ABOVE.some((selector) => document.querySelector(selector) !== null);

export type ShelfGenre = {
  name: string;
  label: string;
  note?: string;
  source?: string;
  count?: number;
  explore(): void;
};
export type ShelfTrack = {
  uri: string;
  name: string;
  artist?: string;
  image?: string;
  duration?: number;
};
export type ShelfModel = {
  lang: Lang;
  track: string;
  genres: ShelfGenre[];
  cover(image: string | undefined, fallback: string, css: string): HTMLElement;
  describe?(genre: string): Promise<string | undefined>;
  neighbors?(): Promise<ShelfTrack[]>;
  radio?(): void;
  playing?(): string | undefined;
  play?(uri: string): void;
};

// Neighbour rows: four in the compact flyout, five in the wide one — both from
// the same catalog lookup, never invented.
export const OPEN_ROWS = 4;
export const DEEP_ROWS = 5;

const TEXT = {
  en: {
    open: "Open shelf",
    close: "Close one level",
    pin: "Keep open",
    source: "Source",
    radio: "Radio",
    neighbors: "Neighbors",
    explore: "Explore",
    nearest: "Nearest neighbors",
    genres: "Genres",
    observed: "Observed tracks in memory",
    detail: "Detail",
    play: "Play",
    queue: "Add to queue",
    all: "Open all",
  },
  tr: {
    open: "Rafı aç",
    close: "Bir kademe kapat",
    pin: "Açık tut",
    source: "Kaynak",
    radio: "Radyo",
    neighbors: "Komşular",
    explore: "Keşfet",
    nearest: "En yakın komşular",
    genres: "Türler",
    observed: "Hafızada gözlenen parça sayısı",
    detail: "Detay",
    play: "Çal",
    queue: "Sıraya ekle",
    all: "Tümünü aç",
  },
};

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
  check: line('<path d="M3 8.5l3.5 3.5L13 4"/>', 12),
};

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

export function createShelf(storage: () => KV | undefined) {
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
  let picked = 0;
  let neighbors: ShelfTrack[] | undefined;
  let fresh = false;
  let loading = false;
  let startedAt = 0;
  let wanted = false;
  const notes = new Map<string, string>();
  const asked = new Set<string>();
  let keys = new Map<string, HTMLElement>();

  const save = () => {
    try {
      storage()?.setItem(SHELF_STATE_KEY, state);
      storage()?.setItem(SHELF_PIN_KEY, pinned ? "1" : "0");
    } catch {} // The level still applies for this session.
  };
  const canDeep = () =>
    Boolean(model?.neighbors) && !(fresh && !neighbors?.length);
  const set = (next: ShelfState, focusToggle = false) => {
    state = next === "deep" && !canDeep() ? "open" : next;
    if (state === "collapsed") pinned = false;
    save();
    paint();
    if (focusToggle) toggle.focus();
  };

  /** Anchor the overlay to the bar's top edge; grow upward from there. */
  const position = () => {
    const viewport =
      typeof window === "undefined"
        ? 0
        : ((window as unknown as { innerHeight?: number }).innerHeight ?? 0);
    const bar = barBox();
    root.dataset.dock = bar ? "bar" : "fallback";
    const style = (root as unknown as HTMLElement).style;
    if (style) style.bottom = `${shelfBottom(bar, viewport)}px`;
  };

  function load() {
    const current = model;
    if (!current?.neighbors || fresh || loading) return;
    loading = true;
    void current.neighbors().then((rows) => {
      if (model?.track !== current.track) return;
      loading = false;
      fresh = true;
      neighbors = rows;
      // No neighbors for this track: show the open level, keep the saved one.
      if (!rows.length && state === "deep") state = "open";
      paint();
    });
  }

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

  /** A neighbor row: 28 px cover, name, artist, duration — only real fields. */
  function trackRow(track: ShelfTrack, selected: boolean, pick: () => void) {
    const item = button("wtg-shelf-row");
    item.title = track.name;
    item.setAttribute("aria-selected", String(selected));
    if (model!.playing?.() === track.uri)
      item.setAttribute("aria-current", "true");
    const text = el("span", "wtg-shelf-tx");
    text.append(el("b", "", track.name));
    if (track.artist) text.append(el("span", "", track.artist));
    item.append(
      model!.cover(
        track.image,
        Array.from(track.name)[0] ?? "",
        "wtg-shelf-cov",
      ),
      text,
    );
    if (track.duration !== undefined)
      item.append(el("span", "wtg-shelf-du", clock(track.duration)));
    item.addEventListener("click", pick);
    keys.set(`n:${track.uri}`, item);
    return item;
  }

  /** "Tümünü aç →" — the genre card this flyout summarizes. */
  function foot(selected: ShelfGenre) {
    const t = TEXT[model?.lang ?? "en"];
    const strip = el("div", "wtg-shelf-foot");
    const more = button("wtg-shelf-more");
    more.append(el("span", "wtg-shelf-lbl", t.all), glyph(ICON.arrow));
    more.title = t.all;
    more.setAttribute("aria-label", `${t.all}: ${selected.label}`);
    more.addEventListener("click", selected.explore);
    strip.append(more);
    keys.set("more", more);
    return strip;
  }

  const rule = () => el("div", "wtg-shelf-rule");
  const head = (label: string, count?: string) => {
    const node = el("div", "wtg-shelf-col-h wtg-shelf-micro");
    node.append(el("span", "", label));
    if (count) node.append(el("span", "wtg-shelf-n", count));
    return node;
  };
  /** The flyout header: genre name on the left, keep-open and close on the right. */
  const titleRow = (label: string) => {
    const node = el("div", "wtg-shelf-head");
    const title = el("div", "wtg-shelf-title", label);
    title.title = label;
    node.append(title);
    return node;
  };

  function action(
    key: string,
    css: string,
    icon: string,
    label: string,
    run: () => void,
    iconLast = false,
  ) {
    const item = button(`wtg-shelf-btn ${css}`);
    const parts = [glyph(icon), el("span", "wtg-shelf-lbl", label)];
    item.append(...(iconLast ? parts.reverse() : parts));
    item.title = label;
    item.addEventListener("click", run);
    keys.set(key, item);
    return item;
  }

  /** 2 lines of real description, fetched once per genre. */
  function describe(
    current: ShelfModel,
    selected: ShelfGenre,
    into: HTMLElement,
  ) {
    const note = selected.note ?? notes.get(selected.name);
    if (note) {
      const desc = el("div", "wtg-shelf-desc", note);
      desc.title = note;
      into.append(desc);
      return;
    }
    if (!current.describe || asked.has(selected.name)) return;
    asked.add(selected.name);
    void current.describe(selected.name).then((text) => {
      if (!text) return;
      notes.set(selected.name, text);
      paint();
    });
  }

  /** S2 — compact flyout above the capsule. */
  function openPanel(current: ShelfModel, selected: ShelfGenre) {
    const t = TEXT[current.lang];
    const wrap = el("div", "wtg-shelf-open");
    wrap.append(titleRow(selected.label));
    describe(current, selected, wrap);
    wrap.append(rule());
    const acts = el("div", "wtg-shelf-acts");
    if (current.radio)
      acts.append(action("radio", "", ICON.radio, t.radio, current.radio));
    if (canDeep())
      acts.append(
        action("deep", "", ICON.neighbors, t.neighbors, () => set("deep")),
      );
    acts.append(
      action(
        "explore",
        "wtg-shelf-explore",
        ICON.arrow,
        t.explore,
        selected.explore,
        true,
      ),
    );
    wrap.append(acts, rule());
    if (canDeep()) {
      const rows = (neighbors ?? []).slice(0, OPEN_ROWS);
      const list = listbox(
        "wtg-shelf-nbrs",
        t.nearest,
        rows.map((track) =>
          trackRow(track, false, () => {
            picked = 0;
            current.play?.(track.uri);
          }),
        ),
        0,
      );
      if (!fresh) list.setAttribute("aria-busy", "true");
      wrap.append(list);
    }
    wrap.append(foot(selected));
    return wrap;
  }

  /** S3 — the same flyout grown to the right: genres left, neighbors right. */
  function deepPanel(current: ShelfModel) {
    const t = TEXT[current.lang];
    const wrap = el("div", "wtg-shelf-deep");
    const at = Math.max(
      current.genres.findIndex(({ name }) => name === genre),
      0,
    );
    const selected = current.genres[at];
    wrap.append(titleRow(selected?.label ?? ""));
    const left = el("div", "wtg-shelf-col wtg-shelf-genres");
    const options = current.genres.map((entry) => {
      const item = button("wtg-shelf-g");
      item.title = entry.label;
      item.setAttribute("aria-selected", String(entry.name === selected?.name));
      item.append(
        glyph(ICON.check, "wtg-shelf-ck"),
        el("span", "wtg-shelf-g-name", entry.label),
      );
      if (entry.count !== undefined) {
        const count = el(
          "span",
          "wtg-shelf-c",
          new Intl.NumberFormat(current.lang).format(entry.count),
        );
        count.title = t.observed;
        item.append(count);
      }
      item.addEventListener("click", () => {
        genre = entry.name;
        paint();
      });
      keys.set(`g:${entry.name}`, item);
      return item;
    });
    left.append(
      head(t.genres, String(options.length)),
      listbox("wtg-shelf-gl", t.genres, options, at),
    );
    const right = el("div", "wtg-shelf-col wtg-shelf-detail");
    if (selected) {
      describe(current, selected, right);
      right.append(rule());
    }
    const rows = (neighbors ?? []).slice(0, DEEP_ROWS);
    picked = Math.min(picked, Math.max(rows.length - 1, 0));
    const list = listbox(
      "wtg-shelf-nl",
      t.neighbors,
      rows.map((track, index) =>
        trackRow(track, index === picked, () => {
          picked = index;
          current.play?.(track.uri);
        }),
      ),
      picked,
    );
    if (!fresh) list.setAttribute("aria-busy", "true");
    right.append(list);
    if (selected) right.append(foot(selected));
    wrap.append(left, right);
    return wrap;
  }

  function paint() {
    const t = TEXT[model?.lang ?? "en"];
    root.dataset.state = state;
    root.dataset.pinned = String(pinned);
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
      position();
      return;
    }
    load();
    const node =
      state === "open" ? openPanel(model, selected) : deepPanel(model);
    panel.replaceChildren(node);
    const top = node.querySelector(".wtg-shelf-head") as HTMLElement | null;
    if (top) top.append(pin, toggle);
    position();
    if (focused) keys.get(focused)?.focus();
  }

  root.addEventListener("keydown", (event) => {
    if ((event as KeyboardEvent).key !== "Escape" || state === "collapsed")
      return;
    // A modal or the +N popover owns Escape while it is open (modal > popover
    // > shelf); the shelf keeps its level and lets the event through.
    if (layerAbove()) return;
    event.preventDefault();
    event.stopPropagation();
    set(closeOne(state), true);
  });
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
  const outside = (event: Event) => {
    if (state === "collapsed") return;
    const target = event.target as Node | null;
    if (target && root.contains(target)) return;
    if (layerAbove()) return;
    state = "collapsed";
    pinned = false;
    save();
    paint();
  };
  if (typeof doc?.addEventListener === "function")
    doc.addEventListener("pointerdown", outside);
  paint();
  const detachOutside = () =>
    doc?.removeEventListener?.("pointerdown", outside);

  const place = () => {
    const host = wanted ? document.querySelector(HOST) : null;
    if (!host) {
      root.remove();
      return;
    }
    if (root.parentElement !== doc?.body) doc?.body?.append(root);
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
        // An unpinned shelf closes for a new track. A track started from the
        // shelf keeps the level and the list it was picked from.
        // Only a change that follows the shelf's own Play counts as its own.
        const stay = Date.now() - startedAt < 5000;
        startedAt = 0;
        if (model && !pinned && !stay) {
          state = "collapsed";
          save();
        }
        if (!stay) {
          picked = 0;
          neighbors = undefined;
          fresh = false;
        }
        loading = false;
      }
      model = next;
      if (!next.genres.some(({ name }) => name === genre))
        genre = next.genres[0]?.name ?? "";
      // A track without neighbors shows the open level; the saved one stays.
      if (state === "deep" && !canDeep()) state = "open";
      paint();
    },
    select(name: string) {
      genre = name;
      set(state === "collapsed" ? "open" : state);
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
  // toggles); the overlay keeps its 8 px drop by watching the bar itself.
  let watched: Element | undefined;
  let resizer: ResizeObserver | undefined;
  const track = () => {
    if (typeof ResizeObserver !== "function") return;
    const bar = document.querySelector(BAR);
    if (!bar || bar === watched) return;
    resizer ??= new ResizeObserver(() => shelf.place());
    if (watched) resizer.unobserve(watched);
    watched = bar;
    resizer.observe(bar);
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
    watched = undefined;
    window.removeEventListener("resize", resize);
    shelf.root.remove();
  };
}
