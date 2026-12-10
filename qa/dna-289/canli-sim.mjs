/**
 * 2.89 — CANLI SİMÜLASYON: Bonobo ve Roosevelt, «Electronic» kovası.
 *
 * Ürün kodu (src/sources/genre-info.ts) gerçek ağla çağrılır: mirror ve
 * MusicBrainz. Seed şekli canlıdaki gibidir — parça sonucu yalnız kova
 * (`seedGenres: ["Electronic"]`), sanatçı adı gerçek, komşular flyout'un
 * gerçek Deezer listesi (kart metnindeki `__wtgGenreDebug` kaydı).
 *
 * Dış API'lere ≤1 istek/s (kart güvenlik şartı 10); 429'da geri çekilir. Hiçbir
 * şey yazmaz — çıktı yalnız stdout.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const BU_KOK = path.dirname(fileURLToPath(import.meta.url));
const PROJE = path.resolve(BU_KOK, "../..");

const memory = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, v),
    removeItem: (k) => memory.delete(k),
  },
});

const { outputFiles } = await build({
  entryPoints: [path.join(PROJE, "src/sources/genre-info.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const urun = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const ARALIK_MS = 1100;
let son = 0;
const istekler = [];
async function saygili(url) {
  const gecen = Date.now() - son;
  if (gecen < ARALIK_MS) await new Promise((r) => setTimeout(r, ARALIK_MS - gecen));
  son = Date.now();
  const res = await fetch(url, {
    headers: {
      "Api-User-Agent":
        "WhatsThatGenre/2.3.3 (https://github.com/AbdullahPesteli/whatsThatGenre-plus)",
      "User-Agent":
        "wtg-dna-289/1.0 ( kanban olcum, salt-okur; +https://github.com/AbdullahPesteli/whatsThatGenre-plus )",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(25000),
  });
  istekler.push({ url, durum: res.status });
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 5000));
    return saygili(url);
  }
  return res;
}
const fetcher = async (url) => {
  const res = await saygili(url);
  return { ok: res.ok, status: res.status, json: async () => res.json() };
};

const SEEDS = [
  {
    kova: "Electronic",
    sanatci: "Bonobo",
    komsular: [
      "Nightmares On Wax",
      "Catching Flies",
      "Maribou State",
      "Zero 7",
      "Four Tet",
      "Kiasmos",
      "Caribou",
      "Thievery Corporation",
    ],
  },
  {
    kova: "Electronic",
    sanatci: "Roosevelt",
    komsular: [
      "Miami Horror",
      "Poolside",
      "Satin Jackets",
      "Paco Versailles",
      "The Knocks",
      "Franc Moody",
      "Kraak & Smaak",
      "SG Lewis",
    ],
  },
];

for (const seed of SEEDS) {
  urun.resetGenreInfoStateForTests();
  memory.clear();
  const info = await urun.fetchGenreInfo(seed.kova, "en", {
    fetcher,
    seedGenres: [seed.kova],
    seedArtist: seed.sanatci,
    seedNeighbours: seed.komsular,
    signal: AbortSignal.timeout(30000),
  });
  console.log(`\n=== ${seed.sanatci} / ${seed.kova} ===`);
  console.log("  temsilciler :", info.artists.slice(0, 5).map((a) => a.name).join(", "));
  console.log("  ilgili türler:", info.related.map((r) => r.name).join(", ") || "—");
  console.log("  teşhis      :", JSON.stringify(info.diagnostics));
}
console.log("\nistekler:", JSON.stringify(istekler, null, 1));
