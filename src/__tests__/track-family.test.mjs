import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const recordedRelated = JSON.parse(
  await readFile(
    new URL("../../qa/fixtures/spotify-related-recorded.json", import.meta.url),
    "utf8",
  ),
).response.data.artist;
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: [
    fileURLToPath(new URL("../sources/track-family.ts", import.meta.url)),
  ],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { readTrackFamily } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);

const id = (n) => String(n).padStart(22, "0");
const uri = (kind, n) => `spotify:${kind}:${id(n)}`;
const artist = (n) => ({
  __typename: "Artist",
  uri: uri("artist", n),
  profile: { name: `Artist ${n}` },
});

function fixture(candidates, names = {}, related = []) {
  const entry = (n) => ({
    ...artist(n),
    profile: { name: names[n] ?? `Artist ${n}` },
  });
  return {
    async Request({ name }, { uri: artistUri }) {
      if (name === "searchGenres") return {};
      if (name === "searchArtists") {
        const items = candidates.map((n) => ({ data: entry(n) }));
        return { data: { searchV2: { artists: { items } } } };
      }
      assert.equal(name, "queryArtistOverview");
      const n = Number(artistUri.split(":").at(-1));
      const album = { uri: uri("album", n), name: `Album ${n}` };
      const items = [1, 2, 3, 4, 5].map((i) => ({
        track: {
          uri: uri("track", n === 9 && i === 1 ? 1 : n * 10 + i),
          name: `Track ${n}.${i}`,
        },
      }));
      return {
        data: {
          artistUnion: {
            ...entry(n),
            relatedContent: {
              relatedArtists: { items: n === 9 ? related.map(entry) : [] },
            },
            discography: {
              topTracks: {
                items:
                  n === 9 &&
                  !candidates.includes(9) &&
                  candidates.length === 2 &&
                  candidates[0] === 12
                    ? []
                    : items,
              },
              albums: { items: [{ releases: { items: [album] } }] },
            },
          },
        },
      };
    },
  };
}

function family(candidates, { names, related, evidence } = {}) {
  return readTrackFamily(
    fixture(candidates, names, related),
    evidence ?? [{ name: "House", source: "Discogs" }],
    {
      track: {
        uri: uri("track", 1),
        title: "Seed",
        artist: "Artist 9",
        album: "Album 9",
        durationMs: 0,
      },
      artist:
        candidates.includes(9) || related?.length
          ? { spotifyId: id(9), name: "Artist 9" }
          : undefined,
      artistIds: new Set([id(9)]),
    },
    "tr",
    new AbortController().signal,
  );
}

test("five tracks each from two artists still produce only two recommendations", async () => {
  const { tracks } = await family([12, 13], { related: [12, 13] });
  assert.deepEqual(
    tracks.map(({ uri }) => uri),
    [uri("track", 121), uri("track", 131)],
  );
});

test("the source artist can contribute an eligible track in the first rung, excluding the current track", async () => {
  const { tracks } = await family([12, 9, 13], { related: [12, 13] });
  assert.deepEqual(
    tracks.map(({ uri }) => uri),
    [uri("track", 92), uri("track", 121), uri("track", 131)],
  );
});

test("the source artist and their albums do not appear in discovery sections", async () => {
  const { artists, albums } = await family([12, 9, 13], { related: [12, 13] });
  assert.deepEqual(
    artists.map(({ spotifyId }) => spotifyId),
    [id(12), id(13)],
  );
  assert.deepEqual(
    albums.map(({ uri }) => uri),
    [uri("album", 12), uri("album", 13)],
  );
});
test("a genre-named artist is not evidence of genre membership", async () => {
  const result = await family([12, 13, 14], {
    related: [13, 14],
    names: { 12: "Alternative & Rock", 14: "Alternative Roots" },
    evidence: [{ name: "Alternative Rock", source: "MusicBrainz" }],
  });
  assert.deepEqual(
    result.artists.map((row) => row.spotifyId),
    [id(13), id(14)],
  );
  assert.deepEqual(
    result.tracks.map((row) => row.artistId),
    [id(9), id(13), id(14)],
  );
});
test("a seed track cannot suppress genuine related artists for a broad genre", async () => {
  const result = await family([9, 14], {
    related: [13],
    evidence: [{ name: "Rock", source: "deezer-album" }],
  });
  assert.deepEqual(
    result.artists.map((row) => row.spotifyId),
    [id(13)],
  );
  assert.deepEqual(
    result.tracks.map((row) => row.artistId),
    [id(9), id(13)],
  );
});
test("recorded Spotify related artist identity and artwork reach the panel ahead of Deezer", async () => {
  const requests = [];
  const seed = {
    spotifyId: recordedRelated.id,
    name: recordedRelated.profile.name,
  };
  const result = await readTrackFamily(
    {
      async Request({ name }, { uri: artistUri }) {
        requests.push(name);
        return {
          data: {
            artistUnion:
              artistUri === recordedRelated.uri
                ? recordedRelated
                : { uri: artistUri },
          },
        };
      },
    },
    [{ name: "Pop", source: "deezer-album" }],
    {
      track: {
        uri: uri("track", 1),
        title: "Seed",
        artist: seed.name,
        album: "",
        durationMs: 0,
      },
      artist: seed,
      artistIds: new Set([seed.spotifyId]),
    },
    "tr",
    new AbortController().signal,
    {
      fetch: async () => {
        requests.push("Deezer");
        return Response.json({});
      },
    },
  );
  assert.deepEqual(
    result?.artists.map(({ spotifyId, name, image, source }) => ({
      spotifyId,
      name,
      image,
      source,
    })),
    [
      {
        spotifyId: "1wRPtKGflJrBx9BmLsSwlU",
        name: "Pritam",
        image:
          "https://i.scdn.co/image/ab6761610000e5ebcb6926f44f620555ba444fca",
        source: "Spotify",
      },
    ],
  );
  // The related artist's overview carries a uri but no discography, so the
  // second rung asks for the artist's own catalog once: 2.69 keeps a row even
  // when the overview answers empty (it used to report "no neighbours").
  assert.deepEqual(requests, [
    "queryArtistOverview",
    "queryArtistOverview",
    "searchTracks",
  ]);
});

test("Spotify related precedes Deezer and never searches for a genre as an artist", async () => {
  const terms = [];
  const api = fixture([12], {}, [13]);
  const request = api.Request;
  api.Request = (def, args) => {
    if (def.name === "searchArtists") terms.push(args.searchTerm);
    return request(def, args);
  };
  const hosts = [];
  const result = await readTrackFamily(
    api,
    [{ name: "Electro House", source: "MusicBrainz" }],
    {
      track: {
        uri: uri("track", 1),
        title: "Seed",
        artist: "Artist 9",
        album: "Album 9",
        durationMs: 0,
      },
      artist: { spotifyId: id(9), name: "Artist 9" },
      artistIds: new Set([id(9)]),
    },
    "tr",
    new AbortController().signal,
    {
      fetch: async (address) => {
        hosts.push(new URL(address).hostname);
        return Response.json({});
      },
    },
  );
  assert.deepEqual(
    result.artists.map(({ spotifyId, source }) => [spotifyId, source]),
    [[id(13), "Spotify"]],
  );
  assert.deepEqual(terms, []);
  assert.deepEqual(hosts, []);
});

test("an ambiguous Deezer artist name resolves through the exact seed recording", async () => {
  const paths = [];
  const result = await readTrackFamily(
    fixture([12], { 12: "Verified Act" }),
    [],
    {
      track: {
        uri: uri("track", 1),
        title: "Seed Song",
        artist: "Artist 9",
        album: "Original Album",
        durationMs: 200000,
      },
      artist: { spotifyId: id(9), name: "Artist 9" },
      artistIds: new Set([id(9)]),
    },
    "tr",
    new AbortController().signal,
    {
      fetch: async (address) => {
        const { pathname } = new URL(address);
        paths.push(pathname);
        const recording = (id, title, duration, album) => ({
          title,
          duration,
          artist: { id, name: "Artist 9" },
          album: { title: album },
        });
        switch (pathname) {
          case "/search/artist":
            return Response.json({
              data: [
                { id: 41, name: "Artist 9" },
                { id: 42, name: "Artist 9" },
              ],
            });
          case "/search":
            return Response.json({
              data: [
                recording(41, "Seed Song", 200, "Wrong Album"),
                recording(41, "Seed Song", 80, "Original Album"),
                recording(42, "Seed Song", 200, "Original Album"),
              ],
            });
          case "/artist/42/related":
            return Response.json({ data: [{ id: 100, name: "Verified Act" }] });
          default:
            return Response.json({});
        }
      },
    },
  );
  assert.deepEqual(paths, ["/search/artist", "/search", "/artist/42/related"]);
  assert.ok(
    result?.tracks.some(
      (row) => row.artistId === id(12) && row.source === "Deezer",
    ),
  );
});

test("Deezer related uses an exact seed ID and bridges only unambiguous Spotify names", async () => {
  const terms = [];
  const api = fixture([12, 14, 15], {
    12: "Verified Act",
    14: "Namesake",
    15: "Namesake",
  });
  const request = api.Request;
  api.Request = (def, args) => {
    if (def.name === "searchArtists") terms.push(args.searchTerm);
    return request(def, args);
  };
  const paths = [];
  const result = await readTrackFamily(
    api,
    [{ name: "Electro House", source: "MusicBrainz" }],
    {
      track: {
        uri: uri("track", 1),
        title: "Seed",
        artist: "Artist 9",
        album: "Album 9",
        durationMs: 0,
      },
      artist: { spotifyId: id(9), name: "Artist 9" },
      artistIds: new Set([id(9)]),
    },
    "tr",
    new AbortController().signal,
    {
      fetch: async (address) => {
        const { pathname } = new URL(address);
        paths.push(pathname);
        return Response.json({
          data:
            pathname === "/search/artist"
              ? [
                  { id: 42, name: "Artist 9" },
                  { id: 43, name: "Artist 9 Tribute" },
                ]
              : [
                  { id: 100, name: "Verified Act" },
                  { id: 101, name: "Namesake" },
                ],
        });
      },
    },
  );
  assert.deepEqual(paths, ["/search/artist", "/artist/42/related"]);
  assert.deepEqual(terms, ["Verified Act", "Namesake"]);
  assert.deepEqual(
    result.artists.map(({ spotifyId, source }) => [spotifyId, source]),
    [[id(12), "Deezer"]],
  );
});
