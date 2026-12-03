import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
const path = "src/sources/chip-union.ts";
const {
  outputFiles: [file],
} = await build({
  entryPoints: [path],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { createChipUnion } = await import(
  `data:text/javascript;base64,${Buffer.from(file.contents).toString("base64")}`
);
const track = (i, extra = {}) => ({
  title: `Track ${i}`,
  album: "Studio",
  artist: "Artist",
  artistId: "A".repeat(22),
  albumUri: `spotify:album:${"B".repeat(22)}`,
  uri: `spotify:track:${String(i).padStart(22, "0")}`,
  ...extra,
});
const result = (name, source = "MusicBrainz") => ({
  genres: [name],
  source,
  confidence: 0.95,
});
const names = (chips) => chips.map((chip) => chip.name).sort();

test("verified studio siblings union their labels and retain per-chip provenance", () => {
  const chips = createChipUnion(),
    a = result("Pop", "Apple Music"),
    b = result("House");
  chips(track(1), a);
  const union = chips(track(2), b);
  assert.deepEqual(names(union), ["House", "Pop"]);
  assert.equal(
    union.find((chip) => chip.name === "Pop").result.source,
    "Apple Music",
  );
  assert.deepEqual(names(chips(track(1), a)), ["House", "Pop"]);
  assert.deepEqual(a.genres, ["Pop"]);
});

test("manual, local, live, DJ mixes, missing and unequal identities do not enter the union", () => {
  const chips = createChipUnion();
  chips(track(1), result("Pop"));
  for (const [overrides, source] of [
    [{}, "manual"],
    [{}, "local"],
    [{ title: "Track 2 (Live at Wembley)" }],
    [{ album: "Studio (DJ Mix)" }],
    [{ album: "Studio (Live)" }],
    [{ artistId: undefined }],
    [{ albumUri: undefined }],
    [{ artistId: "C".repeat(22) }],
    [{ albumUri: `spotify:album:${"D".repeat(22)}` }],
  ]) {
    assert.deepEqual(
      names(chips(track(2, overrides), result("Jazz", source))),
      ["Jazz"],
    );
    assert.deepEqual(names(chips(track(1), result("Pop"))), ["Pop"]);
  }
});

test("a refreshed sibling replaces stale evidence, not its old labels", () => {
  const chips = createChipUnion();
  chips(track(1), result("Pop"));
  chips(track(2), result("Rock"));
  assert.deepEqual(names(chips(track(2), result("House"))), ["House", "Pop"]);
});
