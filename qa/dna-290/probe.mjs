/**
 * 2.90 node ölçümü — ÜRÜN modülü, CANLI ŞEKİL, fixture'lı ağ.
 *
 * Kart `t_2b112b4a`. Amaç: canlıdaki kusuru (Bonobo/Roosevelt «Electronic» →
 * Various Artists, U2, Bowie, Depeche Mode, The Smashing Pumpkins) kaynağın
 * kendi kodunda yeniden üretmek ve hangi halkanın geçirdiğini yazmak.
 *
 *   node qa/dna-290/probe.mjs
 *
 * Not: bu betik ÜRÜNÜN SÜTUN GİRİŞİNİ değil `src/sources/genre-info.ts`
 * modülünü paketler — canlı ile ölçüm arasındaki farkın kendisi de bu kartın
 * konusu (`qa/dna-290/RAPOR.md`). Sütunun gerçek girişi için
 * `qa/dna-290/dist-live-shape.mjs`.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import {
  BONOBO_MBID,
  ROOSEVELT_MBID,
  NUJABES_MBID,
  artistTags,
  bonoboNeighbours,
  electronicBucketArtists,
  mirrorPages,
  nujabesNeighbours,
  rooseveltNeighbours,
  spotifyIds,
} from "./fixtures.mjs";

const BURASI = path.dirname(fileURLToPath(import.meta.url));
const KOK = path.resolve(BURASI, "../..");

const memory = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, v),
    removeItem: (k) => memory.delete(k),
    clear: () => memory.clear(),
    key: () => null,
    get length() {
      return memory.size;
    },
  },
});

const paketle = async (giris) => {
  const { outputFiles } = await build({
    entryPoints: [path.join(KOK, giris)],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  return import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].text).toString("base64")
  );
};

export const urun = await paketle("src/sources/genre-info.ts");

const ok = (data) => ({ ok: true, status: 200, json: async () => data });
const yok = () => ({ ok: false, status: 404, json: async () => ({}) });

export function fetcherYap(log = []) {
  return async function fetcher(url) {
    log.push(url);
    const u = new URL(url);
    if (u.hostname === "lucasoe.github.io") {
      const slug = /\/api\/([\w-]+)\.json$/.exec(u.pathname)?.[1];
      const page = slug ? mirrorPages[slug] : undefined;
      if (!page) return yok();
      return ok({
        pageProps: {
          genresAdvancedInfo: { description: page.description },
          topArtists: page.topArtists.map((name) => ({ name })),
          relatedGenres: page.relatedGenres.map((genre) => ({ genre })),
        },
      });
    }
    if (u.hostname === "musicbrainz.org") {
      if (u.pathname === "/ws/2/url") {
        const resource = u.searchParams.get("resource") ?? "";
        const id = /\/([A-Za-z0-9]{22})$/.exec(resource)?.[1];
        const name = Object.keys(spotifyIds).find(
          (key) => spotifyIds[key] === id,
        );
        const mbid =
          name === "Bonobo"
            ? BONOBO_MBID
            : name === "Roosevelt"
              ? ROOSEVELT_MBID
              : name === "Nujabes"
                ? NUJABES_MBID
                : undefined;
        return mbid
          ? ok({
              relations: [
                { "target-type": "artist", artist: { id: mbid, name } },
              ],
            })
          : ok({ relations: [] });
      }
      const detail = /^\/ws\/2\/artist\/([0-9a-f-]{36})$/.exec(u.pathname);
      if (detail) {
        const tags = artistTags[detail[1]] ?? [];
        return ok({
          id: detail[1],
          name:
            detail[1] === BONOBO_MBID
              ? "Bonobo"
              : detail[1] === ROOSEVELT_MBID
                ? "Roosevelt"
                : "Nujabes",
          genres: tags.slice(0, 3).map((name, at) => ({ name, count: 3 - at })),
          tags: tags.map((name, at) => ({ name, count: 3 - at })),
        });
      }
      if (u.pathname === "/ws/2/artist") {
        const query = u.searchParams.get("query") ?? "";
        const tag = /^tag:"(.*)"$/.exec(query)?.[1];
        if (tag) {
          if (/^electronic$/i.test(tag))
            return ok({
              artists: electronicBucketArtists.map((artist, at) => ({
                ...artist,
                score: 100 - at,
                tags: [
                  { name: tag.toLowerCase(), count: 40 - at },
                  ...(artist.name === "Various Artists"
                    ? [{ name: "various", count: 12 }]
                    : []),
                ],
              })),
              count: electronicBucketArtists.length,
            });
          return ok({ artists: [] });
        }
        const name = /^artist:"(.*)"$/.exec(query)?.[1];
        const mbid =
          name === "Bonobo"
            ? BONOBO_MBID
            : name === "Roosevelt"
              ? ROOSEVELT_MBID
              : name === "Nujabes"
                ? NUJABES_MBID
                : undefined;
        return ok({
          artists: mbid
            ? [
                {
                  id: mbid,
                  name,
                  score: 100,
                  genres: (artistTags[mbid] ?? [])
                    .slice(0, 3)
                    .map((n, at) => ({ name: n, count: 3 - at })),
                  tags: (artistTags[mbid] ?? []).map((n, at) => ({
                    name: n,
                    count: 3 - at,
                  })),
                },
              ]
            : [],
        });
      }
      return ok({});
    }
    return yok();
  };
}

const seeds = [
  {
    ad: "Bonobo / Electronic",
    kova: "Electronic",
    sanatci: "Bonobo",
    komsular: bonoboNeighbours,
  },
  {
    ad: "Roosevelt / Electronic",
    kova: "Electronic",
    sanatci: "Roosevelt",
    komsular: rooseveltNeighbours,
  },
  {
    ad: "Nujabes / Hip-Hop/Rap",
    kova: "Hip-Hop/Rap",
    sanatci: "Nujabes",
    komsular: nujabesNeighbours,
  },
];

const log = [];
const fetcher = fetcherYap(log);

console.log(
  `ÜRÜN: ${path.relative(KOK, path.join(KOK, "src/sources/genre-info.ts"))}`,
);
for (const seed of seeds) {
  memory.clear();
  log.length = 0;
  urun.resetGenreInfoStateForTests();
  const info = await urun.fetchGenreInfo(seed.kova, "tr", {
    fetcher,
    interactive: true,
    seedGenres: [seed.kova],
    seedArtist: seed.sanatci,
    seedArtistId: spotifyIds[seed.sanatci],
    seedNeighbours: seed.komsular,
    signal: AbortSignal.timeout(20000),
  });
  console.log(`\n=== ${seed.ad} ===`);
  console.log(
    "  temsilciler:",
    info.artists.map((a) => a.name).join(", ") || "(boş)",
  );
  console.log(
    "  ilgili     :",
    info.related.map((r) => r.name).join(", ") || "(boş)",
  );
  console.log("  artistSource:", info.artistSource ?? "—");
  console.log("  diagnostics:", JSON.stringify(info.diagnostics ?? null));
  console.log(
    "  cache      :",
    [...memory.keys()].join(" | ") || "(yazılmadı)",
  );
  console.log(
    "  istekler   :\n    " +
      log.map((u) => u.replace("https://", "")).join("\n    "),
  );
}

const rapor = path.join(BURASI, "probe.json");
fs.writeFileSync(
  rapor,
  JSON.stringify(
    {
      urun: "src/sources/genre-info.ts (modül, dist DEĞİL)",
      seeds: seeds.map((s) => s.ad),
      memory: [...memory.keys()],
    },
    null,
    1,
  ) + "\n",
);
console.log(`\n-> ${path.relative(KOK, rapor)}`);

/* ------------------------------------------------------------------ */
/* 2.90 — CANLI DEPO: 2.88'in yazdığı rev 10 kaydı hâlâ taze            */
/* ------------------------------------------------------------------ */
/**
 * Canlı localStorage'da duran kayıt (Jack, 2026-12-10 06:25 +03):
 *
 *   wtg:genre:v1:tr:electronic:downtempo|trip hop|nu jazz|acid jazz
 *   wtg:genre:v1:tr:electronic
 *   → {revision:10, until:2027-01-09T03:25:12Z, value:{artists:[Various
 *      Artists, U2, David Bowie, Depeche Mode, The Smashing Pumpkins],
 *      artistSource:"musicbrainz", ...}}
 *
 * `revision:10` 2.88'in revizyonudur (cecb75f yorumu: "Revision 10 (tr)/9 (en):
 * 2.88 …"). Yani 2.89 revizyonu ARTIRMADI: kayıt taze kalıyor ve `interactive`
 * yol onu ağa hiç çıkmadan döndürüyor — teşhis de yazılmıyor.
 */
const zehirli = (lang, anahtar, adlar) => ({
  revision: 10,
  until: Date.parse("2027-01-09T03:25:12Z"),
  value: {
    query: "Electronic",
    lang,
    definitionLang: lang,
    description:
      "Electronic music is music that employs electronic musical instruments.",
    artists: adlar.map((name) => ({ name })),
    related: [{ name: "Müzik" }],
    attribution: [],
    artistSource: "musicbrainz",
  },
});

const VARIOUS = [
  "Various Artists",
  "U2",
  "David Bowie",
  "Depeche Mode",
  "The Smashing Pumpkins",
];

for (const [lang, suffix] of [
  ["tr", ":downtempo|trip hop|nu jazz|acid jazz"],
  ["tr", ""],
]) {
  memory.clear();
  log.length = 0;
  urun.resetGenreInfoStateForTests();
  const key = `wtg:genre:v1:${lang}:electronic${suffix}`;
  memory.set(key, JSON.stringify(zehirli(lang, key, VARIOUS)));
  const info = await urun.fetchGenreInfo("Electronic", lang, {
    fetcher,
    interactive: true,
    seedGenres: ["Electronic"],
    seedArtist: "Bonobo",
    seedArtistId: spotifyIds.Bonobo,
    seedNeighbours: bonoboNeighbours,
    signal: AbortSignal.timeout(20000),
  });
  console.log(`\n=== ZEHİRLİ DEPO (${key}) ===`);
  console.log("  temsilciler:", info.artists.map((a) => a.name).join(", "));
  console.log("  ilgili     :", info.related.map((r) => r.name).join(", "));
  console.log("  cached     :", info.cached === true);
  console.log("  diagnostics:", JSON.stringify(info.diagnostics ?? null));
  console.log("  istek sayısı:", log.length);
}
