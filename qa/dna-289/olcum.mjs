/**
 * 2.89.0 ÖLÇÜMÜ — ürünün TÜR sütunu, 30 seed, CANLI SEED ŞEKLİ.
 *
 * Kart: «2.89 — sağlayıcı kovaları geniş say, MB yedeğinde derleme sanatçısı
 * yasak» ve Jack'in ek maddesi (ilgili türler gösterilen listenin kendi
 * sayfasından). Ölçüm 2.88'in (`qa/dna-288/olcum.mjs`) aynısıdır — canlı şekil,
 * aynı generic/uyum tanımı — iki ek sütunla:
 *
 *   • `yeni.ilgili`   : satırın gösterdiği ilgili türler (2.89 ek maddesi)
 *   • `yeni.tanilama` : `fetchGenreInfo` teşhisi (broad, fineGenres,
 *                       artistSource, kaynak başına aday havuzu)
 *
 * ve iki yeni kabul satırıyla: hiçbir seed 2.88'den daha generic / daha az
 * uyumlu olamaz (satır satır), ve `fine`/`neighbours` satırlarında ilgili
 * türler kovanın kendi relatedGenres'ından gelmez.
 *
 * Kart: «qa/dna-288/olcum.json — 30 seed, parça sonucu yalnız kova olacak
 * şekilde (canlı şekil) ölçülür».
 *
 * 2.87 ölçümünden tek farkı, ölçülen şeyin kendisi: 2.87 sütuna seed'in ince
 * türlerini (`jazz rap`, `instrumental hip hop`, …) DOĞRUDAN veriyordu. Canlı
 * istemci bunu hiç yapmıyor — Deezer parça sonucu yalnız kovayı veriyor,
 * dolayısıyla 2.87 testleri canlıda var olmayan bir şekli fixture'lıyordu.
 * Burada ürün, canlıdaki gibi çağrılır:
 *
 *   seedGenres = [kova]            (yalnız kova; ince tür YOK)
 *   seedArtist = seed sanatçısı    (canlıda olduğu gibi)
 *   seedArtistId = yok             (başsız ölçümde Spotify kimliği yok; ürün
 *                                   bu durumda tam-ad eşleşmeli kimlik yolunu
 *                                   kullanır — canlıdaki URL-ilişkisi yolunun
 *                                   ölçülebilir karşılığı)
 *
 * İnce türler artık ürünün kendisi tarafından, sanatçı kimliğinden okunur:
 * MusicBrainz sanatçı `genres`+`tags`. Bu yüzden bu koşu MusicBrainz'e de
 * gider (≤1 istek/s, 429/5xx'te geri çekilme) ve yanıtları
 * `qa/dna-288/mb-onbellek.json`'da saklar; ilk koşuda 2.85 ölçümünün kayıtlı
 * yanıtları (`qa/identity-285/mb-onbellek.json`) tohum olarak okunur.
 *
 * Generic/uyum tanımı 2.84/2.87 ile AYNIDIR (`qa/dna-282/lib/olcum-paylas.mjs`):
 * Deezer nb_fan ≥ 500.000 VEYA ListenBrainz site-geneli ilk 1000. Uyum ise
 * seed'in GERÇEK ince türleriyle (`secim.json → turler`) ölçülür: ürüne verilen
 * girdi canlı şekildir, ölçünün kendisi değişmez.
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

// Mirror/Deezer/MB-etiket önbelleği kendi dizinine kopyalanır: DNA/282 dosyası
// bu koşuda yazılmaz (salt-okur ölçüm).
const kopya = path.join(BU_KOK, "onbellek.json");
if (!fs.existsSync(kopya)) fs.copyFileSync(path.join(KOK, "onbellek.json"), kopya);
onbellek.dosya = kopya;
onbellek.harita = JSON.parse(fs.readFileSync(kopya, "utf8"));

/* ------------------------------------------------------------------ */
/* MusicBrainz: kendi kapısı + kendi önbelleği                         */
/* ------------------------------------------------------------------ */

const MB_ONBELLEK = path.join(BU_KOK, "mb-onbellek.json");
const MB_ISTEK_LOG = path.join(BU_KOK, "istekler-mb.jsonl");
const mbCache = fs.existsSync(MB_ONBELLEK)
  ? JSON.parse(fs.readFileSync(MB_ONBELLEK, "utf8"))
  : {};
let mbDirty = false;
const mbKaydet = () => {
  if (!mbDirty) return;
  fs.writeFileSync(MB_ONBELLEK, `${JSON.stringify(mbCache, null, 1)}\n`);
  mbDirty = false;
};

const fold = (value) =>
  String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const mbKey = (url) => {
  const artist = /\/ws\/2\/artist\/([0-9a-f-]{36})\?/.exec(url);
  if (artist) return `artist:${artist[1]}`;
  const query = /\/artist\?query=([^&]+)/.exec(url);
  if (query) {
    const raw = decodeURIComponent(query[1]).replace(/^(?:artist|alias):/, "");
    return `search:${fold(raw.replace(/^"|"$/g, ""))}`;
  }
  return `url:${url}`;
};

// 2.85 koşusunun kayıtlı MusicBrainz yanıtları: ölçüm mümkünse ağa hiç çıkmasın.
const TOHUM = path.join(KOK, "../identity-285/mb-onbellek.json");
if (fs.existsSync(TOHUM)) {
  const seed = JSON.parse(fs.readFileSync(TOHUM, "utf8"));
  for (const [url, payload] of Object.entries(seed)) {
    if (!url.includes("musicbrainz.org")) continue;
    const key = mbKey(url);
    if (mbCache[key]) continue;
    if (/\/artist\/[0-9a-f-]{36}\?/.test(url) && payload?.id) {
      mbCache[key] = payload;
      mbDirty = true;
    } else if (url.includes("/artist?query=") && Array.isArray(payload?.artists)) {
      mbCache[key] = payload;
      mbDirty = true;
    }
  }
  mbKaydet();
}

const ARALIK_MS = 1200;
let sonIstek = 0;
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

/** ≤1 istek/s; 429/5xx'te artan bekleme. Yanıt (ya da null) önbelleğe yazılır. */
async function mbJson(url) {
  const key = mbKey(url);
  if (Object.prototype.hasOwnProperty.call(mbCache, key)) return mbCache[key];
  for (let deneme = 0; deneme < 4; deneme++) {
    const gecen = Date.now() - sonIstek;
    if (gecen < ARALIK_MS) await bekle(ARALIK_MS - gecen);
    sonIstek = Date.now();
    let res;
    try {
      res = await fetch(url, {
        headers: {
          "User-Agent": "wtg-dna-288/1.0 ( kanban olcum, salt-okur )",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(25000),
      });
    } catch (error) {
      fs.appendFileSync(
        MB_ISTEK_LOG,
        `${JSON.stringify({ url, durum: 0, hata: String(error?.message ?? error) })}\n`,
      );
      await bekle(1500 * (deneme + 1));
      continue;
    }
    const metin = await res.text().catch(() => "");
    fs.appendFileSync(
      MB_ISTEK_LOG,
      `${JSON.stringify({ url, durum: res.status, boyut: metin.length })}\n`,
    );
    if (res.status === 429 || res.status >= 500) {
      await bekle(3000 * (deneme + 1));
      continue;
    }
    if (!res.ok) return null;
    try {
      const veri = JSON.parse(metin);
      mbCache[key] = veri;
      mbDirty = true;
      mbKaydet();
      return veri;
    } catch {
      return null;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Ürün                                                                */
/* ------------------------------------------------------------------ */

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
// 2.89 — the evidence module too: `isProviderBucket` says whether a bucket is a
// provider shelf (class words) or a genre page of its own.
const { outputFiles: feFiles } = await build({
  entryPoints: [path.join(PROJE, "src/sources/family-evidence.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const kanit = await import(
  "data:text/javascript;base64," +
    Buffer.from(feFiles[0].text).toString("base64")
);

const bulunamadi = () => ({ ok: false, status: 404, json: async () => ({}) });
const cevap = (data) => ({ ok: true, status: 200, json: async () => data });

/** Ayna: dna-282 önbelleği. MusicBrainz: kendi önbelleği/kapısı. */
async function fetcher(url) {
  if (url.includes("lucasoe.github.io")) {
    const slug = /\/api\/([\w-]+)\.json$/.exec(url)?.[1];
    const page = slug ? await muzSlug(slug) : null;
    if (!page) return bulunamadi();
    return cevap({
      pageProps: {
        genresAdvancedInfo: { description: page.genreName ?? slug },
        topArtists: page.topArtists.map((name) => ({ name })),
        relatedGenres: (page.relatedGenres ?? []).map((genre) => ({ genre })),
      },
    });
  }
  if (url.includes("musicbrainz.org")) {
    const data = await mbJson(url);
    return data ? cevap(data) : bulunamadi();
  }
  return bulunamadi();
}

const secim = JSON.parse(fs.readFileSync(path.join(KOK, "secim.json"), "utf8"));
const taban = JSON.parse(fs.readFileSync(path.join(KOK, "olcum.json"), "utf8"));
const komsular = JSON.parse(
  fs.readFileSync(path.join(KOK, "komsular.json"), "utf8"),
);
const eski287 = JSON.parse(
  fs.readFileSync(path.join(KOK, "../dna-287/olcum.json"), "utf8"),
);
// 2.89 — the row this run must not get worse than: 2.88's own measurement.
const eski288 = JSON.parse(
  fs.readFileSync(path.join(BU_KOK, "../dna-288/olcum.json"), "utf8"),
);
const tabanH = new Map(taban.satirlar.map((row) => [row.no, row]));
const eski287H = new Map(eski287.satirlar.map((row) => [row.no, row]));
const eski288H = new Map(eski288.satirlar.map((row) => [row.no, row]));
const komsuH = new Map(komsular.satirlar.map((row) => [row.no, row]));
const globalTop = await lbGlobalTop();
const LIMIT = Number(process.env.LIMIT ?? 0) || secim.seeds.length;

/**
 * Komşular canlı şeklin parçası: flyout'un Deezer related listesi istemcide
 * hazır durur (2.87). Etiketli geçiş — komşunun kendi MusicBrainz etiketleriyle.
 */
function komsuListesi(no) {
  const rows = komsuH.get(no)?.komsular?.temsilciler ?? [];
  return rows.slice(0, 10).flatMap((row) => {
    const name = String(row?.ad ?? "").trim();
    if (!name) return [];
    const genres = Array.isArray(row.mbTags) ? row.mbTags : undefined;
    return [genres?.length ? { name, genres } : name];
  });
}

const satirlar = [];
for (const seed of secim.seeds.slice(0, LIMIT)) {
  urun.resetGenreInfoStateForTests();
  memory.clear();
  // CANLI ŞEKİL: parça sonucu yalnız kova.
  const seedGenres = [seed.kova];
  const komsular = komsuListesi(seed.no);
  const ince = await urun.artistSeedGenres(
    seed.kova,
    { genres: seedGenres, artist: seed.sanatci },
    undefined,
    (url) => fetcher(url).then((res) => (res.ok ? res.json() : undefined)),
    undefined,
    Date.now(),
    komsular.flatMap((row) => (typeof row === "string" ? [] : (row.genres ?? []))),
  );
  const info = await urun.fetchGenreInfo(seed.kova, "en", {
    fetcher,
    seedGenres,
    seedArtist: seed.sanatci,
    seedNeighbours: komsuListesi(seed.no),
    signal: AbortSignal.timeout(30000),
  });
  const adlar = info.artists.map((artist) => artist.name).slice(0, 10);
  const temsilciler = [];
  for (const ad of adlar) temsilciler.push(await sanatciOlc(ad, globalTop));
  const o = ozet(temsilciler);
  // Ölçü seed'in GERÇEK ince türleriyle: ürüne verilen girdi canlı şekil,
  // ölçünün tanımı 2.84/2.87 ile aynı.
  const u = uyum(seed.turler, temsilciler);
  const t = tabanH.get(seed.no);
  const e = eski287H.get(seed.no);
  const e288 = eski288H.get(seed.no);
  satirlar.push({
    no: seed.no,
    sanatci: seed.sanatci,
    grup: seed.grup,
    kova: seed.kova,
    seedGenres,
    inceTuretiler: ince,
    gercekTurler: seed.turler,
    yeni: {
      kaynak: info.artistSource ?? "yok",
      ...o,
      uyum: u,
      ilgili: info.related.map((entry) => entry.name),
      tanilama: info.diagnostics ?? null,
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
    eski287: e
      ? {
          kaynak: e.yeni.kaynak,
          genericOran: e.yeni.genericOran,
          uyum: e.yeni.uyum,
        }
      : null,
    eski288: e288
      ? {
          kaynak: e288.yeni.kaynak,
          genericOran: e288.yeni.genericOran,
          uyum: e288.yeni.uyum,
          list: (e288.yeni.list ?? []).map((row) => row.ad),
        }
      : null,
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
      `uyum ${t.taban.uyum.sanatciUyumu} → ${u.sanatciUyumu} | ince: ${ince.join(", ") || "—"} :: ${adlar.slice(0, 4).join(", ")}`,
  );
}

const ort = (rows, pick) => {
  const values = rows
    .map(pick)
    .filter((value) => value !== null && value !== undefined);
  return values.length
    ? Number(
        (values.reduce((a, b) => a + b, 0) / values.length).toFixed(3),
      )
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
      eski287GenericOran: ort(rows, (r) => r.eski287?.genericOran),
      yeniGenericOran: ort(rows, (r) => r.yeni.genericOran),
      tabanUyum: ort(rows, (r) => r.taban.uyum.sanatciUyumu),
      eski287Uyum: ort(rows, (r) => r.eski287?.uyum?.sanatciUyumu),
      yeniUyum: ort(rows, (r) => r.yeni.uyum.sanatciUyumu),
      olcumDisi: rows.filter((r) => r.yeni.olculenSayi === 0).map((r) => r.no),
      kovaKalan: rows.filter((r) => r.yeni.kaynak === "bucket").map((r) => r.no),
    };
  return out;
}

const toplam = {
  tabanGenericOran: ort(satirlar, (r) => r.taban.genericOran),
  yeniGenericOran: ort(satirlar, (r) => r.yeni.genericOran),
  tabanUyum: ort(satirlar, (r) => r.taban.uyum.sanatciUyumu),
  yeniUyum: ort(satirlar, (r) => r.yeni.uyum.sanatciUyumu),
  inceTuretenSeed: satirlar.filter((r) => r.inceTuretiler.length > 0).length,
  fineKullananSeed: satirlar.filter((r) => r.yeni.kaynak === "fine").length,
  komsuKullananSeed: satirlar.filter((r) => r.yeni.kaynak === "neighbours").length,
  kovaKullananSeed: satirlar.filter((r) => r.yeni.kaynak === "bucket").length,
};

const eksi10 = (_grup, ad) => {
  const bayat = grup[ad] ?? {};
  return {
    taban: bayat.tabanGenericOran,
    hedef: Number(((bayat.tabanGenericOran ?? 0) - 0.1).toFixed(3)),
    eski287: bayat.eski287GenericOran,
    olculen: bayat.yeniGenericOran,
    gecti:
      (bayat.yeniGenericOran ?? 1) <=
      (bayat.tabanGenericOran ?? 0) - 0.1 + 1e-9,
  };
};

const grup = grupla((r) => r.grup);
/**
 * 2.89 — the line is 2.88 itself, seed by seed: no row may get more generic or
 * less agreed than 2.88 measured. Only the hips that 2.89 touched could move at
 * all (a bucketless provider shelf, the tag route, the row's related genres),
 * and none of the 30 seeds sits on one — so an unchanged run IS the pass.
 */
const kotulesen = satirlar.filter((row) => {
  const old = row.eski288;
  if (!old) return false;
  return (
    (row.yeni.genericOran ?? 0) > (old.genericOran ?? 0) + 1e-9 ||
    (row.yeni.uyum?.sanatciUyumu ?? 0) + 1e-9 < (old.uyum?.sanatciUyumu ?? 0)
  );
});
const ayniListe = satirlar.filter((row) => {
  const old = row.eski288;
  if (!old?.list?.length) return false;
  const now = row.yeni.list.map((entry) => entry.ad);
  return (
    now.length === old.list.length &&
    now.every((name, at) => name === old.list[at])
  );
});
/**
 * The bucket's own relatives are only for a general list (2.89 addendum). The
 * gate is: a row drawn from `fine`/`neighbours` must not show the *bucket
 * page's* relatedGenres — a fine page's own relatives (hardcore hip hop →
 * gangster rap, east coast hip hop…) are exactly what the rule asks for, so the
 * comparison is against the bucket page's list, read from the mirror cache.
 */
const kovaAkrabalari = new Map();
async function kovaAkrabalariOku(kova) {
  if (kovaAkrabalari.has(kova)) return kovaAkrabalari.get(kova);
  let set = new Set();
  // The bucket's own spelling may be the bucket label (hip-hop-rap) while the
  // mirror ships the parts (hip-hop): try each spelling until a page answers.
  for (const slug of urun.normalizeGenreName(kova)) {
    const sayfa = await muzSlug(slug);
    const names = (sayfa?.relatedGenres ?? []).map((name) =>
      String(name).toLowerCase(),
    );
    if (names.length) {
      set = new Set(names);
      break;
    }
  }
  kovaAkrabalari.set(kova, set);
  return set;
}
const kovaAkrabasiSizan = [];
for (const row of satirlar) {
  if (row.yeni.kaynak !== "fine" && row.yeni.kaynak !== "neighbours")
    continue;
  // Only a provider shelf's class-word list is the defect: a bucket that is a
  // genre page of its own (downtempo, house) has the seed's family as its
  // relatives, which 2.87 measured.
  if (!kanit.isProviderBucket(row.kova)) continue;
  const bucketSet = await kovaAkrabalariOku(row.kova);
  const shown = new Set(
    (row.yeni.ilgili ?? []).map((name) => String(name).toLowerCase()),
  );
  if (!bucketSet.size || !shown.size) continue;
  // The bucket's list, and only the bucket's list, is the defect.
  const outside = [...shown].filter((name) => !bucketSet.has(name)).length;
  if (outside === 0)
    kovaAkrabasiSizan.push({
      no: row.no,
      kova: row.kova,
      kaynak: row.yeni.kaynak,
      ilgili: [...shown],
      kovaAkrabalari: [...bucketSet],
    });
}
const kabul = {
  jazzHopGenericEksi10: eksi10(grup, "jazz-hop"),
  downtempoGenericEksi10: eksi10(grup, "downtempo"),
  hipHopEnCok287: {
    eski287: grup["hip-hop"]?.eski287GenericOran,
    olculen: grup["hip-hop"]?.yeniGenericOran,
    gecti:
      (grup["hip-hop"]?.yeniGenericOran ?? 1) <=
      (grup["hip-hop"]?.eski287GenericOran ?? 1) + 1e-9,
  },
  nuDiscoEnCokTaban: {
    taban: grup["nu-disco"]?.tabanGenericOran,
    eski287: grup["nu-disco"]?.eski287GenericOran,
    olculen: grup["nu-disco"]?.yeniGenericOran,
    gecti:
      (grup["nu-disco"]?.yeniGenericOran ?? 1) <=
      (grup["nu-disco"]?.tabanGenericOran ?? 0) + 1e-9,
  },
  indieEnCokTaban: {
    taban: grup.indie?.tabanGenericOran,
    eski287: grup.indie?.eski287GenericOran,
    olculen: grup.indie?.yeniGenericOran,
    gecti:
      (grup.indie?.yeniGenericOran ?? 1) <=
      (grup.indie?.tabanGenericOran ?? 0) + 1e-9,
  },
  // 2.89: seed by seed, never worse than 2.88.
  ikiYuzSeksenSekizdenKotulesen: {
    satirlar: kotulesen.map((row) => row.no),
    gecti: kotulesen.length === 0,
  },
  ikiYuzSeksenSekizleAyni: {
    karsilastirilan: satirlar.filter((row) => row.eski288).length,
    ayni: ayniListe.map((row) => row.no),
    gecti: ayniListe.length === satirlar.filter((row) => row.eski288).length,
  },
  ilgiliTurlerKovadanGelmiyor: {
    sizanSatirlar: kovaAkrabasiSizan,
    gecti: kovaAkrabasiSizan.length === 0,
  },
};

const dosya = path.join(BU_KOK, "olcum.json");
fs.writeFileSync(
  dosya,
  `${JSON.stringify(
    {
      olcum: "2.89 ürün kodu (canlı seed şekli: yalnız kova) — 30 seed",
      tarih: new Date().toISOString(),
      canliSekil: {
        seedGenres: "[kova] — parça sonucu ince tür taşımaz",
        seedArtist: "seed sanatçısı",
        seedArtistId: null,
        inceTuretilerKaynagi:
          "MusicBrainz sanatçı genres+tags (ürün, sanatçı kimliğinden; tam-ad eşleşmesi)",
      },
      yontem:
        "src/sources/genre-info.ts esbuild ile paketlenip canlı şekille çağrıldı; generic/uyum tanımı qa/dna-282/lib/olcum-paylas.mjs ile aynı; satırların 2.88 ölçümüyle (qa/dna-288/olcum.json) karşılaştırıldı",
      yeniOlanlar: [
        "sağlayıcı kovaları geniş sayılır (family-evidence: providerBuckets)",
        "sayfası olmayan kova: satır flyout ailesi + ince sayfa ile kurulur",
        "MB tür-sanatçı yedeği: derleme sahte sanatçısı yasak, kanıtsız satır «genel liste»",
        "ilgili türler gösterilen listenin kendi relatedGenres'ından gelir",
      ],
      genericTanimi:
        "Deezer nb_fan >= 500000 VEYA ListenBrainz site-geneli all-time ilk 1000",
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
console.log("\n->", dosya);
