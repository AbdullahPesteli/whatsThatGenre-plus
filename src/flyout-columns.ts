/**
 * 2.74 — the flyout's child columns and the suggestion chain.
 *
 * The flyout is the chain's left column: 360 px (560 px at S3), anchored to the
 * main view. Picking an item grows a 300 px column to its right — Windows Start
 * / Apple Finder column view, never a new window and never a modal. Up to three
 * columns are visible at once (360 + 300 + 300); the fourth click folds the
 * oldest child column into the breadcrumb, and a narrow window shows fewer
 * columns while the chain itself stays intact.
 *
 * Every field is drawn only when the host supplied it: a column never invents a
 * duration, a genre or a neighbour row.
 */
import type { Lang } from "./settings/store";
import { pushLayer } from "./layer-stack";

export type ColumnTrack = {
  uri: string;
  name: string;
  artist?: string;
  /** The artist's own Spotify id, so the name can grow an artist column. */
  artistId?: string;
  image?: string;
  duration?: number;
  /** The row's own attribution («aynı albüm», «benzer sanatçı»); never a claim. */
  reason?: string;
  /** The genres this row shares with the seed — drawn as «Ortak» when given. */
  genres?: string[];
};

export type ColumnArtist = { id: string; name: string; image?: string };
export type ColumnGenre = { name: string; label: string };

export type ArtistView = {
  artist: ColumnArtist;
  genres?: ColumnGenre[];
  topTracks?: ColumnTrack[];
  similar?: ColumnArtist[];
};

export type GenreView = {
  /** Two lines, the same definition the genre card opens with. */
  description?: string;
  /** Representative artists, not invented tracks: whatever the source had. */
  artists?: ColumnArtist[];
  tracks?: ColumnTrack[];
  related?: ColumnGenre[];
  /**
   * 2.88 — which list the artists are. A row that never found the seed's own
   * fine genre draws the bucket's list and says so («Genel liste» /
   * «General list») instead of posing as the track's family.
   */
  sourceNote?: string;
};

export type ColumnsSource = {
  lang: Lang;
  cover(image: string | undefined, fallback: string, css: string): HTMLElement;
  /** The playing track, so the chain's first ring can open its own column. */
  playing?: ColumnTrack;
  artist?(id: string, name: string): Promise<ArtistView | undefined>;
  genre?(name: string, label: string): Promise<GenreView | undefined>;
  /** «Buradan devam et»: that track's own neighbours, without changing play. */
  reference?(track: ColumnTrack): Promise<ColumnTrack[]>;
  /** 2.83: a genre chip turns the flyout to that genre (the loop closes). */
  onGenre?(genre: ColumnGenre): void;
  play?(uri: string): void;
  queue?(uri: string): void;
  radio?(uri: string): void;
  profile?(artist: ColumnArtist): void;
  card?(name: string, label: string): void;
};

/** Column widths. The flyout is 340 px at every level (2.83, SPEC §2). */
export const FLYOUT_WIDTH = 340;
export const DEEP_WIDTH = 340;
export const COLUMN_WIDTH = 280;
/** 2.82: a narrow window trims the column to 280 so the row still fits. */
export const NARROW_COLUMN_WIDTH = 280;
/** Three columns on screen: the flyout plus two children. */
export const VISIBLE_COLUMNS = 3;
/**
 * 2.82 — the surfaces are sized by the window, not by the click: below 760 px
 * only one surface stands at a time (opening a column replaces the flyout, and
 * the chain's back ring brings the flyout back), from 760 to 1059 the flyout
 * keeps one column beside it, and at 1060 and up two. Never more than three.
 */
export const NARROW_WIDTH = 760;
export const WIDE_WIDTH = 1060;
/** The chain keeps ten rings — 2.66's «10 steps back» budget, reused. */
export const MAX_CHAIN = 10;
/** Long enough to be seen, short enough never to be waited on. */
export const COLUMN_ANIM_MS = 160;

const TEXT = {
  en: {
    chain: "Suggestion chain",
    back: "Back",
    play: "Play",
    queue: "Add to queue",
    radio: "Track radio",
    resume: "Continue from here",
    profile: "Open profile",
    card: "Genre card",
    top: "Top tracks",
    similar: "Nearby artists",
    genres: "Genres",
    artists: "Representative artists",
    related: "Related genres",
    tracks: "Tracks",
    neighbors: "Nearby tracks",
    loading: "Loading…",
    empty: "Nothing to show here",
    retry: "Try again",
    track: "Track",
    artist: "Artist",
    genre: "Genre",
    more: "More",
    shared: "Shared",
    // 2.86: the artist column lists the artist's *popular tracks* (view.topTracks),
    // never the reader's own history — the label says what the data is.
    popular: "Popular",
  },
  tr: {
    chain: "Öneri zinciri",
    back: "Geri",
    play: "Çal",
    queue: "Sıraya ekle",
    radio: "Parça radyosu",
    resume: "Buradan devam et",
    profile: "Profile git",
    card: "Tür kartı",
    top: "En çok dinlenen",
    similar: "Yakın sanatçılar",
    genres: "Türler",
    artists: "Temsilci sanatçılar",
    related: "İlgili türler",
    tracks: "Parçalar",
    neighbors: "Yakın parçalar",
    loading: "Yükleniyor…",
    empty: "Burada gösterilecek bir şey yok",
    retry: "Yeniden dene",
    track: "Parça",
    artist: "Sanatçı",
    genre: "Tür",
    more: "Daha fazla",
    shared: "Ortak",
    popular: "Popüler",
  },
} as const;

type Text = (typeof TEXT)["en"] | (typeof TEXT)["tr"];

const ARROW = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3L4 8l5 5"/></svg>`;
const RIGHT = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10M9 4l4 4-4 4"/></svg>`;
const DOTS = `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="3.2" cy="8" r="1.1"/><circle cx="8" cy="8" r="1.1"/><circle cx="12.8" cy="8" r="1.1"/></svg>`;

const clock = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

type Stage = "idle" | "loading" | "ready" | "empty" | "error";

type Column =
  | { kind: "track"; key: string; track: ColumnTrack; showFullPath?: boolean }
  | {
      kind: "artist";
      key: string;
      artist: ColumnArtist;
      stage: Stage;
      view?: ArtistView;
    }
  | {
      kind: "genre";
      key: string;
      genre: ColumnGenre;
      stage: Stage;
      view?: GenreView;
    }
  | {
      kind: "reference";
      key: string;
      track: ColumnTrack;
      stage: Stage;
      rows: ColumnTrack[];
    };

export type Columns = ReturnType<typeof createColumns>;

/**
 * 2.78: Spotify serves one asset at a few fixed sizes and the hash's first 16
 * hex digits name the size. A 56 px avatar was asking for the 640 px file (a
 * 64 KB download for a circle). Measured on the CDN: album
 * `ab67616d0000b273` (640 px) also exists as `ab67616d00001e02` (300 px) and
 * `ab67616d00004851` (64 px); artist `ab6761610000e5eb` (640 px) also exists as
 * `ab6761610000f178` (320 px). Anything else is left exactly as the host sent.
 */
const SMALLER_SPOTIFY_IMAGE: Record<string, string> = {
  ab67616d0000b273: "ab67616d00001e02",
  ab6761610000e5eb: "ab6761610000f178",
};

export function columnImage(image: string): string {
  const match = /^https:\/\/i\.scdn\.co\/image\/([\da-f]{16})([\da-f]+)$/i.exec(
    image,
  );
  if (!match) return image;
  const smaller = SMALLER_SPOTIFY_IMAGE[match[1].toLowerCase()];
  if (!smaller) return image;
  return `https://i.scdn.co/image/${smaller}${match[2]}`;
}

export function createColumns(
  getSource: () => ColumnsSource | undefined,
  /** Fires after every render: how many columns stand (0 = chain empty). */
  onChange?: (count: number) => void,
) {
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

  const root = el("div", "wtg-shelf-cols") as HTMLDivElement;
  const chain = el("div", "wtg-cols-chain") as HTMLDivElement;
  const body = el("div", "wtg-cols-body") as HTMLDivElement;
  root.append(chain, body);

  const text = (): Text => TEXT[getSource()?.lang ?? "en"];
  let columns: Column[] = [];
  /** The playing track's name: the chain's first ring. */
  let reference = "";
  /** Width the shelf may occupy and the flyout's own width. */
  let available = 0;
  let flyout = FLYOUT_WIDTH;
  /** 2.82: the window's own width (the main view's). 0 = not measured yet. */
  let width = 0;
  let asked = 0;
  /** Set once `createColumns` returned, so `onChange` never runs too early. */
  let live = false;

  const key = (kind: string, id: string) => `${kind}:${id}`;
  /** How many surfaces may stand side by side. */
  const surfaceCap = () => {
    if (width <= 0) return VISIBLE_COLUMNS - 1;
    if (width < NARROW_WIDTH) return 0;
    if (width < WIDE_WIDTH) return 1;
    return VISIBLE_COLUMNS - 1;
  };
  /**
   * Visible child columns: the window's budget, then what actually fits in the
   * room the shelf has. Never negative, never more than two, and never a
   * horizontal overflow: the flyout plus the columns it shows must fit.
   */
  const foldLimit = () => {
    const room = available > 0 ? available : flyout + COLUMN_WIDTH * 2;
    const fit = Math.floor((room - flyout) / COLUMN_WIDTH);
    return Math.max(0, Math.min(surfaceCap(), fit));
  };
  const narrow = () => width > 0 && width < NARROW_WIDTH;

  const rule = () => el("div", "wtg-cols-rule");
  /** The column's own label: one word, 11/16, sentence case (SPEC §6). */
  const head = (label: string) => {
    const node = el("div", "wtg-cols-head");
    node.append(el("span", "wtg-cols-kind", label));
    return node;
  };
  /**
   * 2.77: exactly one separator between two rings, and it is decoration: a
   * reader hears «Feather, Hip-Hop/Rap», not «Feather › › › Hip-Hop/Rap».
   */
  const separator = () => {
    const node = el("span", "wtg-crumb-sep", "›");
    node.setAttribute("aria-hidden", "true");
    return node;
  };
  const section = (label: string) => {
    const node = el("div", "wtg-cols-sec");
    node.append(el("span", "", label));
    return node;
  };
  const line = (label: string, css = "wtg-cols-none") => el("div", css, label);

  /**
   * 2.78: a column's art. The image fills its own box (the stylesheet pins it to
   * the container). 2.83 (Jack 6): no letter avatar — with no image the box is a
   * neutral square, not a guess at the name.
   */
  const art = (image: string | undefined, _fallback: string, css: string) => {
    const box = el("div", `${css} wtg-col-art`);
    box.setAttribute("aria-hidden", "true");
    if (image) {
      const img = document.createElement("img");
      img.className = "wtg-col-img";
      img.alt = "";
      img.draggable = false;
      img.addEventListener("error", () => img.remove(), { once: true });
      img.src = columnImage(image);
      box.append(img);
    }
    return box;
  };

  /** A row: 28–30 px, one line of truth, an optional second line. */
  const row = (
    label: string,
    second: string | undefined,
    tail: string | undefined,
    run: () => void,
  ) => {
    const item = button("wtg-col-row");
    item.title = label;
    const box = el("span", "wtg-col-tx");
    box.append(el("b", "wtg-col-name", label));
    if (second) box.append(el("span", "wtg-col-sub", second));
    item.append(box);
    if (tail) item.append(el("span", "wtg-col-tail", tail));
    item.addEventListener("click", run);
    return item;
  };

  const artRow = (name: string, image: string | undefined, run: () => void) => {
    const src = getSource();
    const item = button("wtg-col-row wtg-col-person");
    item.title = name;
    const avatar = src
      ? art(image, Array.from(name)[0] ?? "", "wtg-col-avatar")
      : el("span", "wtg-col-avatar");
    item.append(avatar, el("span", "wtg-col-name", name));
    item.addEventListener("click", run);
    return item;
  };

  const chip = (label: string, run: () => void) => {
    const item = button("wtg-col-chip");
    item.textContent = label;
    item.title = label;
    item.addEventListener("click", run);
    return item;
  };

  /** One action: drawn only when the host can actually run it. */
  const action = (label: string, run: () => void, css = "") => {
    const item = button(`wtg-col-btn ${css}`.trim());
    item.append(el("span", "wtg-col-lbl", label));
    item.title = label;
    item.addEventListener("click", run);
    return item;
  };

  function openArtist(artist: ColumnArtist) {
    const at = columns.findIndex((col) => col.key === key("a", artist.id));
    if (at >= 0) return depth(at + 1);
    const column: Column = {
      kind: "artist",
      key: key("a", artist.id),
      artist,
      stage: "idle",
    };
    push(column);
    void fill(column);
  }

  function openGenre(genre: ColumnGenre) {
    const at = columns.findIndex((col) => col.key === key("g", genre.name));
    if (at >= 0) return depth(at + 1);
    const column: Column = {
      kind: "genre",
      key: key("g", genre.name),
      genre,
      stage: "idle",
    };
    push(column);
    void fill(column);
  }

  function openTrack(track: ColumnTrack, showFullPath = false) {
    push({ kind: "track", key: key("t", track.uri), track, showFullPath });
  }

  /** «Buradan devam et»: this track becomes the reference — play untouched. */
  function openReference(track: ColumnTrack) {
    const column: Column = {
      kind: "reference",
      key: key("r", track.uri),
      track,
      stage: "idle",
      rows: [],
    };
    push(column);
    void fill(column);
  }

  function push(column: Column) {
    columns = [...columns, column];
    if (columns.length > MAX_CHAIN) columns = columns.slice(-MAX_CHAIN);
    render();
    focusLast();
  }

  async function fill(column: Column) {
    const src = getSource();
    const token = ++asked;
    if (column.kind === "artist") {
      if (!src?.artist) {
        column.stage = "empty";
        return render();
      }
      column.stage = "loading";
      render();
      try {
        const view = await src.artist(column.artist.id, column.artist.name);
        if (token !== asked || !columns.includes(column)) return;
        column.view = view;
        column.stage = view ? "ready" : "empty";
      } catch {
        if (token !== asked || !columns.includes(column)) return;
        column.stage = "error";
      }
      render();
      return;
    }
    if (column.kind === "genre") {
      if (!src?.genre) {
        column.stage = "empty";
        return render();
      }
      column.stage = "loading";
      render();
      try {
        const view = await src.genre(column.genre.name, column.genre.label);
        if (token !== asked || !columns.includes(column)) return;
        column.view = view;
        column.stage = view ? "ready" : "empty";
      } catch {
        if (token !== asked || !columns.includes(column)) return;
        column.stage = "error";
      }
      render();
      return;
    }
    if (column.kind === "reference") {
      if (!src?.reference) {
        column.stage = "empty";
        return render();
      }
      column.stage = "loading";
      render();
      try {
        const rows = await src.reference(column.track);
        if (token !== asked || !columns.includes(column)) return;
        column.rows = Array.isArray(rows) ? rows : [];
        column.stage = column.rows.length ? "ready" : "empty";
      } catch {
        if (token !== asked || !columns.includes(column)) return;
        column.stage = "error";
      }
      render();
    }
  }

  function stateLine(
    column: Extract<Column, { stage: Stage }>,
    run: () => void,
  ) {
    const t = text();
    if (column.stage === "loading")
      return el("div", "wtg-cols-none wtg-cols-busy", t.loading);
    if (column.stage === "error") {
      const box = el("div", "wtg-cols-none");
      box.append(el("span", "", `${t.empty} · `));
      const again = button("wtg-col-retry");
      again.textContent = t.retry;
      again.addEventListener("click", run);
      box.append(again);
      return box;
    }
    return line(t.empty);
  }

  /**
   * 2.83 — the column's `…`: every secondary action of 2.82's button grid, still
   * labelled, still doing the same job. The column keeps ONE primary (`Çal`).
   */
  const moreMenu = (
    label: string,
    items: Array<{ label: string; run: () => void }>,
  ) => {
    const wrap = el("div", "wtg-col-menuwrap");
    const trigger = button("wtg-col-more");
    trigger.title = label;
    trigger.setAttribute("aria-label", label);
    trigger.setAttribute("aria-haspopup", "menu");
    trigger.setAttribute("aria-expanded", "false");
    trigger.innerHTML = DOTS;
    const menu = el("div", "wtg-col-menu");
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", label);
    menu.hidden = true;
    const close = () => {
      if (menu.hidden) return;
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      release?.();
      release = undefined;
    };
    let release: (() => void) | undefined;
    for (const entry of items) {
      const node = button("wtg-col-mi");
      node.append(el("span", "wtg-col-lbl", entry.label));
      node.title = entry.label;
      node.setAttribute("role", "menuitem");
      node.addEventListener("click", (event) => {
        (event as MouseEvent).stopPropagation?.();
        close();
        entry.run();
      });
      menu.append(node);
    }
    trigger.addEventListener("click", (event) => {
      (event as MouseEvent).stopPropagation?.();
      if (!menu.hidden) return close();
      menu.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
      release = pushLayer("col-menu", close);
      (menu.children[0] as HTMLElement | undefined)?.focus?.();
    });
    wrap.append(trigger, menu);
    return wrap;
  };

  function trackColumn(column: Extract<Column, { kind: "track" }>) {
    const t = text();
    const src = getSource();
    const { track } = column;
    const wrap = el("div", "wtg-col");
    wrap.dataset.kind = "track";
    wrap.append(head(t.track));
    const big = el("div", "wtg-col-lead");
    if (src) big.append(art(track.image, "", "wtg-col-cover"));
    const meta = el("div", "wtg-col-meta");
    meta.append(el("div", "wtg-col-h", track.name));
    if (track.artist) {
      if (track.artistId)
        meta.append(
          (() => {
            const link = button("wtg-col-link");
            link.textContent = track.artist!;
            link.title = track.artist!;
            link.addEventListener("click", () =>
              openArtist({
                id: track.artistId!,
                name: track.artist!,
              }),
            );
            return link;
          })(),
        );
      else meta.append(el("div", "wtg-col-sub", track.artist));
    }
    big.append(meta);
    wrap.append(big);
    if (track.reason) wrap.append(el("div", "wtg-col-reason", track.reason));
    // One primary (`Çal`), and one `…` for everything else the host can do.
    const acts = el("div", "wtg-col-acts");
    if (src?.play)
      acts.append(
        action(t.play, () => src.play?.(track.uri), "wtg-col-primary"),
      );
    const extras: Array<{ label: string; run: () => void }> = [];
    if (src?.queue)
      extras.push({ label: t.queue, run: () => src.queue?.(track.uri) });
    if (src?.radio)
      extras.push({ label: t.radio, run: () => src.radio?.(track.uri) });
    if (src?.reference)
      extras.push({ label: t.resume, run: () => openReference(track) });
    if (extras.length) acts.append(moreMenu(t.more, extras));
    if (acts.children.length) wrap.append(acts);
    // 2.83 — «Ortak»: the genres this row shares, drawn only when the host sent
    // them. No genres, no heading: the column never guesses one.
    const genres = track.genres ?? [];
    if (genres.length) {
      wrap.append(section(t.shared));
      const chips = el("div", "wtg-col-chips");
      for (const label of genres)
        chips.append(chip(label, () => openGenre({ name: label, label })));
      wrap.append(chips);
    }
    return wrap;
  }

  function artistColumn(column: Extract<Column, { kind: "artist" }>) {
    const t = text();
    const src = getSource();
    const wrap = el("div", "wtg-col");
    wrap.dataset.kind = "artist";
    const name = column.view?.artist.name ?? column.artist.name;
    wrap.append(head(t.artist));
    wrap.append(el("div", "wtg-col-title", name));
    if (column.stage !== "ready")
      wrap.append(stateLine(column, () => void fill(column)));
    else {
      const view = column.view!;
      const top = view.topTracks ?? [];
      if (top.length) {
        wrap.append(section(t.popular));
        top.slice(0, 4).forEach((track) => {
          const item = row(track.name, undefined, undefined, () =>
            openTrack(track),
          );
          item.className = "wtg-col-row wtg-col-hist";
          wrap.append(item);
        });
      }
      const genres = view.genres ?? [];
      if (genres.length) {
        wrap.append(section(t.genres));
        const chips = el("div", "wtg-col-chips");
        genres.forEach((entry) =>
          chips.append(
            chip(entry.label, () => {
              // 2.83 (SPEC §1): the chip turns the flyout to that genre and the
              // loop closes — never a dead chip. Without a shelf (standalone
              // columns) it still grows the genre's own column.
              const now = getSource();
              if (now?.onGenre) now.onGenre(entry);
              else openGenre(entry);
            }),
          ),
        );
        wrap.append(chips);
      }
    }
    return wrap;
  }

  function genreColumn(column: Extract<Column, { kind: "genre" }>) {
    const t = text();
    const src = getSource();
    const { genre } = column;
    const wrap = el("div", "wtg-col");
    wrap.dataset.kind = "genre";
    wrap.append(head(t.genre));
    if (column.stage !== "ready")
      wrap.append(stateLine(column, () => void fill(column)));
    else {
      const view = column.view ?? {};
      const description = view.description?.split("\n")[0];
      if (description) wrap.append(el("div", "wtg-col-desc", description));
      const tracks = view.tracks ?? [];
      if (tracks.length) {
        wrap.append(rule(), section(t.tracks));
        tracks
          .slice(0, 5)
          .forEach((track) =>
            wrap.append(
              row(
                track.name,
                track.artist,
                track.duration !== undefined
                  ? clock(track.duration)
                  : undefined,
                () => openTrack(track),
              ),
            ),
          );
      }
      const artists = view.artists ?? [];
      if (artists.length) {
        // 2.88: a bucket fallback names itself («Genel liste») — the heading is
        // the honest label the row was given, never a strength it does not have.
        wrap.append(rule(), section(view.sourceNote ?? t.artists));
        artists
          .slice(0, 5)
          .forEach((artist) =>
            wrap.append(
              artRow(artist.name, artist.image, () => openArtist(artist)),
            ),
          );
      }
      const related = view.related ?? [];
      if (related.length) {
        wrap.append(rule(), section(t.related));
        const chips = el("div", "wtg-col-chips");
        related
          .slice(0, 6)
          .forEach((entry) =>
            chips.append(chip(entry.label, () => openGenre(entry))),
          );
        wrap.append(chips);
      }
      if (!description && !tracks.length && !artists.length && !related.length)
        wrap.append(line(t.empty));
    }
    if (src?.card)
      wrap.append(
        rule(),
        action(t.card, () => src.card?.(genre.name, genre.label)),
      );
    return wrap;
  }

  function referenceColumn(column: Extract<Column, { kind: "reference" }>) {
    const t = text();
    const wrap = el("div", "wtg-col");
    wrap.dataset.kind = "reference";
    wrap.append(head(t.neighbors));
    if (column.stage !== "ready")
      wrap.append(stateLine(column, () => void fill(column)));
    else
      column.rows
        .slice(0, 6)
        .forEach((track) =>
          wrap.append(
            row(
              track.name,
              track.artist,
              track.duration !== undefined ? clock(track.duration) : undefined,
              () => openTrack(track),
            ),
          ),
        );
    return wrap;
  }

  function node(column: Column) {
    if (column.kind === "track") return trackColumn(column);
    if (column.kind === "artist") return artistColumn(column);
    if (column.kind === "genre") return genreColumn(column);
    return referenceColumn(column);
  }

  /** Fold the chain to `depth` columns (0 = back to the flyout alone). */
  function depth(to: number) {
    if (to >= columns.length) return;
    columns = to <= 0 ? [] : columns.slice(0, to);
    render();
  }

  function closeOne() {
    if (!columns.length) return false;
    columns = columns.slice(0, -1);
    render();
    return true;
  }

  /** The new column takes focus — the chain moves forward, so does the cursor. */
  let lastNode: HTMLElement | undefined;
  const focusLast = () => lastNode?.focus?.();

  function render() {
    const t = text();
    root.dataset.open = String(columns.length);
    root.dataset.count = String(columns.length);
    // 2.82: the narrow window stands one surface: the column the click opened
    // replaces the flyout (the back ring returns it), and the column is 280 px.
    root.dataset.narrow = String(narrow());
    chain.replaceChildren();
    if (!columns.length) {
      body.replaceChildren();
      if (live) onChange?.(0);
      return;
    }
    const back = button("wtg-cols-back");
    back.setAttribute("aria-label", t.back);
    back.title = t.back;
    back.innerHTML = ARROW;
    back.addEventListener("click", () => closeOne());
    // 2.83 (Jack 1): a narrow window keeps the back ring and the chain's last
    // two rings; a wide one shows the whole chain, one `›` between rings.
    const wideChain = !narrow();
    if (!wideChain) chain.append(back);
    const list = el("div", "wtg-cols-rings") as HTMLDivElement;
    const ring = (label: string, at: number, active: boolean) => {
      const item = button("wtg-crumb");
      item.textContent = label;
      item.title = label;
      item.setAttribute("aria-current", active ? "true" : "false");
      item.addEventListener("click", () =>
        at === 0 ? openPlaying() : depth(at),
      );

      return item;
    };
    const entries: Array<{ label: string; at: number; active: boolean }> = [];
    // The back stack and the displayed ancestry have different jobs.
    // A sibling replaces its level; selecting an ancestor drops descendants.
    const path = new Map<number, (typeof entries)[number]>();
    columns.forEach((column, index) => {
      const level =
        column.kind === "genre" ? 0 : column.kind === "artist" ? 1 : 2;
      for (const existing of path.keys())
        if (existing >= level) path.delete(existing);
      const label =
        column.kind === "genre"
          ? column.genre.label
          : column.kind === "artist"
            ? column.artist.name
            : column.track.name;
      path.set(level, {
        label,
        at: index + 1,
        active: index === columns.length - 1,
      });
    });
    const first = reference.trim();
    if (first && path.size === 1 && path.has(2) && path.get(2)?.label !== first)
      entries.push({ label: first, at: 0, active: false });
    entries.push(...path.values());
    const unique = entries.filter(
      (entry, index) =>
        !entries.slice(index + 1).some((next) => next.label === entry.label),
    );
    const leaf = columns.at(-1);
    const fullPath = leaf?.kind === "track" && leaf.showFullPath;
    const rings = wideChain || fullPath ? unique : unique.slice(-2);
    if (!wideChain && fullPath) list.style.flex = "1";
    rings.forEach((entry, index) => {
      if (index) list.append(separator());
      const item = ring(entry.label, entry.at, entry.active);
      if (!wideChain && fullPath) item.style.flexShrink = "1";
      list.append(item);
    });
    chain.append(list);
    chain.setAttribute("role", "navigation");
    chain.setAttribute("aria-label", t.chain);

    const limit = foldLimit();
    // A narrow window shows the newest column alone (one surface, `limit` 0);
    // otherwise the flyout plus as many children as fit.
    const shown = Math.max(1, limit);
    const firstShown = Math.max(0, columns.length - shown);
    const nodes = columns.map((column, index) => {
      const item = node(column) as HTMLElement;
      // Folded columns stay in the chain — they are only off screen.
      item.setAttribute("data-folded", String(index < firstShown));
      if (index < firstShown) item.setAttribute("hidden", "");
      return item;
    });
    lastNode = nodes[nodes.length - 1];
    body.replaceChildren(...nodes);
    if (live) onChange?.(columns.length);
  }

  /** The chain's first ring: the playing track's own column. */
  function openPlaying() {
    const playing = getSource()?.playing;
    if (playing) return openTrack(playing);
    columns = [];
    render();
  }

  function reset() {
    columns = [];
    asked++;
    render();
  }

  render();
  live = true;
  return {
    root,
    /**
     * The shelf's available width, the flyout's own column width, and the
     * window's width (2.82) that decides how many surfaces may stand.
     */
    setWidths(next: { available: number; flyout: number; width?: number }) {
      const nextWidth = Math.round(next.width ?? 0);
      const changed =
        Math.round(next.available) !== Math.round(available) ||
        Math.round(next.flyout) !== Math.round(flyout) ||
        nextWidth !== width;
      available = next.available;
      flyout = next.flyout;
      width = nextWidth;
      if (changed && columns.length) render();
      else if (changed) root.dataset.narrow = String(narrow());
    },
    setReference(label: string) {
      const next = label.trim();
      if (next === reference) return;
      reference = next;
      if (columns.length) render();
    },
    openTrack,
    openArtist,
    openGenre,
    openReference,
    /** `Esc` and `←`: one column at a time; false when the chain is empty. */
    closeOne,
    depth,
    reset,
    count: () => columns.length,
    render,
  };
}
