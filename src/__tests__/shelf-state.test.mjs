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
    await flush();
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

test("2.67 F02: a neighbor played from the shelf keeps the flyout open on the new skeleton", async (t) => {
  const rows = tracks(6);
  const played = [];
  let answer = rows;
  const f = mount(t, {
    extra: {
      neighbors: async () => answer,
      play: (uri) => played.push(uri),
    },
  });
  await flush();
  f.shelf.select("House");
  await flush();
  const root = f.shelf.root;
  const realRows = () =>
    root.all("wtg-shelf-row").filter((r) => !r.has("wtg-shelf-sk"));
  assert.equal(f.at(), "open");
  assert.deepEqual(
    realRows().map((r) => r.title),
    ["Neighbor 1", "Neighbor 2", "Neighbor 3", "Neighbor 4", "Neighbor 5"],
  );
  // 2.77: the row body opens the track's column and never plays; the ▶ over
  // the cover is the row's own play affordance.
  realRows()[1].click();
  assert.deepEqual(played, []);
  realRows()[1].find("wtg-shelf-play").click();
  assert.deepEqual(played, [rows[1].uri]);
  // The host now reports the track the shelf asked for: not a manual skip, so
  // the flyout stays open and keeps its saved level.
  answer = tracks(6).map((row, index) => ({
    ...row,
    name: `Next ${index + 1}`,
  }));
  f.shelf.setModel(
    shelfModel(rows[1].uri, ["House"], {
      neighbors: async () => answer,
      play: (uri) => played.push(uri),
    }),
  );
  assert.deepEqual([f.at(), f.store.get(KEY)], ["open", "open"]);
  // The previous seed's rows no longer describe this track: the body is a
  // skeleton until the new neighbors arrive.
  assert.deepEqual(realRows(), []);
  assert.equal(root.all("wtg-shelf-sk").length > 0, true, "skeleton rows");
  await flush();
  assert.deepEqual(
    realRows().map((r) => r.title),
    ["Next 1", "Next 2", "Next 3", "Next 4", "Next 5"],
  );
  assert.equal(root.all("wtg-shelf-sk").length, 0);
});

test("2.67 F02: a manual skip closes an unpinned shelf, and so does a shelf play of another URI", async (t) => {
  const rows = tracks(6);
  const played = [];
  const f = mount(t, {
    extra: {
      neighbors: async () => rows,
      play: (uri) => played.push(uri),
    },
  });
  await flush();
  f.shelf.select("House");
  await flush();
  assert.equal(f.at(), "open");
  // No shelf play at all: a skip in the host is never the shelf's own.
  f.shelf.setModel(
    shelfModel("spotify:track:za", ["House"], {
      ...withNeighbors,
      play: (uri) => played.push(uri),
    }),
  );
  assert.deepEqual([f.at(), f.store.get(KEY)], ["collapsed", "collapsed"]);
  // The shelf asks for one URI and the host reports another: still a manual
  // skip — the intent matches on the URI, not on a clock.
  f.shelf.select("House");
  await flush();
  f.shelf.root.all("wtg-shelf-row")[0].find("wtg-shelf-play").click();
  assert.deepEqual(played, [rows[0].uri]);
  f.shelf.setModel(shelfModel("spotify:track:zb", ["House"]));
  assert.deepEqual([f.at(), f.store.get(KEY)], ["collapsed", "collapsed"]);
});

test("2.67 F02: a pinned shelf never closes, not even after a manual skip", async (t) => {
  const f = mount(t, { extra: withNeighbors });
  await flush();
  f.shelf.select("House");
  await flush();
  const pin = f.shelf.root.find("wtg-shelf-pin");
  pin.click();
  assert.equal(pin.getAttribute("aria-pressed"), "true");
  f.shelf.setModel(shelfModel("spotify:track:zc", ["House"], withNeighbors));
  assert.deepEqual([f.at(), f.store.get(KEY)], ["open", "open"]);
  // The list is the new track's: nothing from the previous seed survives.
  assert.deepEqual(f.shelf.root.all("wtg-shelf-sk").length > 0, true);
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
});

test("shelf data: S2 draws only what the model carries", async (t) => {
  const f = mount(t, { genres: [{ name: "House" }] });
  f.shelf.select("House");
  await flush();
  const root = f.shelf.root;
  assert.equal(root.find("wtg-shelf-title").textContent, "House");
  for (const absent of [
    "wtg-shelf-nbrs",
    "wtg-shelf-row",
    "wtg-shelf-sk",
    "wtg-shelf-acts",
    "wtg-shelf-desc",
  ])
    assert.equal(root.find(absent), undefined, absent);
  // No neighbor capability at all: one honest line, no retry to offer.
  assert.equal(
    root.find("wtg-shelf-none").textContent,
    "Bu parçaya yakın sonuç bulunamadı · ",
  );
  assert.equal(root.find("wtg-shelf-retry"), undefined);
  // 2.83: one `…` menu; with no radio the only item is the (disabled) neighbour
  // entry — still labelled, never a dead click.
  assert.equal(root.find("wtg-shelf-mm"), undefined);
  assert.equal(root.find("wtg-shelf-radio"), undefined);
  // «Tür kartı →» is the flyout's one secondary link and it opens the card.
  assert.equal(root.find("wtg-shelf-card").title, "Tür kartı");
  root.find("wtg-shelf-card").click();
  assert.deepEqual(f.model.explored, ["House"]);
});

test("shelf data: the why line, one `…` menu and exactly five neighbor rows", async (t) => {
  const plays = [];
  const f = mount(t, {
    genres: [
      {
        name: "House",
        note: "Four-on-the-floor.",
        source: "Albüm · Deezer",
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
  // 2.83: where the genre comes from and how many of it are really recorded.
  assert.equal(
    root.find("wtg-shelf-why").textContent,
    "Deezer etiketi · geçmişinde 4 parça",
  );
  assert.equal(
    root.find("wtg-shelf-radio").textContent,
    "Parça radyosunu başlat",
  );
  assert.deepEqual(
    root.find("wtg-shelf-segment").children.map((b) => b.textContent),
    ["Parçalar", "Sanatçılar"],
  );
  assert.deepEqual(
    root.all("wtg-shelf-row").map((r) => r.title),
    ["Neighbor 1", "Neighbor 2", "Neighbor 3", "Neighbor 4", "Neighbor 5"],
  );
  root.find("wtg-shelf-radio").click();
  assert.deepEqual(plays, ["radio"]);
  // 2.77: the row body opens the column; its own ▶ is the play affordance.
  root.all("wtg-shelf-row")[1].click();
  assert.deepEqual(plays, ["radio"]);
  root.all("wtg-shelf-row")[1].find("wtg-shelf-play").click();
  assert.deepEqual(plays, ["radio", tracks(6)[1].uri]);
});

test("2.83: the why line names the source, and a count only when one was counted", async (t) => {
  const why = (genre) => {
    const f = mount(t, { genres: [genre] });
    f.shelf.select(genre.name);
    return f.shelf.root.find("wtg-shelf-why").textContent;
  };
  // No count from the host → the line stops at the source. Never an invented N.
  assert.equal(why({ name: "House", source: "Deezer" }), "Deezer etiketi");
  // The provider word is the last segment of a compound source label.
  assert.equal(
    why({ name: "House", source: "Kaynak · Albüm · Deezer", count: 116 }),
    "Deezer etiketi · geçmişinde 116 parça",
  );
  // No source at all → the line says the genre came from the artist.
  assert.equal(why({ name: "House" }), "Sanatçı türü");
});

test("shelf data: S3 draws five neighbors; a row without an artist keeps one line", async (t) => {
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
  await flush();
  f.shelf.deep();
  await flush();
  const root = f.shelf.root;
  assert.equal(f.at(), "deep");
  // 2.83: the flyout has no genre list — the genre switch lives in the artist
  // column's «Türler» chips, and the row count is the design's five.
  assert.equal(root.all("wtg-shelf-g").length, 0);
  assert.equal(root.all("wtg-shelf-row").length, 5);
  // No duration column at all (the 7-zigzag eye path).
  assert.equal(root.find("wtg-shelf-du"), undefined);
  // The row without an artist draws one line, not an empty one.
  assert.equal(
    root.all("wtg-shelf-row")[1].find("wtg-shelf-tx").children.length,
    1,
  );
  root.all("wtg-shelf-row")[1].find("wtg-shelf-play").click();
  assert.deepEqual(played, [rows[1].uri]);
});

test("2.74/2.83: no neighbors still opens S3 — the slot explains itself", async (t) => {
  const f = mount(t, {
    saved: { [KEY]: "deep" },
    extra: { neighbors: async () => [] },
  });
  await flush();
  assert.equal(f.at(), "deep");
  assert.equal(f.store.get(KEY), "deep");
  // The neighbour body is one honest line with a real retry — never a void.
  assert.equal(
    f.shelf.root.find("wtg-shelf-none").textContent,
    "Bu parçaya yakın sonuç bulunamadı · Yeniden dene",
  );
  assert.ok(f.shelf.root.find("wtg-shelf-retry"), "the retry stays live");
  // The menu keeps saying why the neighbour item cannot run.
  const root = f.shelf.root;
  root.find("wtg-shelf-segment").children[1].click();
  assert.equal(
    root.find("wtg-shelf-segment").children[1].getAttribute("aria-pressed"),
    "true",
  );
  assert.ok(root.find("wtg-shelf-retry"));
  assert.equal(root.all("wtg-col").filter((el) => el.dataset.kind).length, 0);
});

test("shelf data: the playing neighbor carries the accent mark, others do not", async (t) => {
  const rows = tracks(6);
  let playing = rows[2].uri;
  const f = mount(t, {
    extra: { neighbors: async () => rows, playing: () => playing },
  });
  await flush();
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

test("2.83: the flyout heads with its genre, and a genre switch changes no rows", async (t) => {
  const calls = [];
  const rows = tracks(6);
  const f = mount(t, {
    genres: ["Reggae", "Dub"],
    extra: {
      trackName: "All I Need (feat. Beth Hirsch)",
      neighbors: async () => {
        calls.push(1);
        return rows;
      },
    },
  });
  await flush();
  f.shelf.deep();
  await flush();
  const root = f.shelf.root;
  const heading = () => root.find("wtg-shelf-title").textContent;
  const listed = () => root.all("wtg-shelf-row").map((row) => row.title);
  assert.equal(f.at(), "deep");
  // The flyout's one heading is the genre it is showing.
  assert.equal(heading(), "Reggae");
  assert.equal(
    root.find("wtg-shelf-scope").textContent,
    "Bu parçaya yakın: All I Need (feat. Beth Hirsch)",
  );
  const before = listed();
  assert.equal(before.length, 5);
  assert.deepEqual(calls.length, 1);
  // The genre switch (the artist chip's path) keeps the rows and asks nothing.
  f.shelf.select("Dub");
  assert.equal(f.at(), "deep");
  assert.equal(heading(), "Dub");
  assert.deepEqual(listed(), before, "the rows do not follow the genre");
  assert.equal(calls.length, 1, "a genre click is never a network request");
  // No genre radio appears here: the only radio is the track's own.
  assert.equal(root.find("wtg-shelf-mm"), undefined);
  assert.equal(root.find("wtg-shelf-radio"), undefined);
});

test("2.66 F01: the radio keeps 2.61's name — never a genre radio", async (t) => {
  const fired = [];
  const f = mount(t, {
    genres: ["Reggae", "Dub"],
    extra: {
      trackName: "All I Need",
      neighbors: async () => tracks(4),
      radio: () => fired.push("radio"),
    },
  });
  f.shelf.select("Dub");
  await flush();
  const root = f.shelf.root;
  // The flyout heads with the genre it is showing…
  assert.equal(root.find("wtg-shelf-title").textContent, "Dub");
  // …and the radio is the track's, from the one `…` menu.
  assert.equal(
    root.find("wtg-shelf-radio").textContent,
    "Parça radyosunu başlat",
  );
  assert.deepEqual(
    root.find("wtg-shelf-segment").children.map((b) => b.textContent),
    ["Parçalar", "Sanatçılar"],
  );
  root.find("wtg-shelf-radio").click();
  assert.deepEqual(fired, ["radio"]);
  assert.doesNotMatch(root.textContent, /Tür radyosu|Radyo(?!su)/u);
});

test("2.83: without a track name the chain starts at the column", async (t) => {
  const f = mount(t, { extra: { neighbors: async () => tracks(4) } });
  await flush();
  f.shelf.deep();
  await flush();
  const root = f.shelf.root;
  assert.equal(
    root.find("wtg-shelf-title").textContent,
    "House",
    "the flyout heads with the genre, not an invented track name",
  );
  root.all("wtg-shelf-row")[0].click();
  assert.deepEqual(
    root.all("wtg-crumb").map((el) => el.textContent),
    ["Neighbor 1"],
    "no playing track → the chain starts at the column itself",
  );
});

test("shelf keyboard: the row list is one Tab stop and arrows wrap inside it", async (t) => {
  const f = mount(t, {
    genres: ["House", "Dub", "Ska"],
    extra: withNeighbors,
  });
  await flush();
  f.shelf.deep();
  await flush();
  const rows = f.shelf.root.all("wtg-shelf-row");
  assert.equal(rows.length, 5);
  assert.deepEqual(
    rows.map((r) => r.tabIndex),
    [0, -1, -1, -1, -1],
  );
  rows[0].focus();
  assert.equal(rows[0].press("ArrowUp").defaultPrevented, true);
  assert.equal(document.activeElement, rows[4]);
  assert.deepEqual(
    rows.map((r) => r.tabIndex),
    [-1, -1, -1, -1, 0],
  );
  rows[4].press("ArrowDown");
  assert.equal(document.activeElement, rows[0]);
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

test("2.77: a play the shelf asked for keeps the chain; a foreign change resets it", async (t) => {
  const rows = tracks(6);
  const played = [];
  const columns = {
    lang: "tr",
    cover: () =>
      Object.assign(document.createElement("div"), {
        className: "wtg-col-cover",
      }),
    play: (uri) => played.push(uri),
  };
  const f = mount(t, { extra: { ...withNeighbors, columns } });
  f.shelf.setModel(
    shelfModel("spotify:track:a", ["House"], { ...withNeighbors, columns }),
  );
  // Open the flyout; the row click below is the only way a column appears.
  f.shelf.root.find("wtg-shelf-toggle").click();
  await flush();
  const root = f.shelf.root;
  // The row opens the column (no play), the column's `Çal` plays.
  assert.deepEqual(played, []);
  root.all("wtg-shelf-row")[0].click();
  assert.deepEqual(played, []);
  assert.equal(root.all("wtg-col").length, 1, "the column is in the chain");
  root.all("wtg-col-btn")[0].click();
  assert.deepEqual(played, [rows[0].uri]);
  // The host reports the URI the shelf asked for: the chain survives.
  f.shelf.setModel(
    shelfModel(rows[0].uri, ["House"], { ...withNeighbors, columns }),
  );
  assert.equal(
    root.all("wtg-col").length,
    1,
    "the column the click opened survives its own play",
  );
  // A change the shelf did not ask for still invalidates the rings.
  f.shelf.setModel(
    shelfModel("spotify:track:elsewhere", ["House"], {
      ...withNeighbors,
      columns,
    }),
  );
  assert.equal(
    root.all("wtg-col").length,
    0,
    "a foreign skip resets the chain",
  );
});
