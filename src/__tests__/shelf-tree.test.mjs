import test from "node:test";
import assert from "node:assert/strict";
import { loadShelf, shelfDom, shelfModel, flush } from "./shelf-harness.mjs";
const { createShelf } = await loadShelf();
function roosevelt(calls = []) {
  return shelfModel("spotify:track:moving", ["Electronic"], {
    trackName: "Moving On",
    seedArtistId: "roosevelt",
    neighbors: async () => {
      calls.push("neighbors");
      return [
        {
          uri: "spotify:track:strangers",
          name: "Strangers",
          artist: "Roosevelt",
          artistId: "roosevelt",
        },
        {
          uri: "spotify:track:sometimes",
          name: "Sometimes",
          artist: "Miami Horror",
          artistId: "miami",
        },
        {
          uri: "spotify:track:unwind",
          name: "Unwind",
          artist: "Paco Versailles",
          artistId: "paco",
        },
        { uri: "spotify:track:unknown", name: "Unknown", artist: "Unknown" },
      ];
    },
    radio: () => calls.push("radio"),
    play: () => calls.push("play"),
  });
}

for (const lang of ["tr", "en"]) {
  test(`reports same-artist evidence (${lang})`, async (t) => {
    const { storage } = shelfDom(t);
    const shelf = createShelf(() => storage);
    shelf.setModel({ ...roosevelt(), lang });
    shelf.select("Electronic");
    await flush();
    const row = shelf.root.find("wtg-shelf-nbrs").children[0];
    assert.equal(row.title, "Strangers");
    assert.equal(
      row.find("wtg-shelf-reason")?.textContent,
      lang === "tr" ? "Aynı sanatçı" : "Same artist",
    );
  });
}

test("Miami Horror branch opens the exact genre / artist / track path", async (t) => {
  const { storage } = shelfDom(t);
  const shelf = createShelf(() => storage);
  const model = roosevelt();
  const played = [];
  shelf.setModel({
    ...model,
    columns: {
      lang: "tr",
      cover: model.cover,
      play: (uri) => played.push(uri),
    },
  });
  shelf.select("Electronic");
  await flush();
  shelf.root.find("wtg-shelf-segment").children[1].click();
  shelf.root.find("wtg-shelf-nbrs").children[0].children[0].click();
  shelf.root.find("wtg-shelf-branch").find("wtg-col-row").click();
  const rings = () =>
    shelf.root
      .find("wtg-cols-rings")
      .children.filter((node) => node.className === "wtg-crumb");
  assert.deepEqual(
    rings().map((node) => node.textContent),
    ["Electronic", "Miami Horror", "Sometimes"],
  );
  const play = shelf.root
    .find("wtg-cols-body")
    .children.at(-1)
    .find("wtg-col-btn");
  play.click();
  assert.deepEqual(played, ["spotify:track:sometimes"]);
  rings()[1].click();
  assert.deepEqual(
    rings().map((node) => node.textContent),
    ["Electronic", "Miami Horror"],
  );
  rings()[0].click();
  assert.deepEqual(
    rings().map((node) => node.textContent),
    ["Electronic"],
  );
});
test("seed recommendations are an explicit, local disclosure tree", async (t) => {
  const { storage } = shelfDom(t);
  const shelf = createShelf(() => storage);
  const calls = [];
  const model = roosevelt(calls);
  shelf.setModel(model);
  shelf.select("Electronic");
  await flush();
  const find = (css) => shelf.root.find(css);
  assert.ok(find("wtg-shelf-segment"));
  assert.ok(!find("wtg-shelf-mm"));
  assert.match(shelf.root.textContent, /Strangers/);
  const switchTo = (i) => find("wtg-shelf-segment").children[i].click();
  switchTo(1);
  assert.doesNotMatch(
    find("wtg-shelf-nbrs").textContent,
    /Roosevelt|Unknown|Sometimes/,
  );
  const branch = () => find("wtg-shelf-nbrs").children[0].children[0];
  branch().click();
  assert.equal(branch().getAttribute("aria-expanded"), "true");
  assert.match(
    find("wtg-shelf-nbrs").textContent,
    /Miami HorrorSometimes|Miami Horror.*Sometimes/,
  );
  assert.match(find("wtg-shelf-nbrs").textContent, /Paco Versailles/);
  assert.equal(document.activeElement, branch());
  branch().click();
  assert.equal(branch().getAttribute("aria-expanded"), "false");
  assert.deepEqual(calls, ["neighbors"]);
  find("wtg-shelf-radio").click();
  assert.deepEqual(calls, ["neighbors", "radio"]);
  assert.equal(
    find("wtg-shelf-segment").children[1].getAttribute("aria-pressed"),
    "true",
  );
  switchTo(0);
  assert.match(shelf.root.textContent, /Strangers/);
});
