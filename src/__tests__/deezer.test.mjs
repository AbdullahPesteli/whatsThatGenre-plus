import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";

const root =
  process.env.WTG_LADDER_SRC ?? new URL("../", import.meta.url).pathname;
const { outputFiles } = await build({
  entryPoints: [`${root}/utils.ts`],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
});
const api = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);
const fixture = JSON.parse(
  await readFile(
    new URL("../../qa/cases/matador.json", import.meta.url),
    "utf8",
  ),
);
const empty = () => Response.json({ results: [], recordings: [], artists: [] });
const reply = (url) => {
  if (url.pathname === "/search" && url.searchParams.get("q") === "Matador ARY")
    return fixture.search;
  if (url.pathname === `/album/${fixture.album.id}`) return fixture.album;
  return { data: [] };
};

test("Matador: iTunes miss → matched Deezer album via Cosmos → Pop with album badge", async (t) => {
  const calls = [];
  const cosmos = {
    async get(address) {
      assert.equal(this, cosmos);
      const url = new URL(address);
      calls.push(url.pathname);
      if (url.pathname === `/album/${fixture.album.id}`) {
        return {
          ...fixture.album,
          genres: { data: [{ id: 132, name: "Поп музика" }] },
        };
      }
      return reply(url);
    },
  };
  globalThis.Spicetify = { CosmosAsync: cosmos };
  t.after(() => {
    delete globalThis.Spicetify;
  });
  const entries = new Map();
  const storage = {
    getItem: (key) => entries.get(key),
    setItem: (key, value) => entries.set(key, value),
  };
  const result = await api.refreshTrackGenre(fixture.input, {
    storage,
    fetch: async (address) => {
      calls.push(new URL(address).hostname);
      return empty();
    },
  });
  assert.equal(result?.genres[0] ?? "Tür bulunamadı", fixture.expected.genre);
  assert.equal(api.sourceBadge(result).text, fixture.expected.badge);
  assert.equal(
    api.savedTrackGenre(fixture.input, { storage }).source,
    result.source,
  );
  assert.deepEqual(
    [...new Set(calls)],
    ["itunes.apple.com", "/search", `/album/${fixture.album.id}`],
  );
});

test("no Cosmos: fetch reuses cleaned title variants, not a different artist or edit", async () => {
  const terms = [];
  const albumCalls = [];
  const result = await api.refreshTrackGenre(
    {
      ...fixture.input,
      title: "Matador (Remastered)",
      artistNames: ["ARY", "Guest"],
    },
    {
      fetch: async (address) => {
        const url = new URL(address);
        if (url.hostname !== "api.deezer.com") return empty();
        if (url.pathname === "/search") {
          terms.push(url.searchParams.get("q"));
          if (terms.at(-1) !== "Matador ARY")
            return Response.json({
              data: [
                {
                  title: "Matador (Dance Remix)",
                  artist: { name: "ARY" },
                  album: { id: 42 },
                },
                fixture.search.data[0],
              ],
            });
        }
        if (url.pathname.startsWith("/album/"))
          albumCalls.push({ path: url.pathname, afterSearches: terms.length });
        return Response.json(reply(url));
      },
    },
  );
  assert.deepEqual(result?.genres, ["Pop"]);
  assert.deepEqual(terms, [
    "Matador (Remastered) ARY",
    "Matador (Remastered) ARY Guest",
    "Matador ARY",
    "Matador",
  ]);
  assert.deepEqual(albumCalls, [
    { path: `/album/${fixture.album.id}`, afterSearches: terms.length },
  ]);
});

test("artist rescue: exact profile, first three releases, distinct genres, two at most", async () => {
  const albums = [];
  const result = await api.refreshTrackGenre(
    { ...fixture.input, title: "Missing Song", album: "" },
    {
      fetch: async (address) => {
        const url = new URL(address);
        if (url.hostname !== "api.deezer.com") return empty();
        if (url.pathname === "/search/artist")
          return Response.json({
            data: [
              { id: 1, name: "Aryan" },
              { id: 2, name: "ARY" },
            ],
          });
        if (url.pathname === "/artist/2/albums")
          return Response.json({
            data: [{ id: 10 }, { id: 11 }, { id: 12 }, { id: 13 }],
          });
        if (url.pathname.startsWith("/album/")) {
          const id = Number(url.pathname.split("/").at(-1));
          albums.push(id);
          const genres = {
            10: ["Pop"],
            11: ["pop", "Jazz"],
            12: ["Rock"],
            13: ["Metal"],
          };
          return Response.json({
            id,
            genres: { data: genres[id].map((name) => ({ name })) },
          });
        }
        return Response.json({ data: [] });
      },
    },
  );
  assert.deepEqual(albums, [10, 11, 12]);
  assert.deepEqual(result?.genres, ["Pop", "Jazz"]);
  assert.equal(api.sourceBadge(result).text, "~Sanatçı · Deezer");
});

test("explicit track genres retain the plain Deezer badge", async () => {
  const calls = [];
  const result = await api.refreshTrackGenre(fixture.input, {
    fetch: async (address) => {
      const url = new URL(address);
      calls.push(url.pathname);
      if (url.hostname !== "api.deezer.com") return empty();
      return Response.json({
        data: [{ ...fixture.search.data[1], genres: [{ name: "Pop" }] }],
      });
    },
  });
  assert.deepEqual(result?.genres, ["Pop"]);
  assert.equal(api.sourceBadge(result).text, "Deezer");
  assert.ok(!calls.some((path) => path.startsWith("/album/")));
});

test("without Cosmos or fetch the ladder resolves with no result", async (t) => {
  const original = globalThis.fetch;
  delete globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  assert.equal(
    await api.refreshTrackGenre({ ...fixture.input, album: "" }, {}),
    undefined,
  );
});

test("rejected Cosmos requests never escape or hide an existing iTunes cache", async (t) => {
  let cosmosCalls = 0;
  const fetchHosts = new Set();
  globalThis.Spicetify = {
    CosmosAsync: {
      async get() {
        cosmosCalls++;
        throw new TypeError("CORS unavailable");
      },
    },
  };
  t.after(() => {
    delete globalThis.Spicetify;
  });
  const entries = new Map([
    [
      "wtg:genre-cache:v1",
      JSON.stringify({
        "hermesGenre:ary|matador": {
          genres: ["Jazz"],
          source: "Apple Music",
          confidence: 1,
          cachedAt: 1,
        },
      }),
    ],
  ]);
  const storage = {
    getItem: (key) => entries.get(key),
    setItem: (key, value) => entries.set(key, value),
  };
  const outcome = await api.refreshTrackGenre(fixture.input, {
    storage,
    fetch: async (address) => {
      fetchHosts.add(new URL(address).hostname);
      return empty();
    },
  });
  assert.equal(outcome, undefined);
  assert.deepEqual(api.savedTrackGenre(fixture.input, { storage }).genres, [
    "Jazz",
  ]);
  assert.ok(cosmosCalls > 0);
  assert.ok(!fetchHosts.has("api.deezer.com"));
});
test("localized Deezer album genres resolve to canonical labels before caching", async () => {
  const result = await api.refreshTrackGenre(fixture.input, {
    fetch: async (address) => {
      const url = new URL(address);
      if (url.hostname !== "api.deezer.com") return empty();
      if (!url.pathname.startsWith("/album/")) return Response.json(reply(url));
      return Response.json({
        id: fixture.album.id,
        genres: {
          data: [
            "Dans",
            "Dance",
            "Caz",
            "Elektronik",
            "Klasik",
            "Alternatif",
            "Disko",
          ].map((name) => ({ name })),
        },
      });
    },
  });
  assert.deepEqual(result?.genres, [
    "Dance",
    "Jazz",
    "Electronic",
    "Classical",
    "Alternative",
    "Disco",
  ]);
});
test("a verified Deezer album arriving at 900 ms retains its genre", async () => {
  const result = await api.refreshTrackGenre(fixture.input, {
    fetch: async (address) => {
      const url = new URL(address);
      if (url.hostname !== "api.deezer.com") return empty();
      if (url.pathname.startsWith("/album/"))
        await new Promise((resolve) => setTimeout(resolve, 900));
      return Response.json(reply(url));
    },
  });
  assert.equal(result?.source, "deezer-album");
  assert.deepEqual(result?.genres, ["Pop"]);
});
test("saved automatic chips use the same vocabulary as new provider chips", () => {
  const storage = {
    getItem: (key) =>
      key === "wtg:genre-cache:v1"
        ? JSON.stringify({
            "hermesGenre:ary|matador": {
              genres: ["Dans", "Dance", "turkish", "House"],
              source: "Apple Music",
              confidence: 1,
              cachedAt: 1,
            },
          })
        : null,
  };
  assert.deepEqual(api.savedTrackGenre(fixture.input, { storage }).genres, [
    "Dance",
    "House",
  ]);
});
