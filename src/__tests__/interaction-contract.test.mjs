/**
 * 2.82 — the interaction contract, measured on the real product code.
 *
 * Six rules the owner asked for in one sentence («kurtulamadığı yapışık bir
 * arayüz değil, portable, minim açınca geniş»):
 *
 *  1. a press outside the overlay folds it to the capsule — a drag, a right
 *     press, `Açık tut`, or a host menu/modal open never does;
 *  2. losing the window (blur) changes nothing;
 *  3. one Escape stack: the chain steps back first, then the flyout, and a
 *     host modal above us keeps the press;
 *  4. 700/900/1280/1600 px stand 1/2/3/3 surfaces, a resize keeps the chain;
 *  5. the open paints from the last model synchronously — no frame, no network;
 *  6. the same track reopens with the same chain, a new track starts empty.
 *
 * Born-red (`WTG_SRC=<base>/src`): rule 1 (a pinned shelf closed, a drag
 * closed) and rule 4 (700/900 drew three surfaces) fail on 2.81.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { buildSync } from "esbuild";
import { shelfDom, shelfModel, tracks } from "./shelf-harness.mjs";

const SRC = (
  process.env.WTG_SRC ?? new URL("../", import.meta.url).pathname
).replace(/\/?$/, "/");
const LAYERS = existsSync(`${SRC}layer-stack.ts`);
/** The shelf and (2.82+) its layer stack, bundled from ONE module graph. */
const { outputFiles } = buildSync({
  stdin: {
    contents:
      'export { createShelf, watchShelf, readShelf } from "./shelf";' +
      (LAYERS ? '\nexport * from "./layer-stack";' : ""),
    resolveDir: SRC,
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  target: "es2022",
  write: false,
});
const { createShelf, watchShelf } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const KEY = "wtg:shelf-state";
const PIN = "wtg:shelf-pin";

/** A pointer event the product's own document listener reads. */
function pointer(type, { target, x = 0, y = 0, id = 1, button = 0 } = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  // `target` is a getter on Event; a real dispatch would set it.
  Object.defineProperty(event, "target", { value: target });
  Object.assign(event, { clientX: x, clientY: y, pointerId: id, button });
  globalThis.document.dispatchEvent(event);
  return event;
}

/** A press that starts and ends on the same spot: a click, not a drag. */
const click = (target, at = {}) => {
  pointer("pointerdown", { target, ...at });
  pointer("pointerup", { target, ...at });
};

async function mount(t, { saved = {}, width = 0, ...rest } = {}) {
  const dom = shelfDom(t, { saved });
  const main = dom.main;
  const bar = dom.body.children
    .flatMap((node) => node.children ?? [])
    .find((node) => node.className === "Root__now-playing-bar");
  // The overlay anchors to these two rects; the stub answers with the window's
  // own geometry so the surface budget is measurable.
  const layout = (node, rect) => {
    if (node) node.getBoundingClientRect = () => rect;
  };
  globalThis.window.innerWidth = width;
  globalThis.window.innerHeight = 900;
  layout(main, { left: 0, top: 0, width, height: 600 });
  layout(bar, { left: 0, top: 828, width, height: 72 });
  const shelf = createShelf(() => dom.storage);
  shelf.show(true);
  // The real attachment: it is what turns the window's own resize into a new
  // surface budget (2.82 rule 4).
  watchShelf(
    shelf,
    () => {},
    () => {},
  );
  const model = shelfModel("spotify:track:a", ["House", "Dub"], {
    ...rest.extra,
    trackName: "Now Playing",
    // Every row knows its artist, so the chain can grow past the first column.
    neighbors: async () =>
      tracks(6).map((track, index) => ({
        ...track,
        artistId: `artist-${index}`,
      })),
    columns: {
      lang: "tr",
      cover: (image, fallback, css) =>
        Object.assign(document.createElement("div"), { className: css }),
      play: () => {},
      artist: async (id, name) => ({
        artist: { id, name },
        genres: [{ name: "dub", label: "Dub" }],
        topTracks: [{ uri: "spotify:track:x", name: "Top One" }],
      }),
    },
  });
  shelf.setModel(model);
  // The neighbour rows arrive on a microtask; every case below starts with them.
  await new Promise(setImmediate);
  const at = () => shelf.root.dataset.state;
  const flyout = () =>
    shelf.root.find("wtg-shelf-open") ?? shelf.root.find("wtg-shelf-deep");
  const allColumns = () => shelf.root.all("wtg-col");
  const columns = () =>
    allColumns().filter((col) => col.getAttribute("hidden") === null);
  /** 1 = the flyout alone, 2 = flyout + one column, 3 = flyout + two. */
  const surfaces = () => {
    const shown = columns().length;
    const hidden = flyout()?.hidden ? 0 : 1;
    return shown === 0 ? hidden : hidden + Math.min(shown, 2);
  };
  const open = () => shelf.root.find("wtg-shelf-toggle").click();
  return {
    ...dom,
    shelf,
    model,
    at,
    flyout,
    allColumns,
    columns,
    surfaces,
    open,
  };
}

const withNeighbors = { neighbors: async () => tracks(6) };
/** Three rings: a neighbour row, its artist, that artist's first genre chip. */
async function grow(f) {
  f.shelf.root.all("wtg-shelf-row")[0].click();
  await new Promise(setImmediate);
  f.shelf.root.find("wtg-col-link")?.click();
  await new Promise(setImmediate);
  f.shelf.root.find("wtg-col-chip")?.click();
  await new Promise(setImmediate);
}
const outside = (f) => f.main;

test("2.82 kural 1: dışarı tıklama kapsüle iner, zincir durur", async (t) => {
  const f = await mount(t, { saved: { [KEY]: "open" }, extra: withNeighbors });
  assert.equal(f.at(), "open");
  // A neighbour row opens the chain's first column.
  f.shelf.root.all("wtg-shelf-row")[0].click();
  assert.equal(f.allColumns().length, 1, "the row opens one column");
  click(outside(f));
  assert.equal(
    f.at(),
    "collapsed",
    "a press in the main view folds the surfaces",
  );
  assert.equal(f.shelf.root.find("wtg-shelf-panel").children.length, 0);
  // The capsule stays: the shelf is still on the bar, closed.
  assert.ok(
    f.shelf.root.find("wtg-shelf-toggle"),
    "the capsule is still drawn",
  );
  // …and the chain is kept for the next open of the same track.
  f.open();
  assert.equal(f.allColumns().length, 1, "the chain came back with the flyout");
});

test("2.82 kural 1: `Açık tut` bir dış tıklamayla kapanmaz", async (t) => {
  const f = await mount(t, { saved: { [KEY]: "open" }, extra: withNeighbors });
  f.shelf.root.find("wtg-shelf-pin").click();
  assert.equal(f.store.get(PIN), "1");
  click(outside(f));
  assert.deepEqual([f.at(), f.store.get(KEY)], ["open", "open"]);
});

test("2.82 kural 1: sürükleme kapatmaz, 6 px'lik tık kapatır", async (t) => {
  const f = await mount(t, { saved: { [KEY]: "open" }, extra: withNeighbors });
  // A scrollbar pull: down at x=90, up at x=240 — one drag, not a click.
  pointer("pointerdown", { target: outside(f), x: 90, y: 400 });
  pointer("pointerup", { target: outside(f), x: 240, y: 400 });
  assert.equal(f.at(), "open", "a 150 px drag is not a click");
  // Small jitter (5 px) is still the same spot: a thumb, not a drag.
  pointer("pointerdown", { target: outside(f), x: 90, y: 400 });
  pointer("pointerup", { target: outside(f), x: 95, y: 400 });
  assert.equal(f.at(), "collapsed", "5 px is still a click");
  // A right press opens a host menu; it is not a dismissal either.
  f.open();
  pointer("pointerdown", { target: outside(f), x: 90, y: 400, button: 2 });
  pointer("pointerup", { target: outside(f), x: 90, y: 400, button: 2 });
  assert.equal(f.at(), "open", "a right press never folds the flyout");
});

test("2.82 kural 1: Spotify menüsü açıkken dış tık yalnız menüyü kapatır", async (t) => {
  const f = await mount(t, { saved: { [KEY]: "open" }, extra: withNeighbors });
  // Spotify's own right-click menu: it closes itself on the document press.
  const menu = document.createElement("div");
  menu.className = "main-contextMenu-menu";
  f.body.append(menu);
  const closeMenu = () => menu.remove();
  globalThis.document.addEventListener("pointerdown", closeMenu, true);
  click(outside(f));
  globalThis.document.removeEventListener?.("pointerdown", closeMenu, true);
  assert.equal(menu.parentElement, null, "the host menu closed");
  assert.equal(f.at(), "open", "the flyout did not: the menu was above it");
});

test("2.82 kural 2: pencere blur'u hiçbir şeyi kapatmaz", async (t) => {
  const f = await mount(t, { saved: { [KEY]: "open" }, extra: withNeighbors });
  f.shelf.root.all("wtg-shelf-row")[0].click();
  const before = [f.at(), f.columns().length];
  // The widget host fires blur when another app takes focus.
  const blur = f.listeners.get("blur");
  if (blur) blur(new Event("blur"));
  globalThis.document.dispatchEvent(new Event("blur"));
  const visibility = f.listeners.get("visibilitychange");
  if (visibility) visibility(new Event("visibilitychange"));
  assert.deepEqual(
    [f.at(), f.columns().length],
    before,
    "blur changed nothing",
  );
  // Back in the window: still the same shelf.
  const focus = f.listeners.get("focus");
  if (focus) focus(new Event("focus"));
  assert.deepEqual([f.at(), f.columns().length], before);
});

test("2.82 kural 3: Esc önce sütunu, sonra flyout'u kapatır", async (t) => {
  const f = await mount(t, { saved: { [KEY]: "open" }, extra: withNeighbors });
  f.shelf.root.all("wtg-shelf-row")[0].click();
  assert.equal(f.columns().length, 1);
  const toggle = f.shelf.root.find("wtg-shelf-toggle");
  // The press starts in the main view, not in the shelf: the old root-only
  // listener never heard it.
  f.main.press("Escape");
  assert.deepEqual(
    [f.at(), f.columns().length],
    ["open", 0],
    "one press folds the column, the flyout stays",
  );
  toggle.focus();
  f.main.press("Escape");
  assert.equal(f.at(), "collapsed", "the next press folds the flyout");
});

test("2.82 kural 3: host modalı açıkken Esc shelf'e dokunmaz", async (t) => {
  const f = await mount(t, { saved: { [KEY]: "open" }, extra: withNeighbors });
  f.shelf.root.all("wtg-shelf-row")[0].click();
  const modal = document.createElement("div");
  modal.className = "GenericModal";
  f.body.append(modal);
  f.main.press("Escape");
  assert.deepEqual(
    [f.at(), f.columns().length],
    ["open", 1],
    "the host's modal owns the press",
  );
  // The host closes it; the next press belongs to the chain again.
  modal.remove();
  f.main.press("Escape");
  assert.deepEqual([f.at(), f.columns().length], ["open", 0]);
});

test("2.82 kural 4: 700/900/1280/1600 → 1/2/3/3 yüzey", async (t) => {
  const seen = [];
  for (const width of [700, 900, 1280, 1600]) {
    const f = await mount(t, { saved: { [KEY]: "open" }, width });
    await grow(f);
    const rings = f.columns().length + (f.flyout()?.hidden ? 0 : 1);
    seen.push([width, rings, f.surfaces()]);
    // Never more than three, never fewer than one.
    assert.ok(
      f.surfaces() >= 1 && f.surfaces() <= 3,
      `${width}: ${f.surfaces()}`,
    );
    assert.equal(
      f.allColumns().length,
      3,
      `${width}: the chain keeps three rings`,
    );
    // Under 760 the column takes the flyout's place, with the back ring.
    if (width < 760) {
      assert.equal(f.flyout()?.hidden, true, `${width}: the flyout yields`);
      assert.ok(f.shelf.root.find("wtg-cols-back"), "the back ring is drawn");
      assert.equal(f.columns().length, 1, `${width}: one column on screen`);
    }
  }
  assert.deepEqual(
    seen.map(([, , surfaces]) => surfaces),
    [1, 2, 3, 3],
    `surfaces per width: ${JSON.stringify(seen)}`,
  );
  assert.ok(
    seen[0][1] === 1 &&
      seen[1][1] === 2 &&
      seen[2][1] === 3 &&
      seen[3][1] === 3,
    `the drawn surfaces, not just the count: ${JSON.stringify(seen)}`,
  );
});

test("2.82 kural 4: resize zinciri korur, yalnız görünen sütun sayısı değişir", async (t) => {
  const f = await mount(t, { saved: { [KEY]: "open" }, width: 1280 });
  await grow(f);
  assert.equal(f.allColumns().length, 3);
  assert.equal(f.surfaces(), 3);
  const rings = () => f.shelf.root.all("wtg-crumb").map((el) => el.textContent);
  const before = rings();
  // The user drags the window narrow: the chain stays, the row folds.
  globalThis.window.innerWidth = 700;
  f.main.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: 700,
    height: 600,
  });
  f.listeners.get("resize")?.(new Event("resize"));
  assert.equal(f.shelf.root.all("wtg-col").length, 3, "no ring was dropped");
  // 2.83 (Jack 1): a narrow chain keeps the last two rings; the columns and
  // their own chain entries all survive the resize.
  assert.deepEqual(rings(), before.slice(-2), "the chain keeps its last two");
  assert.equal(f.surfaces(), 1);
  // …and back wide again.
  globalThis.window.innerWidth = 1280;
  f.main.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: 1280,
    height: 600,
  });
  f.listeners.get("resize")?.(new Event("resize"));
  assert.deepEqual(rings(), before);
  assert.equal(f.surfaces(), 3);
});

test("2.82 kural 5: açılış önbellekten, ilk boya tek karede", async (t) => {
  const f = await mount(t, { saved: { [KEY]: "open" }, extra: withNeighbors });
  // First open fetched the rows.
  await new Promise(setImmediate);
  assert.ok(f.shelf.root.all("wtg-shelf-row").length >= 4, "rows are there");
  click(outside(f));
  assert.equal(f.at(), "collapsed");
  // Reopen: the paint happens inside the click, before any await.
  const panel = f.shelf.root.find("wtg-shelf-panel");
  const started = performance.now();
  f.open();
  const painted = performance.now() - started;
  assert.ok(panel.children.length > 0, "the panel is drawn synchronously");
  assert.ok(
    f.shelf.root.all("wtg-shelf-row").length >= 4,
    "the rows come from the last model, not a new request",
  );
  assert.ok(painted < 16, `the paint took ${painted.toFixed(2)} ms`);
});

test("2.82 kural 5: iskelet satırı gerçek satırla aynı sınıf — zıplama yok", async (t) => {
  // The waiting body draws the same `.wtg-shelf-row` at the same 52 px, so the
  // panel keeps one height and the rows land exactly where the skeleton stood.
  const css = readFileSync(`${SRC}shelf.scss`, "utf8");
  const row = /\.wtg-shelf-row\s*\{[^}]*height:\s*(\d+)px/.exec(css);
  assert.ok(row, "the row height is declared once");
  assert.equal(row[1], "52", "one 52 px row for the skeleton and the real row");
  const skelBlock = /\.wtg-shelf-sk\s*\{([^}]*)\}/.exec(css);
  assert.ok(skelBlock, "the skeleton modifier exists");
  assert.doesNotMatch(skelBlock[1], /height:/, "it never re-sizes the row");
  // …and in the DOM the pending rows carry the real row's own class.
  const f = await mount(t, { saved: { [KEY]: "open" } });
  // `Açık tut` so the new seed does not fold the shelf under us.
  f.shelf.root.find("wtg-shelf-pin").click();
  // A lookup that never lands: the panel draws only the waiting body.
  f.shelf.setModel(
    shelfModel("spotify:track:pending", ["House"], {
      neighbors: () => new Promise(() => {}),
    }),
  );
  const rows = f.shelf.root.all("wtg-shelf-row");
  assert.ok(rows.length > 0, "a pending lookup draws its rows");
  assert.ok(
    rows.every((node) => node.has("wtg-shelf-sk")),
    "they are the skeleton rows",
  );
});

test("2.82 kural 6: aynı parça zinciri geri getirir, yeni parça sıfırlar", async (t) => {
  const f = await mount(t, { saved: { [KEY]: "open" }, extra: withNeighbors });
  f.shelf.root.all("wtg-shelf-row")[0].click();
  const kinds = () => f.shelf.root.all("wtg-col").map((el) => el.dataset.kind);
  assert.deepEqual(kinds(), ["track"]);
  const toggle = f.shelf.root.find("wtg-shelf-toggle");
  toggle.click();
  assert.equal(f.at(), "collapsed");
  toggle.click();
  assert.deepEqual(kinds(), ["track"], "the same track reopens with its chain");
  f.shelf.setModel(
    shelfModel("spotify:track:elsewhere", ["House"], withNeighbors),
  );
  assert.deepEqual(kinds(), [], "a new track starts from the flyout alone");
});

test("2.82: Escape'ın tek kaydı kaldı — her katman aynı yığından geçiyor", () => {
  // A source scan, not a runtime check: a second `Escape` handler is exactly
  // how one press used to close two layers.
  const files = [
    "app.tsx",
    "shelf.ts",
    "flyout-columns.ts",
    "cover-menu.ts",
    "layer-stack.ts",
    "layout.ts",
    "utils.ts",
  ].map((file) => [file, readFileSync(`${SRC}${file}`, "utf8")]);
  const handlers = files.filter(([, text]) =>
    /key\s*===\s*"Escape"|key\s*!==\s*"Escape"/.test(text),
  );
  assert.deepEqual(
    handlers.map(([file]) => file),
    LAYERS ? ["layer-stack.ts"] : [],
    "Escape is handled in one place",
  );
  if (!LAYERS) return;
  // …and every layer that used to own a press registers with the stack.
  for (const file of ["app.tsx", "shelf.ts", "cover-menu.ts"]) {
    const text = readFileSync(`${SRC}${file}`, "utf8");
    assert.ok(
      /pushLayer\(/.test(text),
      `${file} puts its layer on the one stack`,
    );
  }
});
