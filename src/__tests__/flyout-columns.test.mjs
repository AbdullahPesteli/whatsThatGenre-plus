import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { shelfDom } from "./shelf-harness.mjs";

// 2.74: the flyout's child columns. The flyout is the chain's left column, a
// click grows a 300 px column to its right, three are visible at most, Esc and
// ← close one at a time, and every field is drawn only from the host's data.
const { outputFiles } = buildSync({
  entryPoints: [new URL("../flyout-columns.ts", import.meta.url).pathname],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const {
  createColumns,
  COLUMN_WIDTH,
  FLYOUT_WIDTH,
  VISIBLE_COLUMNS,
  MAX_CHAIN,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const flush = () => new Promise(setImmediate);
const track = (n) => ({
  uri: `spotify:track:${String(n).padStart(22, "0")}`,
  name: `Track ${n}`,
  artist: `Artist ${n}`,
  artistId: String(n).padStart(22, "0"),
  duration: 185_000,
});
const artist = (n) => ({
  id: String(n).padStart(22, "0"),
  name: `Artist ${n}`,
});

/** A host that answers like the product's providers do, or not at all. */
function source(extra = {}) {
  return {
    lang: "tr",
    cover: (_image, _fallback, css) => {
      const node = document.createElement("div");
      node.className = css;
      return node;
    },
    playing: track(1),
    ...extra,
  };
}

function mount(t, host) {
  const dom = shelfDom(t);
  const cols = createColumns(() => host);
  return { ...dom, cols };
}

const columns = (cols) => cols.root.all("wtg-col");
const rings = (cols) => cols.root.all("wtg-crumb").map((el) => el.textContent);

test("2.83 widths: flyout 340, column 280, three visible", () => {
  assert.equal(FLYOUT_WIDTH, 340);
  assert.equal(COLUMN_WIDTH, 280);
  assert.equal(VISIBLE_COLUMNS, 3);
  assert.equal(MAX_CHAIN, 10);
});

test("2.83 track column: label, 56 px cover, name, artist link, one Çal + `…`", (t) => {
  const { cols } = mount(t, source({ play: () => {}, queue: () => {} }));
  cols.openTrack(track(2));
  const [column] = columns(cols);
  assert.equal(column.dataset.kind, "track");
  assert.equal(cols.root.dataset.count, "1");
  // The column's own label is one word (SPEC §6); the name is the hero.
  assert.equal(column.find("wtg-cols-kind").textContent, "Parça");
  assert.equal(column.find("wtg-col-h").textContent, "Track 2");
  assert.equal(column.find("wtg-col-link").textContent, "Artist 2");
  // No duration line: the column is name → artist → Çal.
  assert.deepEqual(
    column.all("wtg-col-sub").map((el) => el.textContent),
    [],
  );
  // One primary and one `…` — the duration/action grid is gone.
  assert.equal(column.find("wtg-col-primary").textContent, "Çal");
  assert.ok(column.find("wtg-col-more"), "the `…` menu trigger is drawn");
  // The artist name is a button that grows the artist's own column.
  const link = column.find("wtg-col-link");
  link.click();
  assert.equal(cols.count(), 2);
  assert.equal(columns(cols)[1].dataset.kind, "artist");
});

test("2.83 track column: Sıraya ekle / Parça radyosu / Buradan devam et live in `…`", async (t) => {
  const calls = [];
  const { cols } = mount(
    t,
    source({
      queue: (uri) => calls.push(["queue", uri]),
      radio: (uri) => calls.push(["radio", uri]),
      reference: async (value) => {
        calls.push(["reference", value.uri]);
        return [track(31)];
      },
    }),
  );
  cols.openTrack(track(2));
  const [column] = columns(cols);
  const items = column.all("wtg-col-mi");
  assert.deepEqual(
    items.map((el) => el.title),
    ["Sıraya ekle", "Parça radyosu", "Buradan devam et"],
  );
  items[0].click();
  assert.deepEqual(calls, [["queue", track(2).uri]]);
  items[1].click();
  assert.deepEqual(calls.at(-1), ["radio", track(2).uri]);
  items[2].click();
  await flush();
  assert.deepEqual(calls.at(-1), ["reference", track(2).uri]);
  assert.equal(cols.count(), 2);
});

test("2.83 artist column: Geçmişinde four rows and Türler chips, no avatar", async (t) => {
  const { cols } = mount(
    t,
    source({
      artist: async () => ({
        artist: { id: "7".repeat(22), name: "Uyama Hiroto", image: "x" },
        genres: [{ name: "Jazz-Hop", label: "Jazz-Hop" }],
        topTracks: [1, 2, 3, 4, 5, 6].map(track),
        similar: [11, 12, 13, 14, 15].map(artist),
      }),
    }),
  );
  cols.openArtist(artist(7));
  await flush();
  const column = columns(cols)[0];
  assert.equal(column.dataset.kind, "artist");
  assert.equal(column.find("wtg-cols-kind").textContent, "Sanatçı");
  // The name is the hero, 20/24 in the stylesheet; no letter avatar (Jack 6).
  assert.equal(column.find("wtg-col-title").textContent, "Uyama Hiroto");
  assert.equal(column.find("wtg-col-avatar"), undefined);
  // Four history rows, never six, and no similar-artist list.
  assert.equal(
    column.all("wtg-col-row").filter((row) => /^Track/.test(row.title)).length,
    4,
  );
  assert.equal(column.all("wtg-col-person").length, 0);
  assert.deepEqual(
    column.all("wtg-col-chip").map((el) => el.textContent),
    ["Jazz-Hop"],
  );
  // A history row opens its own track column.
  column
    .all("wtg-col-row")
    .find((row) => row.title === "Track 1")
    .click();
  assert.equal(cols.count(), 2);
  assert.equal(columns(cols)[1].dataset.kind, "track");
});

test("2.83 artist column: the Türler chip closes the loop through the shelf", async (t) => {
  const picked = [];
  const { cols } = mount(
    t,
    source({
      onGenre: (genre) => picked.push(genre.name),
      artist: async () => ({
        artist: { id: "7".repeat(22), name: "Uyama Hiroto" },
        genres: [{ name: "Jazz-Hop", label: "Jazz-Hop" }],
        topTracks: [],
      }),
    }),
  );
  cols.openArtist(artist(7));
  await flush();
  columns(cols)[0].find("wtg-col-chip").click();
  assert.deepEqual(picked, ["Jazz-Hop"]);
});

test("2.74 artist column: an empty answer is a line, not a skeleton", async (t) => {
  let asked = 0;
  const { cols } = mount(
    t,
    source({
      artist: async () => {
        asked++;
        return undefined;
      },
    }),
  );
  cols.openArtist(artist(7));
  await flush();
  const column = columns(cols)[0];
  assert.equal(asked, 1);
  assert.equal(
    column.find("wtg-cols-none").textContent,
    "Burada gösterilecek bir şey yok",
  );
  assert.equal(column.find("wtg-col-name"), undefined);
});

test("2.74 genre column: definition, representatives, related chips, card", async (t) => {
  let card = "";
  const { cols } = mount(
    t,
    source({
      genre: async () => ({
        description: "Japonya'da caz örnekleriyle kurulan hip-hop alt türü.",
        artists: [artist(21), artist(22)],
        related: [{ name: "Trip-Hop", label: "Trip-Hop" }],
      }),
      card: (name) => {
        card = name;
      },
    }),
  );
  cols.openGenre({ name: "Jazz-Hop", label: "Jazz-Hop" });
  await flush();
  const column = columns(cols)[0];
  assert.equal(column.dataset.kind, "genre");
  assert.equal(
    column.find("wtg-col-desc").textContent,
    "Japonya'da caz örnekleriyle kurulan hip-hop alt türü.",
  );
  assert.equal(column.all("wtg-col-person").length, 2);
  assert.deepEqual(
    column.all("wtg-col-chip").map((el) => el.textContent),
    ["Trip-Hop"],
  );
  // The card the column summarizes opens from here too.
  column.all("wtg-col-btn").at(-1).click();
  assert.equal(card, "Jazz-Hop");
});

test("2.74 folding: four clicks keep three columns, the oldest folds", (t) => {
  const { cols } = mount(t, source());
  cols.setReference("Now Playing");
  cols.setWidths({ available: 980, flyout: FLYOUT_WIDTH });
  cols.openTrack(track(1));
  cols.openArtist(artist(2));
  cols.openGenre({ name: "Dub", label: "Dub" });
  assert.equal(cols.count(), 3);
  // Three visible columns means the flyout plus two: the first child folds.
  const shown = columns(cols).filter(
    (col) => col.getAttribute("hidden") === null,
  );
  assert.equal(shown.length, 2);
  assert.equal(columns(cols)[0].getAttribute("hidden"), "");
  // The chain still names every level.
  assert.deepEqual(rings(cols), ["Now Playing", "Track 1", "Artist 2", "Dub"]);
});

test("2.74 narrow window: fewer columns, the chain stays", (t) => {
  const { cols } = mount(t, source());
  cols.setWidths({ available: 700, flyout: FLYOUT_WIDTH });
  cols.openTrack(track(1));
  cols.openArtist(artist(2));
  cols.openGenre({ name: "Dub", label: "Dub" });
  assert.equal(
    columns(cols).filter((col) => col.getAttribute("hidden") === null).length,
    1,
  );
  assert.equal(cols.count(), 3);
  // Wider: everything folds back into view.
  cols.setWidths({ available: 980, flyout: FLYOUT_WIDTH });
  assert.equal(
    columns(cols).filter((col) => col.getAttribute("hidden") === null).length,
    2,
  );
});

test("2.74 Esc: one column at a time, then the chain is empty", (t) => {
  const { cols } = mount(t, source());
  cols.openTrack(track(1));
  cols.openArtist(artist(2));
  assert.equal(cols.closeOne(), true);
  assert.equal(cols.count(), 1);
  assert.equal(cols.closeOne(), true);
  assert.equal(cols.count(), 0);
  // Empty chain: the shelf's own Escape handling takes over.
  assert.equal(cols.closeOne(), false);
  assert.equal(cols.root.dataset.count, "0");
});

test("2.74 chain ring: going back to a level keeps the ones before it", (t) => {
  const { cols } = mount(t, source());
  cols.setReference("Now Playing");
  cols.openTrack(track(1));
  cols.openArtist(artist(2));
  cols.openGenre({ name: "Dub", label: "Dub" });
  const ring = cols.root.all("wtg-crumb")[2];
  assert.equal(ring.textContent, "Artist 2");
  ring.click();
  assert.equal(cols.count(), 2);
  assert.deepEqual(rings(cols), ["Now Playing", "Track 1", "Artist 2"]);
});

test("2.74 chain: ten rings, never eleven", (t) => {
  const { cols } = mount(t, source());
  cols.setReference("Now Playing");
  for (let index = 1; index <= 11; index++) cols.openTrack(track(index));
  assert.equal(cols.count(), MAX_CHAIN);
  assert.equal(rings(cols).length, MAX_CHAIN + 1);
});

test("2.74 first ring: the playing track opens its own column", (t) => {
  const { cols } = mount(t, source());
  cols.setReference("Now Playing");
  // The chain's first ring is drawn once a column exists.
  cols.openGenre({ name: "Dub", label: "Dub" });
  const first = cols.root.all("wtg-crumb")[0];
  assert.equal(first.textContent, "Now Playing");
  first.click();
  assert.equal(cols.count(), 2);
  assert.equal(columns(cols)[1].dataset.kind, "track");
  assert.equal(columns(cols)[1].find("wtg-col-h").textContent, "Track 1");
});

test("2.74 reference: «Buradan devam et» adds a ring, changes no playback", async (t) => {
  const played = [];
  let asked;
  const { cols } = mount(
    t,
    source({
      play: (uri) => played.push(uri),
      reference: async (value) => {
        asked = value.uri;
        return [track(31), track(32)];
      },
    }),
  );
  cols.openTrack(track(2));
  const resume = columns(cols)[0]
    .all("wtg-col-mi")
    .find((button) => button.title === "Buradan devam et");
  assert.ok(resume, "the continue-from action is drawn in the `…` menu");
  resume.click();
  await flush();
  assert.equal(asked, track(2).uri);
  assert.equal(cols.count(), 2);
  assert.equal(columns(cols)[1].dataset.kind, "reference");
  assert.equal(columns(cols)[1].all("wtg-col-row").length, 2);
  assert.deepEqual(
    played,
    [],
    "continuing from a track does not start playback",
  );
  assert.deepEqual(rings(cols).at(-1), "Track 2");
});

test("2.74 no host data: the column is an honest line, never a guess", async (t) => {
  const { cols } = mount(t, source());
  cols.openArtist(artist(9));
  await flush();
  const column = columns(cols)[0];
  assert.equal(
    column.find("wtg-cols-none").textContent,
    "Burada gösterilecek bir şey yok",
  );
  assert.equal(column.all("wtg-col-person").length, 0);
  assert.equal(column.all("wtg-col-row").length, 0);
});
