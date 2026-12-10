/**
 * 2.84.0 ÖLÇÜMÜ — ürünün TÜR sütunu temsilcileri, 30 seed, gerçek veri.
 *
 * Kart: «qa/dna-282/olcum.mjs mantığıyla yeni kodun 30 seed ölçümü». Bu betik
 * kopya bir kural yazmaz: `src/sources/genre-info.ts`'i esbuild ile paketleyip
 * ÜRÜNÜN kendisini çağırır — kova slug'ı yerine seed'in ince türüne giden
 * merdiven dâhil. Generic tanımı ve tür uyumu `qa/dna-282/lib/olcum-paylas.mjs`
 * ile birebir aynıdır (Deezer nb_fan ≥ 500.000 VEYA ListenBrainz ilk 1000).
 *
 * Ağ: ayna istekleri `muzSlug` (dna-282 önbelleği + 1,1 s kapı), Deezer/MB
 * istekleri `sanatciOlc` üzerinden aynı kapıdan. Taban sayıları
 * `qa/dna-282/olcum.json`'dan okunur — aynı koşuda üretilmiş taban.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { KOK } from "../dna-282/lib/at.mjs";
import { lbGlobalTop, muzSlug, norm } from "../dna-282/lib/kaynaklar.mjs";
import { ozet, sanatciOlc, uyum } from "../dna-282/lib/olcum-paylas.mjs";

const BU_KOK = path.dirname(fileURLToPath(import.meta.url));
const PROJE = path.resolve(BU_KOK, "../..");

// localStorage: ürün kaydı burada tutuyor; koşu bellekte kalsın.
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

const found = () => ({ ok: false, status: 404, json: async () => ({}) });
/** Ayna: dna-282 önbelleği + 1,1 s istek kapısı. Diğer hostlar bu ölçümde yok. */
async function fetcher(url) {
  if (url.includes("lucasoe.github.io")) {
    const slug = /\/api\/([\w-]+)\.json$/.exec(url)?.[1];
    const page = slug ? await muzSlug(slug) : null;
    if (!page) return found();
    return {
      ok: true,
      status: 200,
      json: async () => ({
        pageProps: {
          genresAdvancedInfo: { description: page.genreName ?? slug },
          topArtists: page.topArtists.map((name) => ({ name })),
          relatedGenres: (page.relatedGenres ?? []).map((genre) => ({ genre })),
        },
      }),
    };
  }
  return found();
}

const secim = JSON.parse(fs.readFileSync(path.join(KOK, "secim.json"), "utf8"));
const taban = JSON.parse(fs.readFileSync(path.join(KOK, "olcum.json"), "utf8"));
const tabanH = new Map(taban.satirlar.map((row) => [row.no, row]));
const globalTop = await lbGlobalTop();
const LIMIT = Number(process.env.LIMIT ?? 0) || secim.seeds.length;

const satirlar = [];
for (const seed of secim.seeds.slice(0, LIMIT)) {
  urun.resetGenreInfoStateForTests();
  const info = await urun.fetchGenreInfo(seed.kova, "en", {
    fetcher,
    seedGenres: seed.turler ?? [],
    seedArtist: seed.sanatci,
    signal: AbortSignal.timeout(30000),
  });
  const adlar = info.artists.map((artist) => artist.name).slice(0, 10);
  const temsilciler = [];
  for (const ad of adlar) temsilciler.push(await sanatciOlc(ad, globalTop));
  const o = ozet(temsilciler);
  const u = uyum(seed.turler, temsilciler);
  const t = tabanH.get(seed.no);
  satirlar.push({
    no: seed.no,
    sanatci: seed.sanatci,
    grup: seed.grup,
    kova: seed.kova,
    turler: seed.turler,
    yeni: {
      kaynak: info.artistSource ?? "yok",
      ...o,
      uyum: u,
      genericTemsilciler: temsilciler
        .filter((x) => x.generic)
        .map((x) => `${x.ad} (${x.fan})`),
      list: temsilciler.map((x) => ({
        ad: x.ad,
        fan: x.fan,
        generic: x.generic,
        mbTags: x.mbTags ? x.mbTags.slice(0, 6) : null,
      })),
    },
    taban: {
      kaynak: t.taban.kaynak,
      slug: t.taban.slug,
      genericOran: t.taban.genericOran,
      uyum: t.taban.uyum,
    },
    delta: {
      genericOran: Number(((o.genericOran ?? 0) - (t.taban.genericOran ?? 0)).toFixed(3)),
      sanatciUyumu: Number(
        ((u.sanatciUyumu ?? 0) - (t.taban.uyum.sanatciUyumu ?? 0)).toFixed(3),
      ),
    },
  });
  console.log(
    `${String(seed.no).padStart(2)} [${seed.kova}→${info.artistSource ?? "yok"}] ${seed.sanatci}: ` +
      `taban ${((t.taban.genericOran ?? 0) * 100).toFixed(0)}% → yeni ${((o.genericOran ?? 0) * 100).toFixed(0)}% | ` +
      `uyum ${t.taban.uyum.sanatciUyumu} → ${u.sanatciUyumu} :: ${adlar.slice(0, 4).join(", ")}`,
  );
}

const ort = (rows, pick) => {
  const values = rows.map(pick).filter((value) => value !== null && value !== undefined);
  return values.length
    ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(3))
    : null;
};
function grupla(key) {
  const groups = {};
  for (const row of satirlar) (groups[key(row)] ??= []).push(row);
  const out = {};
  for (const [name, rows] of Object.entries(groups))
    out[name] = {
      seed: rows.length,
      tabanGenericOran: ort(rows, (r) => r.taban.genericOran),
      yeniGenericOran: ort(rows, (r) => r.yeni.genericOran),
      tabanUyum: ort(rows, (r) => r.taban.uyum.sanatciUyumu),
      yeniUyum: ort(rows, (r) => r.yeni.uyum.sanatciUyumu),
      olcumDisi: rows.filter((r) => r.yeni.olculenSayi === 0).map((r) => r.no),
    };
  return out;
}

const toplam = {
  tabanGenericOran: ort(satirlar, (r) => r.taban.genericOran),
  yeniGenericOran: ort(satirlar, (r) => r.yeni.genericOran),
  tabanUyum: ort(satirlar, (r) => r.taban.uyum.sanatciUyumu),
  yeniUyum: ort(satirlar, (r) => r.yeni.uyum.sanatciUyumu),
  fineKullananSeed: satirlar.filter((r) => r.yeni.kaynak === "fine").length,
  kovaKullananSeed: satirlar.filter((r) => r.yeni.kaynak !== "fine").length,
};

fs.mkdirSync(BU_KOK, { recursive: true });
fs.writeFileSync(
  path.join(BU_KOK, "olcum.json"),
  `${JSON.stringify(
    {
      olcum: "2.84 ürün kodu (ince tür merdiveni) — 30 seed",
      tarih: new Date().toISOString(),
      yontem:
        "src/sources/genre-info.ts esbuild ile paketlenip doğrudan çağrıldı; generic/uyum tanımı qa/dna-282/lib/olcum-paylas.mjs ile aynı",
      genericTanimi:
        "Deezer nb_fan >= 500000 VEYA ListenBrainz site-geneli all-time ilk 1000",
      toplam,
      grupBazinda: grupla((r) => r.grup),
      kovaBazinda: grupla((r) => r.kova),
      satirlar,
    },
    null,
    1,
  )}\n`,
);

console.log("\nTOPLAM:", JSON.stringify(toplam));
console.log("\nGRUP:", JSON.stringify(grupla((r) => r.grup), null, 1));
