import test from "node:test";
import assert from "node:assert/strict";
import { loadShelf, shelfDom, shelfModel, flush } from "./shelf-harness.mjs";
const { createShelf } = await loadShelf();
test("seed recommendations are an explicit, local disclosure tree", async (t) => {
  const { storage } = shelfDom(t);
  const shelf = createShelf(() => storage);
  const calls = [];
  const model = shelfModel("spotify:track:moving", ["Electronic"], {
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
