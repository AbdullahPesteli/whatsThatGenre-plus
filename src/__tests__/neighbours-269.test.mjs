import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

// 2.69.0 — the neighbour list must survive the artist-overview query.
//
// Live evidence: Nujabes – «Another Reflection» (compilation album «Kei Nishikori
// meets Nujabes») showed «Bu parça için komşu bulunamadı». The family lookup had
// the artists in hand (the recorded Deezer answer below lists eight), but every
// neighbour row is built from each artist's overview, and Spotify's overview
// query is the one that fails on a cold or rotated persisted query. Base: eight
// artists, zero rows. Candidate: at least three real rows, one per artist.
const recorded = JSON.parse(
  await readFile(
    new URL("../../qa/fixtures/deezer-nujabes-recorded.json", import.meta.url),
    "utf8",
  ),
);

const memory = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, v),
    removeItem: (k) => memory.delete(k),
  },
});

async function load(entry) {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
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
// Each test starts from an empty cache: 2.70 stores a real family result, and a
// leftover record would answer the next test's lookup instead of its mock.
test.beforeEach(() => memory.clear());

const { readTrackFamily } = await load("../sources/track-family.ts");
const info = await load("../sources/genre-info.ts");

const id = (n) => String(n).padStart(22, "0");
const uri = (kind, n) => `spotify:${kind}:${id(n)}`;

// The recorded Deezer answer, served by path. The seed is Nujabes (id 1978) and
// only one artist row carries that exact name, so no namesake verification runs.
const deezer = async (address) => {
  const { pathname } = new URL(address);
  if (pathname === "/search/artist") return Response.json(recorded.search.body);
  if (/^\/artist\/\d+\/related$/.test(pathname))
    return Response.json(recorded.related.body);
  return Response.json({});
};

// The Spotify layer. `overview` decides what the artist-overview query does:
// "error" is the live failure mode (the persisted query is not in the registry).
function spotify({ overview = "error", slow = () => false } = {}) {
  const names = recorded.related.body.data.map((row) => row.name);
  const ids = new Map(names.map((name, at) => [name, id(700 + at)]));
  const normal = (value) =>
    String(value ?? "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const calls = { overview: 0, artists: 0, tracks: 0 };
  // A real Spotify uri carries the id verbatim, so build it explicitly.
  const artistUri = (name) => `spotify:artist:${ids.get(name)}`;
  return {
    calls,
    async Request(definition, vars) {
      if (definition.name === "searchArtists") {
        calls.artists++;
        if (slow(vars.searchTerm))
          await new Promise((done) => setTimeout(done, 3000));
        const hit = ids.get(vars.searchTerm);
        return {
          data: {
            searchV2: {
              artists: {
                items: hit
                  ? [
                      {
                        data: {
                          __typename: "Artist",
                          uri: artistUri(vars.searchTerm),
                          profile: { name: vars.searchTerm },
                          stats: { monthlyListeners: 90000 },
                        },
                      },
                    ]
                  : [],
              },
            },
          },
        };
      }
      if (definition.name === "queryArtistOverview") {
        calls.overview++;
        if (overview === "error")
          return { errors: [{ message: "PersistedQueryNotFound" }] };
        const name = String(vars.uri).split(":").at(-1);
        return {
          data: {
            artistUnion: {
              uri: vars.uri,
              profile: { name: `Artist ${name}` },
              relatedContent: { relatedArtists: { items: [] } },
              discography: {
                topTracks: {
                  items: [1, 2, 3, 4, 5].map((i) => ({
                    track: {
                      uri: `spotify:track:${id(Number(name.slice(-4)) * 10 + i)}`,
                      name: `Track ${name}.${i}`,
                    },
                  })),
                },
                albums: { items: [] },
              },
            },
          },
        };
      }
      if (definition.name === "searchTracks") {
        calls.tracks++;
        const term = String(vars.searchTerm ?? "");
        const artist = names.find((name) => term === name);
        if (!artist) return { data: { searchV2: { tracksV2: { items: [] } } } };
        const n = ids.get(artist);
        const trackUri = `spotify:track:${id(Number(n.slice(-4)) + 1)}`;
        return {
          data: {
            searchV2: {
              tracksV2: {
                items: [
                  {
                    item: {
                      data: {
                        uri: trackUri,
                        name: `${artist} — top track`,
                        playability: { playable: true },
                        duration: { totalMilliseconds: 214000 },
                        albumOfTrack: {
                          uri: `spotify:album:${id(Number(n.slice(-4)) + 2)}`,
                          name: `${artist} album`,
                          coverArt: {
                            sources: [{ url: "https://i.scdn.co/image/x" }],
                          },
                        },
                        artists: {
                          items: [
                            {
                              uri: artistUri(artist),
                              profile: { name: artist },
                            },
                          ],
                        },
                      },
                    },
                  },
                ],
              },
            },
          },
        };
      }
      if (definition.name === "searchGenres") return {};
      return {};
    },
  };
}

const seedTrack = {
  uri: uri("track", 1),
  title: "Another Reflection",
  artist: "Nujabes",
  album: "Kei Nishikori meets Nujabes",
  durationMs: 224000,
};
const seedArtist = { spotifyId: id(9), name: "Nujabes" };

function family(api, deps) {
  return readTrackFamily(
    api,
    [{ name: "Hip-Hop/Rap", source: "Deezer" }],
    {
      track: seedTrack,
      artist: seedArtist,
      artistIds: new Set([seedArtist.spotifyId]),
      albumUri: undefined,
    },
    "tr",
    new AbortController().signal,
    deps,
  );
}

test("a failing artist overview still yields the nearest neighbours", async () => {
  const api = spotify({ overview: "error" });
  const result = await family(api, {
    fetch: deezer,
    storage: globalThis.localStorage,
  });
  assert.ok(result, "the family is not dropped");
  // The artists were in hand the whole time — that is the bug.
  assert.equal(result.artists.length, 8, "eight recorded Deezer neighbours");
  // Base answers zero rows here (the overview is the only row source).
  assert.ok(
    result.tracks.length >= 3,
    `expected at least three rows, got ${result.tracks.length}`,
  );
  assert.ok(
    result.tracks.every((row) => row.uri.startsWith("spotify:track:")),
    "every row is a real playable track uri",
  );
  assert.ok(
    result.tracks.every(
      (row) => row.source === "Deezer" && row.reason === "related",
    ),
    "the row claims only what it is: a related row resolved on Spotify",
  );
  assert.ok(
    new Set(result.tracks.map((row) => row.artistId)).size ===
      result.tracks.length,
    "one row per artist",
  );
  assert.deepEqual(
    result.tracks.map((row) => row.artistName),
    recorded.related.body.data.slice(0, 6).map((row) => row.name),
    "rows follow the recorded related order",
  );
});

test("the second rung is not reached when the overview answers", async () => {
  const api = spotify({ overview: "ok" });
  const result = await family(api, {
    fetch: deezer,
    storage: globalThis.localStorage,
  });
  assert.ok(result.tracks.length >= 3);
  assert.equal(api.calls.tracks, 0, "no extra track search on the happy path");
});

test("one slow related name does not take the other names down", async () => {
  const api = spotify({
    overview: "error",
    slow: (term) => term === "Uyama Hiroto",
  });
  const result = await family(api, {
    fetch: deezer,
    storage: globalThis.localStorage,
  });
  const names = result.tracks.map((row) => row.artistName);
  assert.ok(names.length >= 3, `got ${names.length} rows`);
  assert.ok(
    !names.includes("Uyama Hiroto"),
    "the slow name is the one that falls",
  );
});

test("a provider bucket is defined by its own part on the mirror", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const asked = [];
  const response = (data, ok = true) => ({
    ok,
    status: ok ? 200 : 404,
    json: async () => data,
  });
  const result = await info.fetchGenreInfo("Hip-Hop/Rap", "tr", {
    interactive: true,
    fetcher: async (url) => {
      asked.push(url);
      // Only the part's own mirror file exists, exactly as published.
      if (url.endsWith("/hip-hop.json"))
        return response({
          pageProps: {
            genresAdvancedInfo: {
              description:
                "A genre of music that originated in African American and Latino communities in the Bronx in the 1970s.",
            },
            topArtists: [],
            relatedGenres: [],
          },
        });
      return response({}, false);
    },
  });
  assert.ok(
    asked.some((url) => url.endsWith("/hip-hop.json")),
    "the bucket's own part is asked for",
  );
  assert.ok(result.description, "the definition line has text");
  assert.equal(result.descSource, "musicalyst");
});
