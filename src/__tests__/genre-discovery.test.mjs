import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";

const changes = {
  envelope: ["response?.data?.searchV2", "response?.searchV2"],
  artist: ["item?.profile?.name", "item?.name"],
  playlist: ["item.ownerV2?.data", "item.owner"],
  cover: ["item.images?.items", "item.cover?.items"],
  dedupe: ["seen.has(id)", "false"],
  artistLimit: ["artists: 8", "artists: 12"],
  playlistLimit: ["playlists: 5", "playlists: 12"],
  exactGenre: ["if (normalize(item.name) !== normalize(query)) continue;", ""],
  unsafeGenre: ["if (!/^[a-zA-Z0-9_-]+$/.test(id)) continue;", ""],
  variables: ["searchTerm: term", "query: term"],
  cold: [
    "api.Definitions?.[name] ?? definitions[name]",
    "api.Definitions?.[name]",
  ],
  near: [
    "if (rows.length || signal.aborted) return { rows };",
    "return { rows };",
  ],
  late: ["near && !signal.aborted", "near"],
  error: ["if (response?.errors?.length) return [];", ""],
  deadline: ["6000", "7000"],
  wiki: ["${lang}.wikipedia.org", "en.wikipedia.org"],
  noTarget: ["if (!query) return [];", ""],
  followers: ["?.totalLikes", "?.followers"],
};
const root = new URL("../../", import.meta.url);
const { outputFiles } = await build({
  absWorkingDir: root.pathname,
  entryPoints: ["src/sources/genre-discovery.ts"],
  bundle: true,
  format: "esm",
  write: false,
  plugins: [
    {
      name: "mutation",
      setup(build) {
        build.onLoad({ filter: /genre-discovery\.ts$/ }, async ({ path }) => {
          const mutant = process.env.WTG_DISCOVERY_MUTANT;
          if (!mutant) return;
          const [from, to] = changes[mutant];
          const source = await readFile(path, "utf8");
          assert.equal(
            source.split(from).length,
            2,
            `mutation anchor: ${mutant}`,
          );
          return { contents: source.replace(from, to), loader: "ts" };
        });
      },
    },
  ],
});
const {
  discoveryTargets,
  artistRows,
  playlistRows,
  genrePath,
  resolveGenreUri,
  searchGenre,
  findPlaylists,
  withinDiscoveryBudget,
  playlistFollowers,
} = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const id = (n) => String(n).padStart(22, "0");
const image = { url: "https://i.scdn.co/image/demo", width: 64, height: 64 };
const artist = (n) => ({
  __typename: "Artist",
  uri: `spotify:artist:${id(n)}`,
  profile: { name: `Artist ${n}` },
  visuals: { avatarImage: { sources: [image] } },
});
const playlist = (n) => ({
  __typename: "Playlist",
  uri: `spotify:playlist:${id(n)}`,
  name: `Playlist ${n}`,
  images: { items: [{ sources: [image] }] },
  ownerV2: { data: { __typename: "User", name: "Owner", username: "owner" } },
});
const reply = (kind, rows) => ({
  data: {
    searchV2: {
      [kind]: {
        totalCount: rows.length,
        items: rows.map((data) => ({ data })),
      },
    },
  },
});

test("artist: wrapper, profile, image, URI, duplicate and limit", () => {
  const raw = [
    artist(1),
    artist(1),
    { ...artist(2), uri: "javascript:bad" },
    ...Array.from({ length: 10 }, (_, i) => artist(i + 3)),
  ];
  const rows = artistRows(reply("artists", raw));
  assert.equal(rows.length, 8);
  assert.deepEqual(rows[0], {
    name: "Artist 1",
    spotifyId: id(1),
    image: image.url,
  });
  assert.equal(rows[1].name, "Artist 3");
  assert.equal(
    artistRows(reply("artists", [{ ...artist(1), visuals: {} }]))[0].image,
    undefined,
  );
});

test("playlist: URI, cover and owner, no invented followers, five rows", () => {
  const rows = playlistRows(
    reply(
      "playlists",
      Array.from({ length: 7 }, (_, i) => playlist(i)),
    ),
  );
  assert.equal(rows.length, 5);
  assert.deepEqual(rows[0], {
    name: "Playlist 0",
    id: id(0),
    image: image.url,
    owner: "Owner",
  });
  assert.deepEqual(
    playlistRows(
      reply("playlists", [{ ...playlist(1), __typename: "Unknown" }]),
    ),
    [],
  );
});

test("genre: first result only, normalized name and validated genre URI", () => {
  const genre = (name, uri) => ({ __typename: "Genre", name, uri });
  const result = reply("genres", [
    genre("Deep House", "other"),
    genre("House", "../admin"),
    genre(" HOUSE ", "spotify:genre:house-page"),
  ]);
  assert.equal(
    genrePath(result, "house"),
    undefined,
    "Do not skip the first result",
  );
  assert.equal(
    genrePath(
      reply(
        "genres",
        result.data.searchV2.genres.items.slice(1).map(({ data }) => data),
      ),
      "house",
    ),
    undefined,
    "Unsafe first URI",
  );
  assert.equal(
    genrePath(reply("genres", [genre("House", "hub-house")]), "house"),
    undefined,
    "Require a genre URI",
  );
  assert.equal(
    genrePath(
      reply("genres", [genre("  HOUSE ", "spotify:genre:house-page")]),
      "house",
    ),
    "/genre/house-page",
  );
  assert.equal(genrePath(result, "techno"), undefined);
});

test("genre map persists confirmed hits and misses, expires at 30 days, retries failures", async () => {
  const records = new Map();
  const storage = {
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
  };
  const fixture = async (name) =>
    JSON.parse(
      await readFile(new URL(`qa/fixtures/searchGenres-${name}.json`, root)),
    );
  const [exact, firstMiss, error, recovered] = await Promise.all(
    ["exact", "first-miss", "error", "recovered"].map(fixture),
  );
  const definition = {};
  const terms = [];
  const api = {
    Definitions: { searchGenres: definition },
    Request: async (operation, { searchTerm }) => {
      assert.equal(operation, definition);
      terms.push(searchTerm);
      if (searchTerm === "Jazz")
        return terms.filter((x) => x === "Jazz").length === 1
          ? error
          : recovered;
      return searchTerm === "House" ? firstMiss : exact;
    },
  };
  const now = 1_800_000_000_000;
  assert.equal(
    await resolveGenreUri(api, "Türk Sanat Müziği", storage, now),
    "spotify:genre:matched",
  );
  assert.equal(
    await resolveGenreUri(api, "TURK SANAT MUZIGI", storage, now),
    "spotify:genre:matched",
  );
  assert.equal(await resolveGenreUri(api, "House", storage, now), null);
  assert.equal(await resolveGenreUri(api, "House", storage, now), null);
  assert.deepEqual(terms, ["Türk Sanat Müziği", "House"]);
  const persisted = () => JSON.parse(records.get("wtg:genre-map:v1"));
  assert.deepEqual(Object.values(persisted()), [
    { ad: "Türk Sanat Müziği", id: "matched", ts: now },
    { ad: "House", id: null, ts: now },
  ]);
  assert.equal(
    await resolveGenreUri(api, "House", storage, now + 30 * 86400_000 - 1),
    null,
  );
  assert.equal(terms.length, 2);
  assert.equal(
    await resolveGenreUri(api, "House", storage, now + 30 * 86400_000),
    null,
  );
  assert.equal(terms.length, 3);
  assert.equal(await resolveGenreUri(api, "Jazz", storage, now), undefined);
  assert.equal(
    await resolveGenreUri(api, "Jazz", storage, now),
    "spotify:genre:matched",
  );
});

test("request: Spotify variables, cold definition and correct envelope", async () => {
  const actual = await searchGenre(
    {
      Definitions: {},
      Request(def, variables) {
        assert.equal(def.name, "searchArtists");
        assert.match(def.sha256Hash, /^[a-f0-9]{64}$/);
        assert.deepEqual(variables, {
          searchTerm: "House",
          offset: 0,
          limit: 8,
          includeAudiobooks: true,
          includePreReleases: false,
          includeAuthors: false,
          numberOfTopResults: 20,
        });
        return Promise.resolve(reply("artists", [artist(1)]));
      },
    },
    "artists",
    "House",
  );
  assert.equal(artistRows(actual).length, 1);
});

test("playlist retry: empty, rejection, GraphQL errors, never retry a hit", async () => {
  for (const mode of ["empty", "throw", "errors", "hit"]) {
    const calls = [];
    const result = await findPlaylists(
      async (term) => {
        calls.push(term);
        if (term === "Deep House" || mode === "hit")
          return reply("playlists", [playlist(1)]);
        if (mode === "throw") throw Error("offline");
        if (mode === "errors")
          return {
            ...reply("playlists", [playlist(2)]),
            errors: [{ message: "offline" }],
          };
        return reply("playlists", []);
      },
      "House",
      Promise.resolve([
        { name: "House" },
        { name: "Deep House" },
        { name: "Acid House" },
      ]),
      new AbortController().signal,
    );
    assert.deepEqual(
      calls,
      mode === "hit" ? ["House"] : ["House", "Deep House"],
    );
    assert.equal(result.near, mode === "hit" ? undefined : "Deep House");
    assert.equal(result.rows[0].id, id(1));
  }
});

test("expiry: drops pending work and prevents late nearby query", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let release;
  const related = new Promise((resolve) => {
    release = resolve;
  });
  const calls = [];
  const pending = withinDiscoveryBudget((signal) =>
    findPlaylists(
      async (term) => {
        calls.push(term);
        return reply("playlists", []);
      },
      "House",
      related,
      signal,
    ),
  );
  // Let the first empty result enter the wait for related chips before expiry.
  await new Promise(setImmediate);
  const expired = Symbol();
  t.mock.timers.tick(6000);
  const checkpoint = new Promise((resolve) =>
    setImmediate(() => resolve(expired)),
  );
  assert.equal(await Promise.race([pending, checkpoint]), undefined);
  release([{ name: "Deep House" }]);
  await new Promise(queueMicrotask);
  assert.deepEqual(calls, ["House"]);
});

test("targets: localized real links, no genre action without match, blank query has no actions", () => {
  assert.deepEqual(
    discoveryTargets("House & Soul", "tr", "/genre/my-genre").map(
      (a) => a.href,
    ),
    [
      "/genre/my-genre",
      "https://tr.wikipedia.org/wiki/Special:Search?search=House%20%26%20Soul",
      "https://www.discogs.com/search/?q=House%20%26%20Soul&type=all",
      "/search/House%20%26%20Soul",
    ],
  );
  assert.equal(discoveryTargets("House", "en").length, 3);
  assert.deepEqual(discoveryTargets(" ", "en", "/genre/my-genre"), []);
});

test("followers read real PlaylistAPI metadata and omit unavailable values", async () => {
  const expected = `spotify:playlist:${id(0)}`;
  const metadata = async (uri) => {
    assert.equal(uri, expected);
    return { totalLikes: 12300 };
  };
  assert.equal(
    await playlistFollowers({ getMetadata: metadata }, id(0)),
    12300,
  );
  assert.equal(
    await playlistFollowers(
      { getMetadata: async () => ({ totalLikes: 0 }) },
      id(0),
    ),
    0,
  );
  assert.equal(
    await playlistFollowers(
      { getMetadata: async () => ({ totalLikes: null }) },
      id(0),
    ),
    undefined,
  );
  assert.equal(await playlistFollowers(undefined, id(0)), undefined);
});
