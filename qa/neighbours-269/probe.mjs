// Probe 2.69.0 — Nujabes neighbour + definition data path, real network.
// Bundles the shipped source modules (src/sources/**) with esbuild and runs
// them headless against the real endpoints. No Spicetify: the Spotify GraphQL
// steps are recorded as UNMEASURED, everything else is measured.
//
// Usage: node qa/neighbours-269/probe.mjs [--out name]
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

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

async function loadModule(rel) {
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

const utils = await loadModule("src/utils.ts");
const family = await loadModule("src/sources/track-family.ts");
const catalog = await loadModule("src/sources/family-catalog.ts");
const info = await loadModule("src/sources/genre-info.ts");

// ---- request log -----------------------------------------------------------
const log = [];
function loggedFetch(tag) {
  return async (url, init) => {
    const started = Date.now();
    const row = { at: new Date().toISOString(), tag, url: String(url) };
    try {
      const res = await fetch(url, init);
      row.status = res.status;
      row.ms = Date.now() - started;
      const text = await res.clone().text();
      row.bytes = text.length;
      log.push(row);
      return res;
    } catch (error) {
      row.status = "ERR";
      row.error = String(error);
      row.ms = Date.now() - started;
      log.push(row);
      throw error;
    }
  };
}

const deps = {
  fetch: loggedFetch("default"),
  storage: globalThis.localStorage,
  isOnline: () => true,
};

const SEEDS = [
  {
    title: "Another Reflection",
    artist: "Nujabes",
    album: "Kei Nishikori meets Nujabes",
    what: "live evidence track",
  },
  { title: "Feather", artist: "Nujabes", album: "Modal Soul", what: "album" },
  {
    title: "Aruarian Dance",
    artist: "Nujabes",
    album: "Departure",
    what: "compilation",
  },
  {
    title: "Vision Eyes",
    artist: "Uyama Hiroto",
    album: "A Son of the Sun",
    what: "collab-heavy",
  },
  {
    title: "Deeper Soul",
    artist: "Flamingo Pier",
    album: "Flamingo Pier",
    what: "small artist",
  },
];

const report = [];
// Ground truth for album/duration: the seed track as Deezer knows it.
async function deezerFact(title, artist) {
  const url = `https://api.deezer.com/search?${new URLSearchParams({ q: `${title} ${artist}` })}`;
  const res = await fetch(url);
  if (!res.ok) return { status: res.status };
  const body = await res.json();
  const key = (v) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const row = (body?.data ?? []).find(
    (r) =>
      key(r?.title) === key(title) &&
      key(r?.artist?.name) === key(artist),
  );
  return row
    ? {
        status: res.status,
        album: row.album?.title,
        durationMs: (row.duration ?? 0) * 1000,
        artistId: row.artist?.id,
        trackId: row.id,
      }
    : { status: res.status, rows: (body?.data ?? []).length };
}

for (const seed of SEEDS) {
  const started = Date.now();
  const fact = await deezerFact(seed.title, seed.artist);
  const track = {
    title: seed.title,
    artist: seed.artist,
    album: fact.album ?? seed.album,
    durationMs: fact.durationMs ?? 0,
    uri: undefined,
  };
  const rec = { seed, fact, track, steps: {} };
  log.length = 0;
  try {
    // 1. Deezer related names through the product function.
    const names = await utils.deezerRelatedNames(seed.artist, deps, track);
    rec.steps.deezer = {
      names,
      requests: log.map((r) => `${r.url} -> ${r.status}`),
    };
  } catch (error) {
    rec.steps.deezer = { error: String(error) };
  }
  log.length = 0;
  try {
    // 2. MusicBrainz recording identity match through the product function.
    const recMb = await utils.familyMusicBrainzRecording(track, deps);
    rec.steps.mbRecording = {
      found: Boolean(recMb),
      id: recMb?.id ?? null,
      title: recMb?.title ?? null,
      score: recMb?.score ?? null,
      releases: (recMb?.releases ?? []).map((r) => ({
        title: r.title,
        status: r.status,
        id: r.id,
      })),
      requests: log.map((r) => `${r.url} -> ${r.status}`),
    };
  } catch (error) {
    rec.steps.mbRecording = { error: String(error) };
  }
  log.length = 0;
  try {
    // 3. Album/label neighbourhood through the product function.
    const life = new AbortController();
    const cat = catalog.readFamilyCatalog(track, deps, life.signal);
    const neighborhood = await cat.neighborhood;
    const tags = await cat.genres;
    rec.steps.catalog = {
      neighborhood: (neighborhood ?? []).map((r) => r),
      genres: tags,
      requests: log.map((r) => `${r.url} -> ${r.status}`),
    };
  } catch (error) {
    rec.steps.catalog = { error: String(error) };
  }
  log.length = 0;
  try {
    // 4. Whole family lookup, headless: no Spotify GraphQL at all.
    const life = new AbortController();
    const result = await family.readTrackFamily(
      undefined,
      [{ name: "Hip-Hop/Rap", source: "Deezer" }],
      { track, artist: undefined, artistIds: new Set(), albumUri: undefined },
      "tr",
      life.signal,
      deps,
    );
    rec.steps.family = {
      tracks: result?.tracks.length ?? 0,
      artists: result?.artists.length ?? 0,
      albums: result?.albums.length ?? 0,
      requests: log.map((r) => `${r.url} -> ${r.status}`),
    };
  } catch (error) {
    rec.steps.family = { error: String(error) };
  }
  rec.ms = Date.now() - started;
  report.push(rec);
  console.log(
    seed.artist,
    "-",
    seed.title,
    "| deezer:",
    rec.steps.deezer?.names?.length ?? rec.steps.deezer?.error,
    "| mb:",
    rec.steps.mbRecording?.found ?? rec.steps.mbRecording?.error,
    "| hood:",
    rec.steps.catalog?.neighborhood?.length ?? rec.steps.catalog?.error,
    "| family:",
    rec.steps.family?.tracks ?? rec.steps.family?.error,
  );
}

// ---- definition path -------------------------------------------------------
const definitions = [];
for (const name of ["Hip-Hop/Rap", "Hip-hop", "Lo-Fi", "Trip-Hop"]) {
  info.resetGenreInfoStateForTests();
  memory.clear();
  log.length = 0;
  const started = Date.now();
  let interactive;
  try {
    interactive = await info.fetchGenreInfo(name, "tr", {
      interactive: true,
      fetcher: loggedFetch("info-interactive"),
      now: Date.now(),
    });
  } catch (error) {
    interactive = { error: String(error) };
  }
  definitions.push({
    name,
    ms: Date.now() - started,
    title: interactive.title,
    descSource: interactive.descSource,
    descUrl: interactive.descUrl,
    hasDescription: Boolean(interactive.description),
    description: (interactive.description ?? "").slice(0, 200),
    error: interactive.error,
    tried: interactive.tried,
    requests: log.map((r) => `${r.url} -> ${r.status} (${r.ms}ms)`),
  });
  console.log("definition", name, "->", interactive.title, interactive.descSource);
}

writeFileSync(
  resolve(outDir, "probe.json"),
  JSON.stringify({ when: new Date().toISOString(), report, definitions }, null, 2),
);
console.log("wrote", resolve(outDir, "probe.json"));
