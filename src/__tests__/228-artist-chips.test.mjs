import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import {
  assertArtistConsistency,
  measureArtistChips,
} from "../../qa/replay-artist-chips.mjs";

const {
  outputFiles: [file],
} = await build({
  stdin: {
    contents: `export * from "./src/sources/chip-union.ts"; export { refreshTrackGenre, refineTrackGenre, resetLookupState } from "./src/utils.ts";`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
});
const api = await import(
  `data:text/javascript;base64,${Buffer.from(file.contents).toString("base64")}`
);
const lookupChipGenre = api.lookupChipGenre ?? api.refreshTrackGenre;
const legacy = api.createChipUnion();
const artistChips = (track, result, deps) =>
  api.artistChips
    ? api.artistChips(
        track,
        result,
        deps,
        result ? (deps.now ?? Date.now)() : undefined,
      )
    : result
      ? legacy(track, result)
      : [];
const track = (i, overrides = {}) => ({
  title: `Test Song ${i}`,
  artist: "Test Lead",
  album: `Album ${i}`,
  artistId: "A".repeat(22),
  uri: `spotify:track:${String(i).padStart(22, "0")}`,
  albumUri: `spotify:album:${String(i).padStart(22, "0")}`,
  durationMs: 180000,
  ...overrides,
});
const makeStorage = () => {
  const records = new Map();
  return {
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
  };
};
const result = (genres, source = "MusicBrainz") => ({
  genres,
  source,
  confidence: 0.95,
});
const names = (chips) => chips.map(({ name }) => name).sort();
const week = 7 * 86400000;

test("fixed 2.27 corpus: at most 10% of 27 artists differ and all seven album pairs agree", async () => {
  const { summary } = await measureArtistChips();
  assert.deepEqual(
    [summary.artists.n, summary.tracks, summary.pairs.n],
    [27, 60, 39],
  );
  assertArtistConsistency(summary);
});

test("reuses persistent automatic evidence across albums by Spotify artist ID and expires after seven days", () => {
  const storage = makeStorage();
  const deps = { storage, now: () => 1000 };
  artistChips(track(1), result(["Jazz"], "deezer-album"), deps);
  const chips = artistChips(track(2), result(["Modal Jazz"]), deps);
  assert.deepEqual(names(chips), ["Jazz", "Modal Jazz"]);
  assert.equal(
    chips.find(({ name }) => name === "Jazz").result.source,
    "deezer-album",
  );
  assert.ok(storage.getItem("wtg:artist-genres:v1"));
  // New storage wrapper, no process-local state shared between readers.
  const reopened = makeStorage();
  reopened.setItem(
    "wtg:artist-genres:v1",
    storage.getItem("wtg:artist-genres:v1"),
  );
  assert.deepEqual(
    names(
      artistChips(
        track(3, { artist: "New spelling", albumUri: undefined }),
        undefined,
        { ...deps, storage: reopened },
      ),
    ),
    ["Jazz", "Modal Jazz"],
  );
  assert.deepEqual(
    names(artistChips(track(3, { artistId: "B".repeat(22) }), undefined, deps)),
    [],
  );
  assert.deepEqual(
    names(artistChips(track(3, { artistId: undefined }), undefined, deps)),
    [],
  );
  assert.deepEqual(
    names(artistChips(track(3), undefined, { ...deps, now: () => 999 + week })),
    ["Jazz", "Modal Jazz"],
  );
  assert.deepEqual(
    names(
      artistChips(track(3), undefined, { ...deps, now: () => 1000 + week }),
    ),
    [],
  );
});

test("real rendition evidence stays track-specific, including named remixes and live/DJ mixes", () => {
  const deps = { storage: makeStorage() };
  artistChips(track(1), result(["Jazz"]), deps);
  for (const variant of [
    { title: "Test Song (Four Tet Remix)" },
    { title: "Test Song - 1998 Live Version" },
    { album: "Test Album (DJ Mix)" },
  ]) {
    assert.deepEqual(
      names(artistChips(track(2, variant), result(["Dub Techno"]), deps)),
      ["Dub Techno"],
    );
  }
  for (const source of ["manual", "local"]) {
    assert.deepEqual(
      names(artistChips(track(2), result(["Dub Techno"], source), deps)),
      ["Dub Techno"],
    );
  }
  assert.deepEqual(names(artistChips(track(3), result(["Jazz"]), deps)), [
    "Jazz",
  ]);
});

const recording = (q, genres) =>
  Response.json({
    recordings: [
      {
        id: "r",
        score: 100,
        title: q.title,
        length: q.durationMs,
        "artist-credit": [{ name: q.artist }],
        genres: genres.map((name) => ({ name, count: 3 })),
      },
    ],
  });

test("warm sibling uses fewer requests, still tries MusicBrainz recording and keeps shared coarse chips on miss", async () => {
  const storage = makeStorage();
  let q = track(1),
    requests = [],
    now = 1000;
  const deps = {
    storage,
    now: () => (now += 2500),
    fetch: async (url) => {
      const parsed = new URL(url);
      requests.push(parsed.hostname + parsed.pathname);
      if (parsed.hostname === "itunes.apple.com")
        return new Response(null, { status: 403 });
      if (parsed.pathname === "/search")
        return Response.json({
          data: [
            {
              title: q.title,
              artist: { name: q.artist },
              duration: 180,
              genres: { data: [{ name: "Jazz" }] },
            },
          ],
        });
      if (parsed.pathname === "/ws/2/recording")
        return recording(q, q.title.endsWith("2") ? ["Rock"] : ["Modal Jazz"]);
      return Response.json({});
    },
  };
  api.resetLookupState();
  const first = await lookupChipGenre(q, deps);
  assert.ok(first, requests.join(", "));
  const firstChips = names(artistChips(q, first, deps));
  assert.ok(firstChips.includes("Jazz"));
  const coldCalls = requests.length;
  // Run the same cold background refinement as now-playing, not a preseeded fine chip.
  const refined = await api.refineTrackGenre(q, first, deps);
  assert.deepEqual(refined?.genres, ["Modal Jazz"]);
  assert.equal(requests.length, 3);
  artistChips(q, refined, deps);
  const learned = names(artistChips(q, undefined, deps));
  assert.deepEqual(learned, ["Modal Jazz"]);
  requests = [];
  q = track(2);
  const second = await lookupChipGenre(q, deps);
  assert.deepEqual(requests, ["musicbrainz.org/ws/2/recording"]);
  assert.equal(second, undefined);
  assert.equal(coldCalls, 2);
  assert.ok(requests.length < coldCalls);
  assert.deepEqual(names(artistChips(q, second, deps)), learned);
  // On another artist with both coarse and fine evidence, a coarse-only reply
  // must not introduce its new broad label or discard the existing broad chip.
  const other = { artistId: "B".repeat(22) };
  artistChips(track(1, other), result(["Jazz"], "deezer-album"), deps);
  artistChips(track(4, other), result(["Modal Jazz"]), deps);
  q = track(2, other);
  const coarseMiss = await lookupChipGenre(q, deps);
  assert.deepEqual(names(artistChips(q, coarseMiss, deps)), [
    "Jazz",
    "Modal Jazz",
  ]);
  requests = [];
  q = track(3);
  assert.deepEqual((await lookupChipGenre(q, deps))?.genres, ["Modal Jazz"]);
  assert.deepEqual(requests, ["musicbrainz.org/ws/2/recording"]);
});

test("an older track cache cannot replace a later refinement in artist memory", () => {
  const deps = { storage: makeStorage(), now: () => 3000 };
  api.artistChips(track(1), result(["Modal Jazz"]), deps, 2000);
  assert.deepEqual(
    names(
      api.artistChips(track(1), result(["Jazz"], "deezer-album"), deps, 1000),
    ),
    ["Modal Jazz"],
  );
  assert.deepEqual(names(api.artistChips(track(2), undefined, deps)), [
    "Modal Jazz",
  ]);
});
