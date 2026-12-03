import assert from "node:assert/strict";
import test from "node:test";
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
              topTracks: { items },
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
  const { tracks } = await family([12, 13]);
  assert.deepEqual(
    tracks.map(({ uri }) => uri),
    [uri("track", 121), uri("track", 131)],
  );
});

test("the source artist can contribute an eligible track in the first rung, excluding the current track", async () => {
  const { tracks } = await family([12, 9, 13]);
  assert.deepEqual(
    tracks.map(({ uri }) => uri),
    [uri("track", 92), uri("track", 121), uri("track", 131)],
  );
});

test("the source artist and their albums do not appear in discovery sections", async () => {
  const { artists, albums } = await family([12, 9, 13]);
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
    names: { 12: "Alternative & Rock", 14: "Alternative Roots" },
    evidence: [{ name: "Alternative Rock", source: "MusicBrainz" }],
  });
  assert.deepEqual(
    result.artists.map((row) => row.spotifyId),
    [id(13), id(14)],
  );
  assert.deepEqual(
    result.tracks.map((row) => row.artistId),
    [id(13), id(14)],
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
