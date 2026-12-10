// 2.70.0 — hangi CANLI dal 0 komşu üretiyor? Başsızda 6 veren kod, canlı
// Spicetify şekilleriyle koşulduğunda nerede düşüyor?
//
// Bu betik ağa çıkmaz: Deezer yanıtı 2.69'un kaydettiği fikstürden gelir.
// Spotify katmanı senaryo başına değişir; her senaryo taze bir storage ile
// koşar (canlı istemcide storage kalıcıdır — bkz. S6/S7).
//
// Usage: node qa/neighbours-270/live-shapes.mjs [--src <dir>] [--only <name>]
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : args[at + 1];
};
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const srcRoot = resolve(arg("src", resolve(root, "src")));
const only = arg("only", "");

const recorded = JSON.parse(
  await readFile(resolve(root, "qa/fixtures/deezer-nujabes-recorded.json"), "utf8"),
);

function storage() {
  const memory = new Map();
  return {
    memory,
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, String(v)),
    removeItem: (k) => memory.delete(k),
    key: (i) => [...memory.keys()][i] ?? null,
    get length() {
      return memory.size;
    },
  };
}

async function load(rel) {
  const { outputFiles } = await build({
    entryPoints: [resolve(srcRoot, rel)],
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

const family = await load("sources/track-family.ts");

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

const names = recorded.related.body.data.map((row) => row.name);
const ids = new Map(names.map((name, at) => [norm(name), id(700 + at)]));

const deezer = async (address) => {
  const { pathname } = new URL(address);
  if (pathname === "/search/artist") return Response.json(recorded.search.body);
  if (/^\/artist\/\d+\/related$/.test(pathname))
    return Response.json(recorded.related.body);
  return Response.json({});
};

const entry = (name, n) => ({
  __typename: "Artist",
  uri: `spotify:artist:${n}`,
  profile: { name },
  visuals: { avatarImage: { sources: [{ url: `https://i.scdn.co/image/${n}` }] } },
  stats: { monthlyListeners: 90000 },
});

const trackOf = (name, n, i) => ({
  uri: `spotify:track:${id(Number(n.slice(-4)) * 10 + i)}`,
  name: `${name} ${i}`,
  playability: { playable: true },
  albumOfTrack: {
    uri: `spotify:album:${id(Number(n.slice(-4)) * 10 + i + 5)}`,
    name: `Album ${name}`,
    coverArt: { sources: [{ url: `https://i.scdn.co/image/c${i}` }] },
  },
  duration: { totalMilliseconds: 200000 + i },
  artists: { items: [{ uri: `spotify:artist:${n}`, profile: { name } }] },
});

/**
 * Canlı Spicetify katmanı. Her düğme, canlıda gözlenebilen bir davranış:
 *  - related:      queryArtistOverview relatedContent dolu/boş
 *  - topTracks:    artistUnion.discography.topTracks dolu/boş (zaman aşımı DEĞİL)
 *  - overviewMs:   özet sorgusunun gerçek gecikmesi (canlı soğuk önbellek 2.5 s)
 *  - tracksError:  searchTracks persisted query hatası
 *  - tracksMs:     searchTracks gecikmesi
 */
function spotify(opts = {}) {
  const {
    related = "empty",
    topTracks = "filled",
    overviewMs = () => 300,
    tracksError = false,
    tracksMs = 600,
    artistsOk = true,
  } = opts;
  const calls = { overview: 0, artists: 0, tracks: 0 };
  return {
    calls,
    async Request(def, vars) {
      const name = def?.name;
      if (name === "searchArtists") {
        calls.artists++;
        if (!artistsOk) return { errors: [{ message: "PersistedQueryNotFound" }] };
        const term = norm(vars.searchTerm);
        const hit = ids.get(term);
        return {
          data: {
            searchV2: {
              artists: {
                items: hit ? [{ data: entry(vars.searchTerm, hit) }] : [],
              },
            },
          },
        };
      }
      if (name === "queryArtistOverview") {
        calls.overview++;
        const n = String(vars.uri).split(":").at(-1);
        await sleep(overviewMs(n));
        const relatedItems =
          related === "filled"
            ? names.slice(0, 8).map((name_) => entry(name_, ids.get(norm(name_))))
            : [];
        const top =
          topTracks === "filled"
            ? [1, 2, 3, 4, 5].map((i) => ({
                track: trackOf(vars.uri === `spotify:artist:${id(9)}` ? "Nujabes seed" : "Artist", n, i),
              }))
            : [];
        return {
          data: {
            artistUnion: {
              ...entry("Artist", n),
              relatedContent: { relatedArtists: { items: relatedItems } },
              discography: { topTracks: { items: top }, albums: { items: [] } },
            },
          },
        };
      }
      if (name === "searchTracks") {
        calls.tracks++;
        if (tracksError) return { errors: [{ message: "PersistedQueryNotFound" }] };
        await sleep(tracksMs);
        const term = String(vars.searchTerm ?? "");
        const artist =
          names.find((candidate) => norm(candidate) === norm(term)) ??
          names.find((candidate) => norm(term).endsWith(norm(candidate)));
        if (!artist) return { data: { searchV2: { tracksV2: { items: [] } } } };
        const n = ids.get(norm(artist));
        return {
          data: {
            searchV2: {
              tracksV2: {
                items: [
                  {
                    item: {
                      data: {
                        ...trackOf(artist, n, 7),
                        name: `Top of ${artist}`,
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

const seedArtists = [
  {
    title: "Another Reflection",
    artist: "Nujabes",
    album: "Kei Nishikori meets Nujabes",
    durationMs: 224000,
  },
];

const SCENARIOS = [
  ["S1 topTracks boş, Deezer related 8", { topTracks: "empty" }],
  ["S2 related dolu + topTracks boş", { related: "filled", topTracks: "empty" }],
  ["S3 searchTracks hata", { topTracks: "empty", tracksError: true }],
  ["S4 özet 2.5 s (bütçe 2.1 s)", { overviewMs: () => 2500 }],
  ["S5 searchArtists hata", { topTracks: "empty", artistsOk: false }],
  ["S6 mutlu yol (topTracks dolu)", { topTracks: "filled" }],
  ["S7 related dolu + topTracks dolu", { related: "filled", topTracks: "filled" }],
  // Canlındaki gerçek gecikme profili: arama ucu 2.2–2.6 s, özet 2.5 s.
  ["S8 searchTracks 2.5 s (2. kademe bütçesi 1.6 s)", { topTracks: "empty", tracksMs: 2500 }],
  ["S9 özet 2.6 s + searchTracks 0.9 s", { topTracks: "filled", overviewMs: () => 2600 }],
  ["S10 özet 2.6 s + searchTracks 2.2 s", { topTracks: "filled", overviewMs: () => 2600, tracksMs: 2200 }],
  ["S11 özet 2.6 s + topTracks boş + arama 0.9 s", { topTracks: "empty", overviewMs: () => 2600 }],
];

for (const [label, opts] of SCENARIOS) {
  if (only && !label.toLowerCase().includes(only.toLowerCase())) continue;
  const store = storage();
  // Canlı istemci: yarım saat önceki bir önceki sürüm Deezer/tür kayıtları
  // yazmış olabilir. İlk tur bunu boş bırakır; S6+ kalıcı kayıtla koşar.
  const api = spotify(opts);
  const seedArtistId = id(9);
  const started = Date.now();
  const track = { ...seedArtists[0], uri: `spotify:track:${id(1)}` };
  const result = await family.readTrackFamily(
    api,
    [{ name: "Hip-Hop/Rap", source: "Deezer" }],
    {
      track,
      artist: { spotifyId: seedArtistId, name: "Nujabes" },
      artistIds: new Set([seedArtistId]),
      albumUri: undefined,
    },
    "tr",
    new AbortController().signal,
    { fetch: deezer, storage: store, isOnline: () => true, now: () => Date.now() },
  );
  const ms = Date.now() - started;
  const rows = result?.tracks ?? [];
  console.log(
    `${label} | ${result ? "" : "family UNDEFINED | "}komşu ${rows.length} | sanatçı ${result?.artists?.length ?? 0} | ${ms}ms | calls ${JSON.stringify(api.calls)}`,
  );
  if (rows.length)
    console.log(`    ${rows.map((row) => `${row.artistName} – ${row.name} (${row.source}/${row.reason})`).join(", ")}`);
}
