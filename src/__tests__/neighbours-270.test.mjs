import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

// 2.70.0 — «başsızda 6, canlıda 0».
//
// The recorded Deezer answer and the Spotify shapes below did not change
// between 2.69 and 2.70; only the *latency profile* did. On the live client a
// cold artist overview answered in 2.5–2.6 s and the track search in 2.2–2.6 s,
// while both stage ceilings sat below that (2100 / 1600 ms). Every artist was
// in hand and every row source timed out, so the panel wrote «no neighbours»
// for a track with six. Each test below is born red on 2.69.
const recorded = JSON.parse(
  await readFile(
    new URL("../../qa/fixtures/deezer-nujabes-recorded.json", import.meta.url),
    "utf8",
  ),
);

// `WTG_SRC` lets the same file run against another tree (the base commit), so
// «red before, green after» is one command, not a claim.
const srcRoot = process.env.WTG_SRC
  ? resolve(process.env.WTG_SRC)
  : fileURLToPath(new URL("..", import.meta.url));

async function load(entry) {
  const { outputFiles } = await build({
    entryPoints: [resolve(srcRoot, entry)],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
    target: "es2022",
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
  );
}
const { readTrackFamily } = await load("sources/track-family.ts");

const EVIDENCE = [{ name: "Hip-Hop/Rap", source: "Deezer" }];
// The cache key's evidence part, computed here on purpose: the test pins the
// published key shape instead of importing the implementation that writes it.
const fingerprint = (() => {
  const text = EVIDENCE.map((row) => `${row.source}:${row.name.toLowerCase()}`)
    .sort()
    .join("|");
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at++) {
    hash ^= text.charCodeAt(at);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
})();

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const id = (n) => String(n).padStart(22, "0");
const norm = (value) =>
  String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim();

const names = recorded.related.body.data.map((row) => row.name);
const ids = new Map(names.map((name, at) => [norm(name), id(700 + at)]));

function storage() {
  const memory = new Map();
  return {
    memory,
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, String(v)),
    removeItem: (k) => memory.delete(k),
  };
}

const deezer = async (address) => {
  const { pathname } = new URL(address);
  if (pathname === "/search/artist") return Response.json(recorded.search.body);
  if (/^\/artist\/\d+\/related$/.test(pathname))
    return Response.json(recorded.related.body);
  return Response.json({});
};

const artistEntry = (name, n) => ({
  __typename: "Artist",
  uri: `spotify:artist:${n}`,
  profile: { name },
  stats: { monthlyListeners: 90000 },
});

const trackBody = (name, n, i) => ({
  uri: `spotify:track:${id(Number(n.slice(-4)) * 10 + i)}`,
  name: `${name} track ${i}`,
  playability: { playable: true },
  albumOfTrack: {
    uri: `spotify:album:${id(Number(n.slice(-4)) * 10 + i + 5)}`,
    name: `${name} album`,
    coverArt: { sources: [{ url: "https://i.scdn.co/image/c" }] },
  },
  duration: { totalMilliseconds: 200000 + i },
  artists: {
    items: [{ uri: `spotify:artist:${n}`, profile: { name } }],
  },
});

/**
 * The live Spotify layer. `overviewMs` / `tracksMs` are the latencies the live
 * client showed (2.4–2.6 s each); `topTracks: []` is the live overview answer;
 * `wrapper` selects where the search row carries its track object.
 */
function spotify({
  topTracks = "filled",
  overviewMs = 0,
  tracksMs = 0,
  wrapper = "item",
  label = "top",
} = {}) {
  const calls = { overview: 0, artists: 0, tracks: 0 };
  return {
    calls,
    async Request(def, vars) {
      const name = def?.name;
      if (name === "searchArtists") {
        calls.artists++;
        const hit = ids.get(norm(vars.searchTerm));
        return {
          data: {
            searchV2: {
              artists: {
                items: hit ? [{ data: artistEntry(vars.searchTerm, hit) }] : [],
              },
            },
          },
        };
      }
      if (name === "queryArtistOverview") {
        calls.overview++;
        if (overviewMs) await sleep(overviewMs);
        const n = String(vars.uri).split(":").at(-1);
        return {
          data: {
            artistUnion: {
              ...artistEntry("Artist", n),
              relatedContent: { relatedArtists: { items: [] } },
              discography: {
                topTracks: {
                  items:
                    topTracks === "filled"
                      ? [1, 2, 3, 4, 5].map((i) => ({
                          track: trackBody("Artist", n, i),
                        }))
                      : [],
                },
                albums: { items: [] },
              },
            },
          },
        };
      }
      if (name === "searchTracks") {
        calls.tracks++;
        if (tracksMs) await sleep(tracksMs);
        const term = String(vars.searchTerm ?? "");
        const artist =
          names.find((candidate) => norm(candidate) === norm(term)) ??
          names.find((candidate) => norm(candidate).startsWith(norm(term)));
        if (!artist) return { data: { searchV2: { tracksV2: { items: [] } } } };
        const n = ids.get(norm(artist));
        const track = {
          ...trackBody(artist, n, 7),
          name: `${label} of ${artist}`,
        };
        return {
          data: {
            searchV2: {
              tracksV2: {
                items: [
                  wrapper === "flat"
                    ? { data: track }
                    : { item: { data: track } },
                ],
              },
            },
          },
        };
      }
      if (name === "searchGenres") return {};
      return { data: {} };
    },
  };
}

const seed = (uri) => ({
  track: {
    uri,
    title: "Another Reflection",
    artist: "Nujabes",
    album: "Kei Nishikori meets Nujabes",
    durationMs: 224000,
  },
  artist: { spotifyId: id(9), name: "Nujabes" },
  artistIds: new Set([id(9)]),
});

function family(
  api,
  store,
  { trackUri = `spotify:track:${id(1)}`, force, evidence = EVIDENCE } = {},
) {
  return readTrackFamily(
    api,
    evidence,
    seed(trackUri),
    "tr",
    new AbortController().signal,
    { fetch: deezer, storage: store },
    force === undefined ? undefined : { force },
  );
}

test("live latencies do not turn six neighbours into none", async () => {
  const api = spotify({
    topTracks: "empty",
    overviewMs: 2400,
    tracksMs: 2300,
  });
  const result = await family(api, storage());
  assert.ok(result, "the family is not dropped");
  assert.equal(result.artists.length, 8, "eight recorded Deezer neighbours");
  assert.ok(
    result.tracks.length >= 3,
    `expected at least three rows at live latency, got ${result.tracks.length}`,
  );
  assert.ok(
    result.tracks.every((row) => row.uri.startsWith("spotify:track:")),
    "every row is a real playable track uri",
  );
});

test("a real answer is cached; a cached answer is served without the network", async () => {
  const store = storage();
  const first = spotify({ topTracks: "empty" });
  const result = await family(first, store);
  assert.ok(result.tracks.length >= 3);
  assert.equal(
    first.calls.tracks >= 3,
    true,
    "the first pass asked the catalog",
  );

  const key = `wtg:family:v3:${fingerprint}:spotify:track:${id(1)}`;
  const entry = JSON.parse(store.memory.get(key) ?? "null");
  assert.ok(entry, `the family is stored under ${key}`);
  assert.equal(entry.v, 3, "the cache record carries its version");
  assert.ok(
    entry.family.tracks.length >= 3,
    "the stored rows are the real rows",
  );

  // Second entry: nothing is asked at all, the cached family is served.
  const quiet = spotify({ topTracks: "empty" });
  const again = await family(quiet, store);
  assert.ok(again.tracks.length >= 3);
  assert.equal(quiet.calls.overview + quiet.calls.tracks, 0, "no network");
  assert.deepEqual(
    again.tracks.map((row) => row.uri),
    result.tracks.map((row) => row.uri),
    "the cached rows are the same rows",
  );
});

test("an older version's empty verdict is ignored and the catalog is asked again", async () => {
  const store = storage();
  const trackUri = `spotify:track:${id(1)}`;
  const empty = { genres: [], tracks: [], artists: [], albums: [] };
  // A previous release recorded «no neighbours» — under its own key version and
  // under the current key with an old `v` inside the payload. Neither may answer.
  store.memory.set(
    `wtg:family:v2:${fingerprint}:${trackUri}`,
    JSON.stringify({ v: 2, at: Date.now(), family: empty }),
  );
  store.memory.set(
    `wtg:family:v3:${fingerprint}:${trackUri}`,
    JSON.stringify({ v: 2, at: Date.now(), family: empty }),
  );
  const api = spotify({ topTracks: "empty" });
  const result = await family(api, store, { trackUri });
  assert.ok(result, "an old empty record does not answer for the track");
  assert.ok(result.tracks.length >= 3, `got ${result.tracks.length} rows`);
  assert.ok(api.calls.tracks > 0, "the catalog was asked again");
});

test("«Yeniden dene» skips the cache and asks the catalog again", async () => {
  const store = storage();
  const trackUri = `spotify:track:${id(1)}`;
  const first = spotify({ topTracks: "empty" });
  const before = await family(first, store, { trackUri });
  assert.ok(before.tracks.length >= 3);

  // A non-forced pass is the cached one: it must not reach the network.
  const cachedApi = spotify({ topTracks: "empty" });
  const cached = await family(cachedApi, store, { trackUri });
  assert.equal(cachedApi.calls.overview + cachedApi.calls.tracks, 0);

  // A retry is a real question, and a fresh answer replaces the cached one.
  const retryApi = spotify({ topTracks: "empty", label: "retry" });
  const retried = await family(retryApi, store, { trackUri, force: true });
  assert.ok(retryApi.calls.overview > 0, "the overview was asked again");
  assert.ok(
    retried.tracks.every((row) => row.name.startsWith("retry of ")),
    "the rows come from the retry's answer, not the cache",
  );
});

test("a changed genre list asks a fresh question", async () => {
  const store = storage();
  const trackUri = `spotify:track:${id(1)}`;
  const first = spotify({ topTracks: "empty" });
  assert.ok((await family(first, store, { trackUri })).tracks.length >= 3);

  // Same track, one more genre chip: the cached family was ranked with the old
  // list, so it must not answer for this one.
  const asked = spotify({ topTracks: "empty" });
  const result = await family(asked, store, {
    trackUri,
    evidence: [...EVIDENCE, { name: "Jazz rap", source: "Discogs" }],
  });
  assert.ok(result.tracks.length >= 3);
  assert.ok(
    asked.calls.overview + asked.calls.tracks > 0,
    "the new evidence is a new question",
  );
});

test("a track object one wrapper up is still a row", async () => {
  const api = spotify({ topTracks: "empty", wrapper: "flat" });
  const result = await family(api, storage());
  assert.ok(
    result.tracks.length >= 3,
    `expected rows from items[].data, got ${result.tracks.length}`,
  );
});
