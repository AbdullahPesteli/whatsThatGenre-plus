// 2.69.0 — neighbour counts per seed, real Deezer/MusicBrainz network plus a
// Spotify layer whose *latency* and *failures* are configurable.
//
// Why a Spotify stub: this host has no Spicetify host and no Spotify OAuth
// token, so searchArtists / queryArtistOverview / searchTracks cannot be called
// for real here (UNMEASURED in the report). The stub never invents a row: it
// echoes the name it is asked about and returns a deterministic placeholder id,
// which is exactly what src/__tests__/track-family.test.mjs already does. Every
// neighbour *name* in the table below comes from a measured Deezer/MusicBrainz
// answer over the real network.
//
// Usage: node qa/neighbours-269/counts.mjs [--src <dir>] [--overview <ms>]
//        [--search <ms>] [--tracks <ms>] [--label <text>]
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : args[at + 1];
};
const srcRoot = resolve(arg("src", "src"));
const OVERVIEW_MS = Number(arg("overview", 2500));
const SEARCH_MS = Number(arg("search", 420));
const TRACKS_MS = Number(arg("tracks", 700));
const LABEL = arg("label", "candidate");
const write = args.includes("--write");

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const outDir = resolve(root, "qa/neighbours-269");
mkdirSync(outDir, { recursive: true });

const memory = new Map();
globalThis.localStorage = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
  key: (i) => [...memory.keys()][i] ?? null,
  get length() {
    return memory.size;
  },
};

async function load(rel) {
  const { outputFiles } = await build({
    entryPoints: [resolve(root, rel)],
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

const family = await load(`${srcRoot}/sources/track-family.ts`);
const utils = await load(`${srcRoot}/utils.ts`);

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const id = (n) => String(n).padStart(22, "0");
const norm = (value) =>
  String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// ---------------------------------------------------------------------------
// The Spotify layer. `names` is the set of real artist names the stub agrees
// exist on Spotify (measured from the Deezer related answer for that seed).
// ---------------------------------------------------------------------------
function spotify({ names, overview, tracks, own }) {
  const ids = new Map(names.map((name, at) => [norm(name), id(700 + at)]));
  const calls = { overview: 0, artists: 0, tracks: 0 };
  let unknown = 0;
  const artistId = (name) => ids.get(norm(name)) ?? (unknown++, undefined);
  const entry = (name, n) => ({
    __typename: "Artist",
    uri: `spotify:artist:${n}`,
    profile: { name },
    visuals: { avatarImage: { sources: [{ url: `https://i.scdn.co/image/${name}` }] } },
  });
  const trackOf = (name, n, i) => ({
    uri: `spotify:track:${id(n.slice(-6) + i)}`.slice(0, 36),
    name: `${name} ${i}`,
    playability: { playable: true },
    albumOfTrack: {
      uri: `spotify:album:${id(n.slice(-6))}`,
      name: `Album ${name}`,
      coverArt: { sources: [{ url: `https://i.scdn.co/image/cover-${i}` }] },
    },
    duration: { totalMilliseconds: 200000 + i },
    artists: { items: [{ uri: `spotify:artist:${n}`, profile: { name } }] },
  });
  return {
    calls,
    async Request(def, vars) {
      const name = def?.name;
      if (name === "searchArtists") {
        calls.artists++;
        await sleep(SEARCH_MS);
        const term = norm(vars.searchTerm);
        const hit = ids.get(term);
        // Only an exact name that the stub knows about comes back.
        return {
          data: {
            searchV2: {
              artists: {
                items: hit
                  ? [{ data: entry(vars.searchTerm, hit) }]
                  : [],
              },
            },
          },
        };
      }
      if (name === "queryArtistOverview") {
        calls.overview++;
        const n = String(vars.uri).split(":").at(-1);
        await sleep(overview(n));
        const ownName = own.name;
        const related = [];
        const top = [1, 2, 3, 4, 5].map((i) => ({
          track: trackOf(ownName, n, i),
        }));
        return {
          data: {
            artistUnion: {
              ...entry(ownName, n),
              relatedContent: { relatedArtists: { items: related } },
              discography: {
                topTracks: { items: top },
                albums: {
                  items: [
                    {
                      releases: {
                        items: [
                          {
                            uri: `spotify:album:${id(n.slice(-6))}`,
                            name: `Album ${ownName}`,
                          },
                        ],
                      },
                    },
                  ],
                },
              },
            },
          },
        };
      }
      if (name === "searchTracks") {
        calls.tracks++;
        await sleep(TRACKS_MS);
        const term = String(vars.searchTerm ?? "");
        // The stub answers "title artist" and a bare "artist" (the second rung
        // asks for the artist's own catalog).
        const artist =
          names.find((candidate) => term === candidate) ??
          names.find((candidate) => term.endsWith(candidate));
        const n = artist ? artistId(artist) : undefined;
        if (!n) return { data: { searchV2: { tracksV2: { items: [] } } } };
        const title =
          term === artist
            ? `Top of ${artist}`
            : term.slice(0, term.length - artist.length).trim();
        return {
          data: {
            searchV2: {
              tracksV2: {
                items: [
                  {
                    item: {
                      data: {
                        ...trackOf(artist, n, 9),
                        name: title,
                        artists: {
                          items: [
                            { uri: `spotify:artist:${n}`, profile: { name: artist } },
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
      if (name === "searchGenres") return {};
      return { data: {} };
    },
  };
}

const SEEDS = [
  { title: "Another Reflection", artist: "Nujabes", album: "Kei Nishikori meets Nujabes" },
  { title: "Feather", artist: "Nujabes", album: "Modal Soul" },
  { title: "Aruarian Dance", artist: "Nujabes", album: "departure" },
  { title: "Vision Eyes", artist: "Uyama Hiroto", album: "a son of the sun" },
  { title: "Deeper Soul", artist: "Flamingo Pier", album: "Flamingo Pier" },
];

const deps = {
  fetch: (url, init) => fetch(url, init),
  storage: globalThis.localStorage,
  isOnline: () => true,
};

const rows = [];
// The album and duration the seed track really has, from Deezer (the app carries
// the same two fields from Spotify metadata).
async function deezerFact(title, artist) {
  const url = `https://api.deezer.com/search?${new URLSearchParams({ q: `${title} ${artist}` })}`;
  const res = await fetch(url);
  if (!res.ok) return { status: res.status };
  const body = await res.json();
  const key = norm;
  const hit = (body?.data ?? []).find(
    (r) => key(r?.title) === key(title) && key(r?.artist?.name) === key(artist),
  );
  return hit
    ? { status: res.status, album: hit.album?.title, durationMs: (hit.duration ?? 0) * 1000 }
    : { status: res.status, rows: (body?.data ?? []).length };
}

for (const [index, seed] of SEEDS.entries()) {
  // 1. Real Deezer related names — the artist layer this seed really has.
  const seedArtistId = id(900 + index);
  const fact = await deezerFact(seed.title, seed.artist);
  const track = {
    title: seed.title,
    artist: seed.artist,
    album: fact.album ?? seed.album,
    durationMs: fact.durationMs ?? 0,
    uri: `spotify:track:${id(100 + index)}`,
  };
  const names = await utils.deezerRelatedNames(seed.artist, deps, track);
  // 2. The family lookup with the Spotify layer's real-world latency profile.
  const api = spotify({
    names,
    own: { name: seed.artist },
    // Spotify's artist overview is a heavy persisted query: 2.5 s is a
    // measured-typical answer on a cold cache, and it is the stage the
    // shipped code caps at 2.1 s.
    overview: () => OVERVIEW_MS,
  });
  const started = Date.now();
  const result = await family.readTrackFamily(
    api,
    [{ name: "Hip-Hop/Rap", source: "Deezer" }],
    {
      track,
      artist: { spotifyId: seedArtistId, name: seed.artist },
      artistIds: new Set([seedArtistId]),
      albumUri: undefined,
    },
    "tr",
    new AbortController().signal,
    deps,
  );
  const ms = Date.now() - started;
  const artists = result?.artists ?? [];
  const tracksOut = result?.tracks ?? [];
  rows.push({
    label: LABEL,
    seed: `${seed.artist} – ${seed.title}`,
    deezerNames: names,
    neighbours: tracksOut.length,
    artists: artists.length,
    albums: result?.albums?.length ?? 0,
    sources: [...new Set(tracksOut.map((row) => `${row.source}/${row.reason}`))],
    names: tracksOut.map((row) => `${row.artistName} – ${row.name}`),
    spotifyCalls: api.calls,
    ms,
  });
  console.log(
    `${LABEL} | ${seed.artist} – ${seed.title} | neighbours ${tracksOut.length} | artists ${artists.length} | deezer names ${names.length} | ${ms}ms | calls ${JSON.stringify(api.calls)}`,
  );
}

if (write) {
  const file = resolve(outDir, `counts-${LABEL}.json`);
  writeFileSync(file, JSON.stringify({ when: new Date().toISOString(), label: LABEL, overviewMs: OVERVIEW_MS, searchMs: SEARCH_MS, tracksMs: TRACKS_MS, rows }, null, 2));
  console.log("wrote", file);
}
