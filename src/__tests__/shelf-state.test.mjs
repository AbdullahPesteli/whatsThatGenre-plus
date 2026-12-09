import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  flush,
  loadShelf,
  shelfDom,
  shelfModel,
  tracks,
  verifyShelf,
} from "./shelf-harness.mjs";

const { createShelf, readShelf, closeOne } = await loadShelf();
const KEY = "wtg:shelf-state";
const PIN = "wtg:shelf-pin";

function mount(t, { saved, genres = ["House", "Dub"], extra } = {}) {
  const dom = shelfDom(t, { saved });
  const create = () => {
    const shelf = createShelf(() => dom.storage);
    shelf.show(true);
    return shelf;
  };
  const shelf = create();
  const model = shelfModel("spotify:track:a", genres, extra);
  shelf.setModel(model);
  const at = (s = shelf) => s.root.dataset.state;
  return { ...dom, shelf, create, model, at };
}
const withNeighbors = { neighbors: async () => tracks(6) };
const open = (f) => f.shelf.root.find("wtg-shelf-toggle").click();

test("shelf state: nothing saved, a bad value or a dead storage start collapsed", () => {
  assert.deepEqual(readShelf(undefined), { state: "collapsed", pinned: false });
  const kv = (value) => ({ getItem: (key) => (key === KEY ? value : null) });
  assert.equal(readShelf(kv("sideways")).state, "collapsed");
  assert.equal(readShelf(kv("deep")).state, "deep");
  const dead = {
    getItem() {
      throw new Error("denied");
    },
  };
  assert.equal(readShelf(dead).state, "collapsed");
});

for (const level of ["open", "deep", "collapsed"]) {
  test(`shelf state: ${level} is written and restored by the next mount`, async (t) => {
    const f = mount(t, { extra: withNeighbors });
    f.shelf.select("House");
    if (level === "deep") f.shelf.deep();
    if (level === "collapsed") f.shelf.root.find("wtg-shelf-toggle").click();
    await flush();
    assert.equal(f.at(), level);
    assert.equal(f.store.get(KEY), level);
    // A reload is a new shelf over the same storage.
    const again = f.create();
    assert.equal(f.at(again), level);
  });
}

test("shelf state: pin opens a closed shelf and a pinned shelf never restores closed", (t) => {
  const f = mount(t, { extra: withNeighbors });
  // The capsule carries the caret; keep-open lives in the flyout header.
  open(f);
  const pin = f.shelf.root.find("wtg-shelf-pin");
  assert.equal(pin.getAttribute("aria-pressed"), "false");
  pin.click();
  assert.deepEqual(
    [f.at(), pin.getAttribute("aria-pressed"), f.store.get(PIN)],
    ["open", "true", "1"],
  );
  assert.equal(f.at(f.create()), "open");
  f.store.set(KEY, "collapsed");
  assert.equal(f.at(f.create()), "open");
  pin.click();
  assert.equal(f.store.get(PIN), "0");
  assert.equal(f.at(), "open", "unpinning does not close the shelf");
});

test("shelf state: Esc closes one level at a time and returns focus to the toggle", async (t) => {
  assert.deepEqual(["deep", "open", "collapsed"].map(closeOne), [
    "open",
    "collapsed",
    "collapsed",
  ]);
  const f = mount(t, { saved: { [KEY]: "deep" }, extra: withNeighbors });
  await flush();
  const toggle = f.shelf.root.find("wtg-shelf-toggle");
  f.shelf.root.find("wtg-shelf-row").focus();
  const seen = [];
  for (let i = 0; i < 3; i++) {
    const event = document.activeElement.press("Escape");
    seen.push([f.at(), f.store.get(KEY), event.defaultPrevented]);
    assert.equal(document.activeElement, toggle);
  }
  assert.deepEqual(seen, [
    ["open", "open", true],
    ["collapsed", "collapsed", true],
    ["collapsed", "collapsed", false],
  ]);
});

test("shelf state: a modal or the +N popover owns Esc; the shelf keeps its level", (t) => {
  const f = mount(t, { saved: { [KEY]: "open" } });
  const toggle = f.shelf.root.find("wtg-shelf-toggle");
  const esc = () => {
    toggle.focus();
    return document.activeElement.press("Escape");
  };
  const abstains = (label) => {
    const event = esc();
    assert.deepEqual(
      [f.at(), f.store.get(KEY), event.defaultPrevented],
      ["open", "open", false],
      `${label}: the shelf must not react`,
    );
  };

  // Layer 1 — a dialog above the shelf, in each shape the host uses.
  const shell = document.createElement("generic-modal");
  f.body.append(shell);
  abstains("generic-modal");
  shell.remove();
  const dialog = document.createElement("div");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  f.body.append(dialog);
  abstains("role=dialog");
  dialog.remove();
  const modal = document.createElement("div");
  modal.setAttribute("aria-modal", "true");
  f.body.append(modal);
  abstains("aria-modal=true");
  modal.remove();

  // Layer 2 — the +N popover, still above the shelf.
  const popover = document.createElement("div");
  popover.className = "genre-more-popover";
  f.body.append(popover);
  abstains("+N popover");
  popover.remove();

  // Nothing above: one level closes, exactly as before.
  const event = esc();
  assert.deepEqual(
    [f.at(), f.store.get(KEY), event.defaultPrevented],
    ["collapsed", "collapsed", true],
  );
});

test("shelf state: a new track closes an unpinned shelf and leaves a pinned one open", (t) => {
  const f = mount(t, { extra: withNeighbors });
  f.shelf.select("House");
  f.shelf.setModel(shelfModel("spotify:track:b", ["Dub"]));
  assert.deepEqual([f.at(), f.store.get(KEY)], ["collapsed", "collapsed"]);
  open(f);
  f.shelf.root.find("wtg-shelf-pin").click();
  f.shelf.setModel(shelfModel("spotify:track:c", ["Ska"]));
  assert.equal(f.at(), "open");
  assert.equal(f.shelf.root.find("wtg-shelf-title").textContent, "Ska");
});

test("shelf state: repainting the same track keeps the level and the picked genre", (t) => {
  const f = mount(t);
  f.shelf.select("Dub");
  f.shelf.setModel(shelfModel("spotify:track:a", ["House", "Dub"]));
  assert.equal(f.at(), "open");
  assert.equal(f.shelf.root.find("wtg-shelf-title").textContent, "Dub");
});

test("shelf flyout: collapsed is the capsule alone, no flyout is drawn", (t) => {
  const f = mount(t, { extra: withNeighbors });
  const root = f.shelf.root;
  assert.equal(f.at(), "collapsed");
  assert.equal(root.find("wtg-shelf-panel").children.length, 0);
  // The caret rides in the capsule while the flyout is closed.
  assert.equal(
    root.find("wtg-shelf-toggle").parentElement,
    root.find("wtg-shelf-bar"),
  );
  assert.equal(root.find("wtg-shelf-pin"), undefined);
  assert.equal(root.find("wtg-shelf-open"), undefined);
  assert.equal(root.find("wtg-shelf-deep"), undefined);
});

test("shelf data: S2 draws only what the model carries", async (t) => {
  const f = mount(t, { genres: [{ name: "House" }] });
  f.shelf.select("House");
  await flush();
  const root = f.shelf.root;
  assert.equal(root.find("wtg-shelf-title").textContent, "House");
  for (const absent of [
    "wtg-shelf-desc",
    "wtg-shelf-src",
    "wtg-shelf-nbrs",
    "wtg-shelf-row",
    "wtg-shelf-deep",
  ])
    assert.equal(root.find(absent), undefined, absent);
  // No radio, no neighbors: the one action left is the genre card.
  assert.deepEqual(
    root.all("wtg-shelf-btn").map((b) => b.title),
    ["Keşfet"],
  );
  // "Tümünü aç →" is the same genre card, from the footer.
  assert.equal(root.find("wtg-shelf-more").title, "Tümünü aç");
  root.find("wtg-shelf-more").click();
  assert.deepEqual(f.model.explored, ["House"]);
  root.find("wtg-shelf-explore").click();
  assert.deepEqual(f.model.explored, ["House", "House"]);
});

test("shelf data: note, three actions and exactly four neighbor rows", async (t) => {
  const plays = [];
  const f = mount(t, {
    genres: [
      {
        name: "House",
        note: "Four-on-the-floor.",
        source: "Discogs",
        count: 4,
      },
    ],
    extra: {
      ...withNeighbors,
      radio: () => plays.push("radio"),
      play: (uri) => plays.push(uri),
    },
  });
  f.shelf.select("House");
  await flush();
  const root = f.shelf.root;
  assert.equal(root.find("wtg-shelf-desc").textContent, "Four-on-the-floor.");
  assert.deepEqual(
    root.all("wtg-shelf-btn").map((b) => b.title),
    ["Radyo", "Komşular", "Keşfet"],
  );
  assert.deepEqual(
    root.all("wtg-shelf-row").map((r) => r.title),
    ["Neighbor 1", "Neighbor 2", "Neighbor 3", "Neighbor 4"],
  );
  root.all("wtg-shelf-btn")[0].click();
  assert.deepEqual(plays, ["radio"]);
  // A neighbor row plays the track it names.
  root.all("wtg-shelf-row")[1].click();
  assert.deepEqual(plays, ["radio", tracks(6)[1].uri]);
});

test("shelf data: a late description is drawn once, a missing one never", async (t) => {
  let asked = 0;
  const describe = async (name) => (
    asked++,
    name === "House" ? "Chicago, 1980s." : undefined
  );
  const f = mount(t, { extra: { describe } });
  f.shelf.select("House");
  await flush();
  assert.equal(
    f.shelf.root.find("wtg-shelf-desc").textContent,
    "Chicago, 1980s.",
  );
  f.shelf.select("Dub");
  await flush();
  assert.equal(f.shelf.root.find("wtg-shelf-desc"), undefined);
  f.shelf.select("House");
  f.shelf.select("Dub");
  assert.equal(asked, 2, "one lookup per genre");
});

test("shelf data: S3 lists five neighbors; counts and duration appear only with data", async (t) => {
  const played = [];
  const rows = tracks(8).slice(0, 6);
  delete rows[1].duration;
  delete rows[1].artist;
  const f = mount(t, {
    genres: [{ name: "House", count: 12 }, { name: "Dub" }],
    extra: {
      neighbors: async () => rows,
      play: (uri) => played.push(uri),
    },
  });
  f.shelf.deep();
  await flush();
  const root = f.shelf.root;
  assert.equal(f.at(), "deep");
  assert.deepEqual(
    root
      .all("wtg-shelf-g")
      .map((g) => [
        g.find("wtg-shelf-g-name").textContent,
        g.find("wtg-shelf-c")?.textContent,
      ]),
    [
      ["House", "12"],
      ["Dub", undefined],
    ],
  );
  assert.equal(root.all("wtg-shelf-row").length, 5);
  // S3's right column is the flyout title plus the neighbor list, no second head.
  assert.deepEqual(
    root.all("wtg-shelf-col-h").map((h) => h.textContent),
    ["Türler2"],
  );
  // The row without an artist and a duration draws neither line.
  assert.equal(
    root.all("wtg-shelf-row")[1].find("wtg-shelf-tx").children.length,
    1,
  );
  assert.equal(root.all("wtg-shelf-row")[1].find("wtg-shelf-du"), undefined);
  root.all("wtg-shelf-row")[1].click();
  assert.deepEqual(played, [rows[1].uri]);
  // Choosing another genre keeps the flyout at the deep level.
  root.all("wtg-shelf-g")[1].click();
  assert.equal(f.at(), "deep");
  assert.equal(
    root.all("wtg-shelf-g")[1].getAttribute("aria-selected"),
    "true",
  );
});

test("shelf data: no neighbors → no deep level, the saved level is kept", async (t) => {
  const f = mount(t, {
    saved: { [KEY]: "deep" },
    extra: { neighbors: async () => [] },
  });
  await flush();
  assert.equal(f.at(), "open");
  assert.equal(f.store.get(KEY), "deep");
  assert.equal(
    f.shelf.root.all("wtg-shelf-btn").some((b) => b.title === "Komşular"),
    false,
  );
  f.shelf.deep();
  assert.equal(f.at(), "open");
});

test("shelf data: the playing neighbor carries the accent mark, others do not", async (t) => {
  const rows = tracks(6);
  let playing = rows[2].uri;
  const f = mount(t, {
    extra: { neighbors: async () => rows, playing: () => playing },
  });
  f.shelf.deep();
  await flush();
  const marks = () =>
    f.shelf.root
      .all("wtg-shelf-row")
      .map((r) => r.getAttribute("aria-current"));
  assert.deepEqual(marks(), [null, null, "true", null, null]);
  playing = undefined;
  f.shelf.refresh();
  assert.deepEqual(marks(), [null, null, null, null, null]);
});

test("shelf keyboard: each list is one Tab stop and arrows wrap inside it", async (t) => {
  const f = mount(t, { genres: ["House", "Dub", "Ska"], extra: withNeighbors });
  f.shelf.deep();
  await flush();
  const genres = f.shelf.root.all("wtg-shelf-g");
  assert.deepEqual(
    genres.map((g) => g.tabIndex),
    [0, -1, -1],
  );
  genres[0].focus();
  assert.equal(genres[0].press("ArrowUp").defaultPrevented, true);
  assert.equal(document.activeElement, genres[2]);
  assert.deepEqual(
    genres.map((g) => g.tabIndex),
    [-1, -1, 0],
  );
  genres[2].press("ArrowDown");
  assert.equal(document.activeElement, genres[0]);
});

test("shelf: without genres the overlay leaves the page; with genres it is a body overlay", (t) => {
  const f = mount(t);
  // The overlay is not part of Spotify's grid: the shell keeps its own children.
  assert.deepEqual(
    f.host.children.map((el) => el.className),
    ["Root__globalNav", "Root__main-view"],
  );
  assert.equal(f.shelf.root.parentElement, f.body);
  f.shelf.show(false);
  assert.equal(f.shelf.root.parentElement, null);
});

test("2.52 strip is gone: no strip, dock or row-style reference is left", () => {
  const files = [
    ...readdirSync("src", { recursive: true })
      .filter((f) => /\.(?:tsx?|scss)$/.test(f))
      .map((f) => `src/${f}`),
    ...readdirSync("qa")
      .filter((f) => f.endsWith(".mjs"))
      .map((f) => `qa/${f}`),
  ];
  const stale =
    /wtg-strip|watchStrip|strip-dock|wtg-bar-h|row-style|ROW_STYLE|strip\.scss/;
  assert.deepEqual(
    files.filter((f) => stale.test(readFileSync(f, "utf8"))),
    [],
  );
  for (const gone of ["src/strip.ts", "src/strip.scss", "src/row-styles.scss"])
    assert.throws(() => readFileSync(gone), /ENOENT/);
});

test(
  "shelf in Chromium: state survives reload, pin restores open, Esc steps down",
  { timeout: 150_000 },
  async () => {
    await verifyShelf({ cases: "state" });
  },
);
test(
  "shelf in Chromium: Tab order and a red 2 px focus ring on every stop",
  { timeout: 150_000 },
  async () => {
    await verifyShelf({ cases: "keyboard" });
  },
);
test(
  "shelf in Chromium: S2 and S3 draw fixture catalog data and nothing else",
  { timeout: 150_000 },
  async () => {
    await verifyShelf({ cases: "data" });
  },
);
