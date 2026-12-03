import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
const {
  outputFiles: [file],
} = await build({
  stdin: {
    contents:
      'export {readFamilyCatalog} from "./src/sources/family-catalog"; export {normalizeGenreName} from "./src/sources/genre-info";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { readFamilyCatalog, normalizeGenreName } = await import(
  `data:text/javascript;base64,${Buffer.from(file.contents).toString("base64")}`
);
test("family catalog never contacts anonymous Discogs, including on empty MusicBrainz results", async () => {
  const hosts = [];
  const family = readFamilyCatalog(
    {
      artist: "Radiohead",
      title: "Airbag",
      album: "OK Computer",
      durationMs: 284000,
    },
    {
      fetch: async (url) => {
        hosts.push(new URL(url).hostname);
        return Response.json({
          recordings: [],
          results: [{ title: "Radiohead - OK Computer", style: ["Rock"] }],
        });
      },
    },
    new AbortController().signal,
  );
  assert.deepEqual(await family.genres, []);
  assert.deepEqual(await family.neighborhood, []);
  assert.ok(hosts.includes("musicbrainz.org"));
  assert.ok(!hosts.includes("api.discogs.com"), hosts.join(", "));
});
test("Musicalyst uses measured aliases without making dead spelling requests", () => {
  assert.deepEqual(normalizeGenreName("House Music"), ["house"]);
  assert.deepEqual(normalizeGenreName("R&B"), ["rb"]);
  assert.deepEqual(normalizeGenreName("Deep House"), ["deep-house"]);
  assert.deepEqual(normalizeGenreName("A New Genre"), [
    "a-new-genre",
    "anewgenre",
  ]);
});
