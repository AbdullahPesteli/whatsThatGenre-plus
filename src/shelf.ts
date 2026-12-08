import {
  SHELF_PIN_KEY,
  SHELF_STATE_KEY,
  type KV,
  type Lang,
} from "./settings/store";

export type ShelfState = "collapsed" | "open" | "deep";
const LEVELS: ShelfState[] = ["collapsed", "open", "deep"];
// Spotify's shell grid: global nav, then library / main view / side panel.
const HOST = ".Root__top-container";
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
  queue?(uri: string): void;
};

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
  },
};

const line = (path: string, size = 14) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
const ICON = {
  down: line('<path d="M4 6l4 4 4-4"/>'),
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
  plus: line('<path d="M8 3v10M3 8h10"/>'),
  check: line('<path d="M3 8.5l3.5 3.5L13 4"/>', 12),
  play: '<svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M4 2.5v11l9-5.5z"/></svg>',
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
  const bar = el("div", "wtg-shelf-bar");
  const row = el("div", "main-trackInfo-genres") as HTMLDivElement;
  const toggle = button("wtg-shelf-ib wtg-shelf-toggle");
  const pin = button("wtg-shelf-ib wtg-shelf-pin");
  const panel = el("div", "wtg-shelf-panel");
  bar.append(row, toggle, pin);
  root.append(bar, panel);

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

  function head(label: string, count?: string) {
    const node = el("div", "wtg-shelf-col-h wtg-shelf-micro");
    node.append(el("span", "", label));
    if (count) node.append(el("span", "wtg-shelf-n", count));
    return node;
  }

  function openPanel(current: ShelfModel, selected: ShelfGenre) {
    const t = TEXT[current.lang];
    const wrap = el("div", "wtg-shelf-open");
    const info = el("div", "wtg-shelf-info");
    info.append(el("div", "wtg-shelf-title", selected.label));
    const note = selected.note ?? notes.get(selected.name);
    if (note) {
      const desc = el("div", "wtg-shelf-desc", note);
      desc.title = note;
      info.append(desc);
    } else if (current.describe && !asked.has(selected.name)) {
      asked.add(selected.name);
      void current.describe(selected.name).then((text) => {
        if (!text) return;
        notes.set(selected.name, text);
        paint();
      });
    }
    if (selected.source)
      info.append(
        el(
          "span",
          "wtg-shelf-src wtg-shelf-micro",
          `${t.source} · ${selected.source}`,
        ),
      );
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
    wrap.append(info, acts);
    if (!canDeep()) return wrap;
    // The row is reserved while neighbors load, so the page moves only once.
    const rows = listbox(
      "wtg-shelf-nbrs",
      t.nearest,
      (neighbors ?? []).slice(0, 3).map((track, index) =>
        trackRow(track, false, () => {
          picked = index;
          set("deep");
        }),
      ),
      0,
    );
    if (!fresh) rows.setAttribute("aria-busy", "true");
    wrap.append(rows);
    return wrap;
  }

  function deepPanel(current: ShelfModel) {
    const t = TEXT[current.lang];
    const wrap = el("div", "wtg-shelf-deep");
    const column = (...nodes: HTMLElement[]) => {
      const node = el("div", "wtg-shelf-col");
      node.append(...nodes);
      return node;
    };
    const at = current.genres.findIndex(({ name }) => name === genre);
    const genres = current.genres.map((entry) => {
      const item = button("wtg-shelf-g");
      item.title = entry.label;
      item.setAttribute("aria-selected", String(entry.name === genre));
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
    wrap.append(
      column(
        head(t.genres, String(genres.length)),
        listbox("wtg-shelf-gl", t.genres, genres, Math.max(at, 0)),
      ),
    );
    const rows = neighbors ?? [];
    picked = Math.min(picked, Math.max(rows.length - 1, 0));
    const list = listbox(
      "wtg-shelf-nl",
      t.neighbors,
      rows.map((track, index) =>
        trackRow(track, index === picked, () => {
          picked = index;
          paint();
        }),
      ),
      picked,
    );
    if (!fresh) list.setAttribute("aria-busy", "true");
    wrap.append(
      column(head(t.neighbors, rows.length ? String(rows.length) : ""), list),
    );
    const track = rows[picked];
    if (!track) return wrap;
    const detail = el("div", "wtg-shelf-det");
    const meta = el("div", "wtg-shelf-meta");
    const name = el("span", "wtg-shelf-sec", track.name);
    name.title = track.name;
    meta.append(name);
    if (track.artist) meta.append(el("span", "wtg-shelf-2nd", track.artist));
    if (track.duration !== undefined)
      meta.append(
        el("span", "wtg-shelf-2nd wtg-shelf-du", clock(track.duration)),
      );
    detail.append(
      current.cover(
        track.image,
        Array.from(track.name)[0] ?? "",
        "wtg-shelf-cov wtg-shelf-big",
      ),
      meta,
    );
    const { play, queue } = current;
    if (play || queue) {
      const acts = el("div", "wtg-shelf-acts");
      if (play)
        acts.append(
          action("play", "wtg-shelf-primary", ICON.play, t.play, () => {
            startedAt = Date.now();
            play(track.uri);
          }),
        );
      if (queue)
        acts.append(
          action("queue", "", ICON.plus, t.queue, () => queue(track.uri)),
        );
      detail.append(acts);
    }
    const side = column(head(t.detail, `${picked + 1}/${rows.length}`), detail);
    side.className += " wtg-shelf-detail";
    wrap.append(side);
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
    toggle.innerHTML = state === "collapsed" ? ICON.down : ICON.up;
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
      return;
    }
    load();
    panel.replaceChildren(
      state === "open" ? openPanel(model, selected) : deepPanel(model),
    );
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
  paint();

  const place = () => {
    const host = wanted ? document.querySelector(HOST) : null;
    if (!host) root.remove();
    else if (root.parentElement !== host)
      // Directly after the global nav, so Tab reaches it in visual order.
      host.insertBefore(
        root,
        host.querySelector(".Root__globalNav")?.nextElementSibling ?? null,
      );
  };

  return {
    root,
    row,
    place,
    refresh: paint,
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
  const mutations = new MutationObserver((records) => {
    if (records.some(({ target }) => !shelf.root.contains(target))) {
      shelf.place();
      syncCover();
    }
  });
  mutations.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("resize", layout);
  shelf.place();
  syncCover();
  return () => {
    mutations.disconnect();
    window.removeEventListener("resize", layout);
    shelf.root.remove();
  };
}
