// Replays recorded public Deezer data through the real panel model. No network.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";

const [input, output, src = "src", gate] = process.argv.slice(2);
const { chips, responses } = JSON.parse(await readFile(input, "utf8"));
assert.equal(Object.keys(chips).length, 120);
const {
  outputFiles: [bundle],
} = await build({
  stdin: {
    contents: `export { readTrackFamily } from './sources/track-family'; export { resetLookupState } from './utils';`,
    resolveDir: resolve(src),
    loader: "ts",
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
});
const { readTrackFamily, resetLookupState } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.contents).toString("base64")}`
);
const id = (n) => String(n).padStart(22, "0");
const uri = (kind, n) => `spotify:${kind}:${id(n)}`; // transport shape only, not playable Spotify IDs
const artist = ({ id: key, name }) => ({
  __typename: "Artist",
  uri: uri("artist", key),
  profile: { name },
});
const relatedByName = new Map();
for (const [path, { body }] of Object.entries(responses)) {
  if (!path.endsWith("/related?limit=8")) continue;
  for (const row of body?.data ?? []) {
    if (!relatedByName.has(row.name)) relatedByName.set(row.name, new Map());
    relatedByName.get(row.name).set(row.id, row);
  }
}
const result = [];
for (const [sampleId, chip] of Object.entries(chips)) {
  resetLookupState();
  let clock = Date.now(); // Offline replay measures rows, not provider timing.
  const {
    seedId,
    title,
    artist: name,
    album,
    durationMs,
    genres,
    source,
  } = chip;
  const requested = [];
  const unavailable = [];
  const api = {
    async Request({ name: operation }, args) {
      if (operation === "searchArtists") {
        const items = [
          ...(relatedByName.get(args.searchTerm)?.values() ?? []),
        ].map((row) => ({ data: artist(row) }));
        return { data: { searchV2: { artists: { items } } } };
      }
      if (operation !== "queryArtistOverview") return {};
      const key = Number(args.uri.split(":").at(-1));
      const path = `/artist/${key}/top?limit=3`;
      const top = responses[path];
      if (!top?.body?.data) unavailable.push(path);
      const items = (top?.body?.data ?? [])
        .filter((row) => row.artist?.id === key)
        .map((row) => ({
          track: {
            uri: uri("track", row.id),
            name: row.title,
            duration: { totalMilliseconds: row.duration * 1000 },
          },
        }));
      return {
        data: {
          artistUnion: {
            uri: args.uri,
            relatedContent: { relatedArtists: { items: [] } },
            discography: { topTracks: { items } },
          },
        },
      };
    },
  };
  let seedTrack = Number.MAX_SAFE_INTEGER;
  const trackSearch =
    responses[`/search?${new URLSearchParams({ q: `${title} ${name}` })}`];
  for (const row of trackSearch?.body?.data ?? []) {
    if (
      row.title === title &&
      row.artist?.id === seedId &&
      row.album?.title === album
    )
      seedTrack = row.id;
  }
  const family = await readTrackFamily(
    api,
    genres.map((label) => ({ name: label, source })),
    {
      track: {
        uri: uri("track", seedTrack),
        title,
        artist: name,
        album,
        durationMs,
      },
      artist: { spotifyId: id(seedId), name },
      artistIds: new Set([id(seedId)]),
    },
    "tr",
    new AbortController().signal,
    {
      now: () => (clock += 2500),
      fetch: async (address) => {
        const url = new URL(address);
        if (url.hostname !== "api.deezer.com") return Response.json({});
        const path = url.pathname + url.search;
        requested.push(path);
        const row = responses[path];
        if (!row?.body?.data) unavailable.push(path);
        return Response.json(row?.body ?? {}, { status: row?.status || 503 });
      },
    },
  );
  const nonSeed = ({ reason, artistId }) =>
    reason !== "seed" && artistId !== id(seedId);
  const tracks = (family?.tracks ?? []).filter(nonSeed);
  const artists = (family?.artists ?? []).filter(({ spotifyId, ...row }) =>
    nonSeed({ ...row, artistId: spotifyId }),
  );
  result.push({
    sampleId,
    tracks,
    artists,
    requested,
    unavailable: [...new Set(unavailable)],
  });
}
const summary = {
  source: "Fikstür · PROXY (Deezer)",
  tracks: result.length,
  withNonSeedRow: result.filter(
    (row) => row.tracks.length || row.artists.length,
  ).length,
  withNonSeedTrack: result.filter((row) => row.tracks.length).length,
  withUnavailableResponse: result.filter((row) => row.unavailable.length)
    .length,
  target: 96,
};
await writeFile(
  output,
  JSON.stringify({ summary, rows: result }, null, 2) + "\n",
);
console.log(summary);
if (gate === "gate")
  assert.ok(
    summary.withNonSeedRow >= summary.target,
    "120-track panel contains at least one non-seed row in >=80% of cases",
  );
