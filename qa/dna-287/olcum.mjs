/**
 * 2.87.0 ÖLÇÜMÜ — ürünün TÜR sütunu, 30 seed, gerçek veri.
 *
 * Kart: «qa/dna-287/olcum.json (aynı 30 seed, qa/dna-284/olcum.mjs yöntemi)».
 * Yöntem birebir aynı: `src/sources/genre-info.ts` esbuild ile paketlenir ve
 * ÜRÜNÜN kendisi çağrılır; generic tanımı ve tür uyumu
 * `qa/dna-282/lib/olcum-paylas.mjs`'den gelir (Deezer nb_fan ≥ 500.000 VEYA
 * ListenBrainz ilk 1000).
 *
 * 2.87'nin farkı: sütuna seed'in KOMPŞULARI da geçilir (flyout'un Deezer
 * related listesi, `qa/dna-282/komsular.json`). İki geçiş koşulur:
 *
 *  1. `etiketli`  — komşu + kendi MusicBrainz etiketleri. Ölçüm harness'ı
 *     etiketleri zaten ölçmüş durumda (DNA/282 §4 «filtre»); ürün de komşunun
 *     etiketini yerel gözlem deposundan alabildiği yerde aynısını yapar
 *     (`artistGenreObservations`, ağ isteği yok).
 *  2. `isim`      — yalnız ad: ürünün komşu için etiket bulamadığı hâl
 *     (`neighbourEvidence` → «okunamadı», kovanın önünde).
 *
 * Önbellek `qa/dna-287/onbellek.json`'a kopyalanır: DNA/282 ölçüm önbelleği
 * salt okunur kalır, bu koşunun yeni kayıtları kendi dizininde birikir.
 * İstekler DNA/282 kapısından geçer: saniyede ≤1, 429'da artan bekleme.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { KOK } from "../dna-282/lib/at.mjs";
import { lbGlobalTop, muzSlug } from "../dna-282/lib/kaynaklar.mjs";
import { ozet, sanatciOlc, uyum } from "../dna-282/lib/olcum-paylas.mjs";
import { onbellek } from "../dna-282/lib/kaynaklar.mjs";

const BU_KOK = path.dirname(fileURLToPath(import.meta.url));
const PROJE = path.resolve(BU_KOK, "../..");

// Önbelleği kendi dizinine al: DNA/282 dosyası bu koşuda yazılmaz.
const kopya = path.join(BU_KOK, "onbellek.json");
if (!fs.existsSync(kopya))
  fs.copyFileSync(path.join(KOK, "onbellek.json"), kopya);
onbellek.dosya = kopya;
onbellek.harita = JSON.parse(fs.readFileSync(kopya, "utf8"));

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
const komsular = JSON.parse(
  fs.readFileSync(path.join(KOK, "komsular.json"), "utf8"),
);
const tabanH = new Map(taban.satirlar.map((row) => [row.no, row]));
const komsuH = new Map(komsular.satirlar.map((row) => [row.no, row]));
const globalTop = await lbGlobalTop();
const LIMIT = Number(process.env.LIMIT ?? 0) || secim.seeds.length;
const GECIS = process.env.GECIS === "isim" ? "isim" : "etiketli";

/** Komşular: ad + (etiketli geçişte) kendi MusicBrainz etiketleri. */
function komsuListesi(no) {
  const rows = komsuH.get(no)?.komsular?.temsilciler ?? [];
  return rows.slice(0, 10).flatMap((row) => {
    const name = String(row?.ad ?? "").trim();
    if (!name) return [];
    if (GECIS === "isim") return [name];
    const genres = Array.isArray(row.mbTags) ? row.mbTags : undefined;
    return [genres?.length ? { name, genres } : name];
  });
}

const satirlar = [];
for (const seed of secim.seeds.slice(0, LIMIT)) {
  urun.resetGenreInfoStateForTests();
  const info = await urun.fetchGenreInfo(seed.kova, "en", {
    fetcher,
    seedGenres: seed.turler ?? [],
    seedArtist: seed.sanatci,
    seedNeighbours: komsuListesi(seed.no),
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
    komsuSayisi: komsuListesi(seed.no).length,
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
      genericOran: Number(
        ((o.genericOran ?? 0) - (t.taban.genericOran ?? 0)).toFixed(3),
      ),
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
  komsuKullananSeed: satirlar.filter((r) => r.yeni.kaynak === "neighbours").length,
  kovaKullananSeed: satirlar.filter((r) => r.yeni.kaynak === "bucket").length,
};

/** KABUL satırları — tutmayan satır `false` olarak, gerekçesiyle yazılır. */
const grup = grupla((r) => r.grup);
const kabul = {
  uyumEnAz090: {
    hedef: 0.9,
    olculen: toplam.yeniUyum,
    gecti: (toplam.yeniUyum ?? 0) >= 0.9,
  },
  downtempoGenericEksi10: {
    taban: grup.downtempo?.tabanGenericOran,
    hedef: Number(((grup.downtempo?.tabanGenericOran ?? 0) - 0.1).toFixed(3)),
    olculen: grup.downtempo?.yeniGenericOran,
    gecti:
      (grup.downtempo?.yeniGenericOran ?? 1) <=
      (grup.downtempo?.tabanGenericOran ?? 0) - 0.1 + 1e-9,
  },
  jazzHopGenericEksi10: {
    taban: grup["jazz-hop"]?.tabanGenericOran,
    hedef: Number(((grup["jazz-hop"]?.tabanGenericOran ?? 0) - 0.1).toFixed(3)),
    olculen: grup["jazz-hop"]?.yeniGenericOran,
    gecti:
      (grup["jazz-hop"]?.yeniGenericOran ?? 1) <=
      (grup["jazz-hop"]?.tabanGenericOran ?? 0) - 0.1 + 1e-9,
  },
  hipHopEnCok284: {
    ikiYuzSeksenDort: 0.7,
    olculen: grup["hip-hop"]?.yeniGenericOran,
    gecti: (grup["hip-hop"]?.yeniGenericOran ?? 1) <= 0.7 + 1e-9,
  },
  nuDiscoEnCokTaban: {
    taban: grup["nu-disco"]?.tabanGenericOran,
    olculen: grup["nu-disco"]?.yeniGenericOran,
    gecti:
      (grup["nu-disco"]?.yeniGenericOran ?? 1) <=
      (grup["nu-disco"]?.tabanGenericOran ?? 0) + 1e-9,
  },
  indieEnCokTaban: {
    taban: grup.indie?.tabanGenericOran,
    olculen: grup.indie?.yeniGenericOran,
    gecti:
      (grup.indie?.yeniGenericOran ?? 1) <= (grup.indie?.tabanGenericOran ?? 0) + 1e-9,
  },
};

fs.writeFileSync(
  path.join(BU_KOK, `olcum-${GECIS}.json`),
  `${JSON.stringify(
    {
      olcum: `2.87 ürün kodu (seed + komşu havuzu) — 30 seed — geçiş: ${GECIS}`,
      tarih: new Date().toISOString(),
      gecis: GECIS,
      yontem:
        "src/sources/genre-info.ts esbuild ile paketlenip doğrudan çağrıldı; generic/uyum tanımı qa/dna-282/lib/olcum-paylas.mjs ile aynı",
      genericTanimi:
        "Deezer nb_fan >= 500000 VEYA ListenBrainz site-geneli all-time ilk 1000",
      komşuGecisi:
        GECIS === "etiketli"
          ? "komşu adı + kendi MusicBrainz etiketleri (DNA/282 §4 «filtre»); ürün de yerel gözlem deposundan aynı etiketleri geçebilir"
          : "yalnız komşu adı — ürünün etiketsiz hâli (neighbourEvidence → «okunamadı»)",
      kabul,
      toplam,
      grupBazinda: grup,
      kovaBazinda: grupla((r) => r.kova),
      satirlar,
    },
    null,
    1,
  )}\n`,
);

console.log("\nTOPLAM:", JSON.stringify(toplam));
console.log("\nKABUL:", JSON.stringify(kabul, null, 1));
console.log("\nGRUP:", JSON.stringify(grup, null, 1));
