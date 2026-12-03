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

function fixture(candidates) {
  return {
    async Request({ name }, { uri: artistUri }) {
      if (name === "searchGenres") return {};
      if (name === "searchArtists") {
        const items = candidates.map((n) => ({ data: artist(n) }));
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
            ...artist(n),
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

function family(candidates) {
  return readTrackFamily(
    fixture(candidates),
    [{ name: "House", source: "Discogs" }],
    {
      track: {
        uri: uri("track", 1),
        title: "Seed",
        artist: "Artist 9",
        album: "Album 9",
        durationMs: 0,
      },
      artist: candidates.includes(9)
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
