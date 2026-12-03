import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const { outputFiles } = await build({
  entryPoints: [
    fileURLToPath(new URL("../sources/family-evidence.ts", import.meta.url)),
  ],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { rankFamilyGenres, mergeFamilyRows } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);

test("a high-vote House parent cannot displace French House from the same source", () => {
  const ranked = rankFamilyGenres(
    ["house", "french house", "electronic"].map((name) => ({
      name,
      source: "MusicBrainz",
    })),
  );
  assert.deepEqual(
    ranked.map((x) => [x.name, x.broad]),
    [
      ["french house", false],
      ["house", true],
      ["electronic", true],
    ],
  );
});

const vectors = [
  ["Pop", "Apple Music", "French House", "Discogs"],
  ["Dance", "Apple Music", "House", "MusicBrainz"],
  ["Rock", "Spotify", "Indie Rock", "Last.fm"],
  ["Electronic", "Discogs", "Ambient Techno", "Spotify"],
  ["Hip Hop", "Apple Music", "Jazz Rap", "MusicBrainz"],
  ["R&B/Soul", "Apple Music", "Neo Soul", "Last.fm"],
  ["Alternative", "Apple Music", "Dream Pop", "Spotify"],
  ["Jazz", "MusicBrainz", "Bebop", "Discogs"],
];
for (const [broad, lower, fine, higher] of vectors)
  test(`${fine} precedes ${broad}`, () => {
    const result = rankFamilyGenres([
      { name: broad, source: lower },
      { name: fine, source: higher },
    ]);
    assert.deepEqual(
      result.map((x) => [x.name, x.source, x.broad]),
      [
        [fine, higher, false],
        [broad, lower, true],
      ],
    );
  });

test("same concept keeps the finest provider; provider preference is deterministic", () => {
  const sources = [
    "Apple Music",
    "Spotify",
    "Last.fm",
    "MusicBrainz",
    "Discogs",
  ];
  assert.equal(
    rankFamilyGenres(
      sources.map((source, i) => ({
        name: i % 2 ? "French-House" : "French House",
        source,
      })),
    ).length,
    1,
  );
  assert.equal(
    rankFamilyGenres(
      sources.map((source) => ({ name: "French House", source })),
    )[0].source,
    "Discogs",
  );
  assert.deepEqual(
    rankFamilyGenres(
      sources.map((source, i) => ({ name: `Microstyle ${i}`, source })),
    )
      .slice(0, 4)
      .map((x) => x.source),
    sources.slice(1).reverse(),
  );
});

for (const key of ["spotifyId", "uri"])
  test(`family merges by ${key}, not names`, () => {
    const fine = {
      [key]: "canonical",
      name: "Original credit",
      reason: "fine",
    };
    const label = {
      [key]: "canonical",
      name: "Alternate credit",
      reason: "label",
    };
    const homonym = {
      [key]: "different",
      name: "Alternate credit",
      reason: "fine",
    };
    assert.deepEqual(mergeFamilyRows([fine, label, homonym], key), [
      label,
      homonym,
    ]);
  });
