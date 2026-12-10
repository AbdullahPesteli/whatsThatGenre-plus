// 2.73 — the «why this track» label and the definition's «EN» tag. The model
// carried `reason` since 2.62 and `definitionLang` since 2.72; until 2.73 the
// shelf drew neither, so the user could not see why a row was suggested nor in
// which language the definition was written.
import test from "node:test";
import assert from "node:assert/strict";
import { flush, loadShelf, shelfDom, shelfModel } from "./shelf-harness.mjs";

const { createShelf } = await loadShelf();

function mount(t, { saved, genres = ["House", "Dub"], extra, lang } = {}) {
  const dom = shelfDom(t, { saved });
  const shelf = createShelf(() => dom.storage);
  shelf.show(true);
  const model = shelfModel("spotify:track:a", genres, {
    ...(lang ? { lang } : {}),
    ...extra,
  });
  shelf.setModel(model);
  return { ...dom, shelf, model, at: () => shelf.root.dataset.state };
}

// Six rows, three of them with the evidence that put them there.
const SIX = [
  {
    uri: "spotify:track:0000000000000000000001",
    name: "Harbour Lights",
    artist: "Kaya",
    duration: 185_000,
    reason: "Aynı albüm",
  },
  {
    uri: "spotify:track:0000000000000000000002",
    name: "Second Wind",
    artist: "Kaya",
    duration: 190_000,
    reason: "Benzer sanatçı · Spotify",
  },
  {
    uri: "spotify:track:0000000000000000000003",
    name: "Third Rail",
    artist: "Deniz",
    duration: 200_000,
  },
  {
    uri: "spotify:track:0000000000000000000004",
    name: "Fourth Floor",
    artist: "Deniz",
    duration: 205_000,
    reason: "Ortak ince tür · MB",
  },
  {
    uri: "spotify:track:0000000000000000000005",
    name: "Fifth Avenue",
    artist: "Emin",
    duration: 210_000,
  },
  {
    uri: "spotify:track:0000000000000000000006",
    name: "Sixth Sense",
    artist: "Emin",
    duration: 215_000,
  },
];
const sixNeighbors = { neighbors: async () => SIX };

test("2.83: a row draws its own evidence — shortened, never the source name", async (t) => {
  const f = mount(t, { extra: sixNeighbors });
  f.shelf.select("House");
  await flush();
  const root = f.shelf.root;
  assert.equal(root.all("wtg-shelf-row").length, 5, "S2 draws five rows");
  assert.deepEqual(
    root.all("wtg-shelf-reason").map((el) => el.textContent),
    ["Aynı albüm", "Benzer sanatçı", "Ortak ince tür"],
    "«Benzer sanatçı · Spotify» → «Benzer sanatçı»: the source is named once",
  );
  // The label is not a new line in the row: it sits on the artist line.
  const second = root.all("wtg-shelf-row")[1];
  const text = second.find("wtg-shelf-tx");
  assert.equal(text.children.length, 2, "name + one artist line");
  assert.equal(text.children[0].tagName, "b");
  assert.equal(text.children[1].className, "wtg-shelf-sub");
  assert.deepEqual(
    text.children[1].children.map((el) => [el.className, el.textContent]),
    [
      ["wtg-shelf-by", "Kaya"],
      ["wtg-shelf-dot", " · "],
      ["wtg-shelf-reason", "Benzer sanatçı"],
    ],
  );
  // A row with no evidence draws no label at all — never a guess.
  assert.equal(
    root.all("wtg-shelf-row")[2].find("wtg-shelf-reason"),
    undefined,
  );
  assert.equal(
    root.all("wtg-shelf-row")[2].find("wtg-shelf-sub").textContent,
    "Deniz",
  );
});

test("2.83: S3 draws the same label on the same rows", async (t) => {
  const f = mount(t, { extra: sixNeighbors });
  f.shelf.select("House");
  f.shelf.deep();
  await flush();
  const root = f.shelf.root;
  assert.equal(root.all("wtg-shelf-row").length, 5, "S3 draws five rows");
  assert.deepEqual(
    root.all("wtg-shelf-reason").map((el) => el.textContent),
    ["Aynı albüm", "Benzer sanatçı", "Ortak ince tür"],
  );
});

test("2.73: the row's accessible name says the track, the artist and why", async (t) => {
  const f = mount(t, { extra: sixNeighbors });
  f.shelf.select("House");
  await flush();
  const rows = f.shelf.root.all("wtg-shelf-row");
  assert.equal(
    rows[0].getAttribute("aria-label"),
    "Harbour Lights — Kaya — neden: Aynı albüm",
  );
  assert.equal(
    rows[1].getAttribute("aria-label"),
    "Second Wind — Kaya — neden: Benzer sanatçı · Spotify",
  );
  // No evidence, no claim: the name stays the track and its artist.
  assert.equal(rows[2].getAttribute("aria-label"), "Third Rail — Deniz");
  // A row without an artist says only its own name.
  const bare = { ...SIX[2], artist: undefined };
  const g = mount(t, { extra: { neighbors: async () => [bare] } });
  g.shelf.select("House");
  await flush();
  assert.equal(
    g.shelf.root.all("wtg-shelf-row")[0].getAttribute("aria-label"),
    "Third Rail",
  );
});

test("2.73: an English interface asks «why», the label itself is unchanged", async (t) => {
  const f = mount(t, { lang: "en", extra: sixNeighbors });
  f.shelf.select("House");
  await flush();
  const rows = f.shelf.root.all("wtg-shelf-row");
  assert.equal(
    rows[0].getAttribute("aria-label"),
    "Harbour Lights — Kaya — why: Aynı albüm",
    "the label is the model's text; only the connective word is translated",
  );
});

test("2.83: the flyout draws the provenance line, not a definition and not «EN»", (t) => {
  // SPEC §6: the why line is «Deezer etiketi · geçmişinde N parça». The genre
  // definition keeps its home in the genre card; the flyout draws no second
  // paragraph and no language tag.
  const f = mount(t, {
    genres: [
      {
        name: "House",
        note: "Chicago warehouses, 1980s.",
        definitionLang: "en",
        source: "Deezer",
        count: 9,
      },
      {
        name: "Dub",
        note: "Reggae'nin stüdyo alt türü.",
        definitionLang: "tr",
      },
    ],
  });
  f.shelf.select("House");
  assert.equal(f.shelf.root.find("wtg-shelf-desc"), undefined);
  assert.equal(f.shelf.root.find("wtg-shelf-en"), undefined);
  assert.equal(
    f.shelf.root.find("wtg-shelf-why").textContent,
    "Deezer etiketi · geçmişinde 9 parça",
  );
  f.shelf.select("Dub");
  // A genre without a source says where it came from; the count is not invented.
  assert.equal(f.shelf.root.find("wtg-shelf-why").textContent, "Sanatçı türü");
});
