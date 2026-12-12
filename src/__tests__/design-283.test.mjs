// 2.83 — the design card's own contracts, on the production modules.
//
//   * one reading path: genre name, one why line, five 52 px rows, one link
//   * the suggestion chain lives ABOVE the columns, never inside the flyout
//   * one primary action per surface; every secondary action still runs
import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import {
  flush,
  loadShelf,
  shelfDom,
  shelfModel,
  tracks,
} from "./shelf-harness.mjs";

const { createShelf, shortReason, OPEN_ROWS, DEEP_ROWS } = await loadShelf();
const { outputFiles } = buildSync({
  entryPoints: [new URL("../flyout-columns.ts", import.meta.url).pathname],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { createColumns, MAX_CHAIN, NARROW_WIDTH } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const KEY = "wtg:shelf-state";

function mount(t, { genres = ["House"], extra = {}, width = 1280 } = {}) {
  const dom = shelfDom(t, { saved: { [KEY]: "open" } });
  globalThis.window.innerWidth = width;
  globalThis.window.innerHeight = 900;
  const shelf = createShelf(() => dom.storage);
  shelf.show(true);
  const model = shelfModel("spotify:track:a", genres, extra);
  shelf.setModel(model);
  return { ...dom, shelf, model };
}
const track = (n, extra = {}) => ({
  uri: `spotify:track:${String(n).padStart(22, "0")}`,
  name: `Track ${n}`,
  artist: `Artist ${n}`,
  artistId: String(n).padStart(22, "0"),
  ...extra,
});

test("2.83 shortReason: the row keeps the evidence, never the source name", () => {
  assert.equal(shortReason("Benzer sanatçı · Spotify"), "Benzer sanatçı");
  assert.equal(shortReason("Ortak ince tür · MB"), "Ortak ince tür");
  assert.equal(shortReason("Aynı albüm"), "Aynı albüm");
  assert.equal(shortReason(undefined), undefined);
  assert.equal(shortReason("  "), undefined);
});

test("2.83 flyout: five 52 px rows, artist · shortened evidence, no duration", async (t) => {
  const rows = [
    track(1, { reason: "Benzer sanatçı · Spotify", duration: 185_000 }),
    ...tracks(5),
  ];
  const f = mount(t, { extra: { neighbors: async () => rows } });
  await flush();

  await flush();
  const root = f.shelf.root;
  assert.equal(OPEN_ROWS, 5);
  assert.equal(DEEP_ROWS, 5);
  const drawn = root.all("wtg-shelf-row");
  assert.equal(drawn.length, 5);
  assert.equal(drawn[0].find("wtg-shelf-du"), undefined, "no duration slot");
  assert.deepEqual(
    drawn[0].find("wtg-shelf-sub").children.map((el) => el.textContent),
    ["Artist 1", " · ", "Benzer sanatçı"],
  );
  // The flyout's own parts, in reading order.
  const flyout = root.find("wtg-shelf-open");
  const parts = flyout.children.map((el) => `${el.className}`);
  assert.deepEqual(parts, [
    "wtg-shelf-head",
    "wtg-shelf-why",
    "wtg-shelf-why wtg-shelf-scope",
    "wtg-shelf-segment",
    "wtg-shelf-lbl",
    "wtg-shelf-nbrs",
    "wtg-shelf-foot",
  ]);
  assert.equal(flyout.children[4].className, "wtg-shelf-lbl");
  assert.equal(flyout.children[4].textContent, "Yakın parçalar");
});

test("2.83 flyout `…`: radio and neighbours keep their jobs", async (t) => {
  const fired = [];
  const f = mount(t, {
    extra: {
      neighbors: async () => tracks(6),
      radio: () => fired.push("radio"),
      columns: {
        lang: "tr",
        cover: () => document.createElement("div"),
        play: (uri) => fired.push(uri),
      },
    },
  });
  await flush();

  await flush();
  const root = f.shelf.root;
  assert.equal(root.find("wtg-shelf-mm"), undefined);
  const radio = root.find("wtg-shelf-radio");
  assert.equal(radio.textContent, "Parça radyosunu başlat");
  radio.click();
  assert.deepEqual(fired, ["radio"]);
  const segment = () => root.find("wtg-shelf-segment").children;
  segment()[1].click();
  assert.equal(root.all("wtg-col").filter((el) => el.dataset.kind).length, 0);
  assert.equal(segment()[1].getAttribute("aria-pressed"), "true");
  segment()[0].click();
  assert.equal(root.all("wtg-col").filter((el) => el.dataset.kind).length, 0);
  root.all("wtg-shelf-row")[0].click();
  await flush();
  assert.equal(
    root.all("wtg-col").filter((el) => el.dataset.kind === "track").length,
    1,
  );
  assert.equal(root.all("wtg-col").length, 1);
  assert.equal(root.all("wtg-col")[0].dataset.kind, "track");
});

test("2.83 «Tür kartı →» is the flyout's one secondary link", async (t) => {
  const f = mount(t);

  const root = f.shelf.root;
  const card = root.find("wtg-shelf-card");
  assert.equal(card.title, "Tür kartı");
  // The three-button strip is gone.
  assert.equal(root.find("wtg-shelf-acts"), undefined);
  card.click();
  assert.deepEqual(f.model.explored, ["House"]);
});

test("2.83 chain sits above the columns and never inside the flyout", async (t) => {
  const f = mount(t, {
    extra: {
      neighbors: async () => tracks(6),
      columns: {
        lang: "tr",
        cover: () => document.createElement("div"),
        play: () => {},
      },
    },
  });
  await flush();

  await flush();
  const root = f.shelf.root;
  root.all("wtg-shelf-row")[0].click();
  await flush();
  const flyout = root.find("wtg-shelf-open");
  assert.equal(
    flyout.find("wtg-crumb"),
    undefined,
    "no chain inside the flyout",
  );
  const cols = root.find("wtg-shelf-cols");
  assert.equal(cols.children[0].className, "wtg-cols-chain");
  assert.equal(cols.children[1].className, "wtg-cols-body");
  assert.deepEqual(
    cols.children[0].all("wtg-crumb").map((el) => el.textContent),
    ["Neighbor 1"],
  );
});

test("2.83 narrow chain: the back ring and the last two rings", async (t) => {
  const f = mount(t, { width: 700 });

  const cols = createColumns(
    () => ({
      lang: "tr",
      cover: () => document.createElement("div"),
    }),
    () => {},
  );
  cols.setReference("Now Playing");
  cols.setWidths({ available: 684, flyout: 340, width: 700 });
  cols.openGenre({ name: "Dub", label: "Dub" });
  cols.openArtist({ id: "a1", name: "Artist 1" });
  cols.openTrack(track(1));
  assert.equal(cols.count(), 3);
  const chain = cols.root.find("wtg-cols-chain");
  assert.ok(chain.find("wtg-cols-back"), "the 28 px back ring is drawn");
  assert.deepEqual(
    chain.all("wtg-crumb").map((el) => el.textContent),
    ["Artist 1", "Track 1"],
    "only the last two rings",
  );
  // …and the wide chain drops the back ring and keeps every ring.
  cols.setWidths({ available: 1200, flyout: 340, width: 1400 });
  assert.equal(cols.root.find("wtg-cols-back"), undefined);
  assert.equal(cols.root.all("wtg-crumb").length, 3);
  assert.ok(MAX_CHAIN >= 3);
  assert.ok(NARROW_WIDTH > 0);
});

test("2.83 track column: one Çal, one `…`, and «Ortak» only with real genres", async (t) => {
  const calls = [];
  const columns = {
    lang: "tr",
    cover: () => document.createElement("div"),
    play: (uri) => calls.push(["play", uri]),
    queue: (uri) => calls.push(["queue", uri]),
    radio: (uri) => calls.push(["radio", uri]),
    reference: async (value) => {
      calls.push(["reference", value.uri]);
      return [];
    },
  };
  const f = mount(t, { extra: { neighbors: async () => tracks(6), columns } });
  await flush();

  await flush();
  const root = f.shelf.root;
  root.all("wtg-shelf-row")[0].click();
  await flush();
  const column = root.all("wtg-col")[0];
  // Exactly one filled primary and one `…` trigger.
  assert.equal(column.all("wtg-col-primary").length, 1);
  assert.equal(column.find("wtg-col-primary").textContent, "Çal");
  assert.equal(column.all("wtg-col-btn").length, 1, "no button grid left");
  assert.deepEqual(
    column.all("wtg-col-mi").map((el) => el.title),
    ["Sıraya ekle", "Parça radyosu", "Buradan devam et"],
  );
  // No genres on the row → no «Ortak» heading, never a guess.
  assert.equal(column.find("wtg-col-shared"), undefined);
  assert.equal(column.find("wtg-col-chip"), undefined);
  column.find("wtg-col-primary").click();
  assert.deepEqual(calls, [["play", `spotify:track:${"0".repeat(21)}1`]]);
});

test("2.83 artist column: Geçmişinde rows, Türler chips, no avatar/profile", async (t) => {
  const picked = [];
  const columns = {
    lang: "tr",
    cover: () => document.createElement("div"),
    onGenre: (entry) => picked.push(entry.name),
    artist: async () => ({
      artist: { id: "a7", name: "Uyama Hiroto", image: "x" },
      genres: [{ name: "Jazz-Hop", label: "Jazz-Hop" }],
      topTracks: [1, 2, 3, 4, 5].map((n) => track(n)),
      similar: [{ id: "a11", name: "Similar 11" }],
    }),
    profile: () => picked.push("profile"),
  };
  const f = mount(t, {
    extra: {
      neighbors: async () =>
        tracks(6).map((row, i) => ({ ...row, artistId: `a${i}` })),
      columns,
    },
  });
  await flush();

  await flush();
  const root = f.shelf.root;
  root.all("wtg-shelf-row")[0].click();
  await flush();
  root.find("wtg-col-link").click();
  await flush();
  const column = root.all("wtg-col").find((el) => el.dataset.kind === "artist");
  assert.equal(column.find("wtg-cols-kind").textContent, "Sanatçı");
  assert.equal(column.find("wtg-col-title").textContent, "Uyama Hiroto");
  assert.equal(column.find("wtg-col-avatar"), undefined, "no avatar (Jack 6)");
  assert.equal(column.find("wtg-col-person"), undefined, "no similar list");
  assert.equal(
    column.all("wtg-col-row").filter((row) => row.has("wtg-col-hist")).length,
    4,
    "four history rows",
  );
  assert.deepEqual(
    [...column.find("wtg-col-chips").children].map((el) => el.textContent),
    ["Jazz-Hop"],
  );
  column.find("wtg-col-chip").click();
  await flush();
  // The shelf owns the switch: the chip's genre gets its own column (and turns
  // the flyout to it when the track carries it).
  assert.equal(
    root.all("wtg-col").some((el) => el.dataset.kind === "genre"),
    true,
  );
  assert.equal(column.all("wtg-col-btn").length, 0, "no «Profile git»");
});

test("the breadcrumb is a hierarchy, not five successive track selections", async (t) => {
  const rows = Array.from({ length: 5 }, (_, i) => track(i + 1));
  const { shelf } = mount(t, { extra: { neighbors: async () => rows } });
  await flush();
  for (const row of shelf.root.all("wtg-shelf-row")) row.click();
  const crumbs = shelf.root.all("wtg-crumb").map((node) => node.textContent);
  assert.deepEqual(crumbs, ["Track 5"]);
  assert.equal(new Set(crumbs).size, crumbs.length);
});
