/**
 * 2.87.0 — TASARIM SİMÜLASYONU (ağ isteği YOK).
 *
 * Amaç: TÜR sütununun aday havuzuna komşular (Deezer related) girince hangi
 * paylaşım kuralı KABUL sayılarını tutuyor — ürünü değiştirmeden önce ölçmek.
 *
 * Girdiler yalnız gerçek, önceden ölçülmüş yanıtlardan gelir:
 *   - ayna sayfaları: qa/dna-282/onbellek.json `muz:<slug>`
 *   - Deezer fan / MusicBrainz etiket: aynı önbelleğin `dz:` / `mb:` kayıtları
 *   - komşular: qa/dna-282/komsular.json (30 seed, gerçek Deezer related)
 *   - 2.84 taban: qa/dna-284/olcum.json
 * Önbellekte olmayan sanatçı «okunamadı» sayılır ve rapor edilir (uydurma yok).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BURASI = path.dirname(fileURLToPath(import.meta.url));
const QA = path.resolve(BURASI, "..");
const oku = (p) => JSON.parse(fs.readFileSync(path.join(QA, p), "utf8"));
const onbellek = oku("dna-282/onbellek.json");
const secim = oku("dna-282/secim.json");
const komsular = oku("dna-282/komsular.json");
const taban284 = oku("dna-284/olcum.json");

const norm = (s) =>
  String(s ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const genreKey = (s) =>
  String(s ?? "").trim().normalize("NFKC").toLowerCase().replace(/[-\s]+/g, " ");

const muz = (slug) => onbellek[`muz:${slug}`] ?? undefined;
const dz = (name) => onbellek[`dz:${norm(name)}`];
const mb = (name) => onbellek[`mb:${norm(name)}`];

const EMSIYE = new Set([
  "pop", "dance", "rock", "electronic", "electronica", "hip hop", "rap",
  "r b soul", "r b", "alternative", "jazz", "classical", "folk", "world",
  "country", "blues", "latin", "metal", "soundtrack", "music",
  "house", "techno", "disco", "punk", "soul",
]);
const broadSuffix = /(?:^| )(?:pop|rock)$/;

function fineGenres(bucket, turler, limit = 2) {
  const seen = new Set([bucket, ...bucket.split(/[,\/&]/)].map(genreKey));
  const out = [];
  for (const raw of turler) {
    const key = genreKey(raw);
    if (!key || seen.has(key)) continue;
    if (EMSIYE.has(norm(raw)) || broadSuffix.test(key)) continue;
    seen.add(key);
    out.push(raw);
    if (out.length >= limit) break;
  }
  return out;
}

const mirrorAliases = new Map([
  ["house music", "house"],
  ["r&b", "rb"],
  ["deep house", "deep-house"],
]);
function slugsFor(name) {
  const fold = (v) =>
    v.trim().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const out = [];
  for (const part of [name, ...name.split(/[,\/]/)]) {
    const base = fold(part);
    if (!base) continue;
    const alias = mirrorAliases.get(base);
    if (alias) {
      out.push(alias);
      continue;
    }
    const dashed = base.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    out.push(dashed, dashed.replace(/-/g, ""));
  }
  return [...new Set(out)].filter(Boolean);
}

/** Ürünün `mirrorFinePages` + `representativeArtists` eşdeğeri (ağsız). */
function finePages(query, turler, bucketArtists, bucketRelated) {
  const bucketKeys = new Set(bucketArtists.map((n) => norm(n)));
  const relatedKeys = [...bucketRelated, query, ...query.split(/[,\/&]/)]
    .map(genreKey)
    .filter(Boolean);
  const inside = (hay, needle) => ` ${hay} `.includes(` ${needle} `);
  const pages = [];
  let reads = 0;
  for (const [at, name] of fineGenres(query, turler).entries()) {
    for (const slug of slugsFor(name)) {
      if (reads >= 2) break;
      reads++;
      const page = muz(slug);
      if (page === undefined) continue; // önbellekte yok: bu simülasyonda okunamadı
      if (page === null) continue;
      const relatives = (page.relatedGenres ?? []).map(genreKey).filter(Boolean);
      const fit = relatives.filter((rel) =>
        relatedKeys.some((key) => inside(rel, key)),
      ).length;
      const artists = page.topArtists.slice(0, 10);
      if (artists.length && fit)
        pages.push({
          name,
          slug,
          artists,
          fit,
          at,
          score:
            artists.filter((row) => !bucketKeys.has(norm(row))).length /
            artists.length,
        });
      break;
    }
    if (reads >= 2) break;
  }
  return pages.sort((a, b) => b.fit - a.fit || b.score - a.score || a.at - b.at);
}

/**
 * İki ayrı küme — ürün ve ölçüm aynı şeyi sorar:
 *  - kanıt (tag kesişimi): seed'in ŞEMSİYE OLMAYAN türleri (DNA/282 §4 «filtre»);
 *  - uyum (manşet ölçü): seed'in TÜM türleri (`olcum-paylas.mjs` `turSeti`).
 */
function seedTagSet(turler) {
  return new Set(turler.map(norm).filter((t) => t && !EMSIYE.has(t)));
}
function seedUyumSet(turler) {
  return new Set(turler.map(norm).filter(Boolean));
}
function tagOverlap(candidateTags, seedSet) {
  if (!Array.isArray(candidateTags)) return null; // okunamadı
  return candidateTags.some((tag) => seedSet.has(tag));
}

function olc(name) {
  const d = dz(name);
  const m = mb(name);
  const fan = d?.nbFan ?? null;
  return {
    ad: name,
    fan,
    generic: fan === null ? null : fan >= 500_000,
    mbTags: Array.isArray(m?.tags) ? m.tags.map((t) => t.ad) : null,
  };
}

function uyum(seedTurler, rows) {
  const seed = seedUyumSet(seedTurler);
  let uyumlu = 0;
  let olculen = 0;
  for (const r of rows) {
    if (!r.mbTags) continue;
    olculen += 1;
    if (r.mbTags.some((t) => seed.has(t))) uyumlu += 1;
  }
  return olculen ? Number((uyumlu / olculen).toFixed(3)) : null;
}
function ozet(rows) {
  const m = rows.filter((r) => r.generic !== null);
  return m.length
    ? Number((m.filter((r) => r.generic).length / m.length).toFixed(3))
    : null;
}

const komsuH = new Map(komsular.satirlar.map((r) => [r.no, r]));
const tabanH = new Map(taban284.satirlar.map((r) => [r.no, r]));
/** Ürünün genişlik tablosu (`src/data/genre-breadth.json`). */
const genislik = new Map([
  ["downtempo", 0.3],
  ["house", 0.3],
  ["hip-hop", 1.0],
  ["indie-pop", 0.1],
  ["nu-disco", 0.0],
]);

/**
 * Politika: aday havuzu = ince sayfa (cap fineCap) + komşular (cap neighCap,
 * kanıt sırası: etiket kesişimi 0 → okunamadı 1 → kanıtsız 2) + kova (kalan).
 * Kova `esik`in altındaysa merdiven hiç çalışmaz (regresyon yasağı).
 */
function hesapla(seed, {
  fineCap = 5,
  neighCap = 5,
  esik = 0.2,
  komsuHerZaman = false,
  tekrarEsik = null, // verilirse: ince sayfa kovayı tekrarlıyorsa (score < tekrarEsik) paylaşım kuralı değişir
  tekrarFineCap = 0,
  tekrarNeighCap = 10,
} = {}) {
  const bucket = seed.kova;
  const bucketPage = muz(seed.kovaSlug) ?? null;
  const bucketArtists = bucketPage ? bucketPage.topArtists.slice(0, 10) : [];
  const bucketRelated = bucketPage ? bucketPage.relatedGenres ?? [] : [];
  const genis = (genislik.get(seed.kovaSlug) ?? 0) >= esik;
  if (!genis && !komsuHerZaman) {
    return {
      rows: bucketArtists.map((name) => olc(name)),
      kaynak: "bucket",
    };
  }
  const pages = genis
    ? finePages(bucket, seed.turler ?? [], bucketArtists, bucketRelated)
    : [];
  let fCap = fineCap;
  let nCap = neighCap;
  if (tekrarEsik !== null && (!pages.length || pages[0].score < tekrarEsik)) {
    // İnce sayfa yok ya da kovanın kendisini tekrarlıyor: aile komşulardan gelir.
    fCap = tekrarFineCap;
    nCap = tekrarNeighCap;
  }
  const seedSet = seedTagSet(seed.turler ?? []);
  const pool = [];
  const seen = new Set();
  const ekle = (name, evidence) => {
    const key = norm(name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    pool.push({ name, evidence });
  };
  let fineUsed = 0;
  for (const page of pages)
    for (const artist of page.artists) {
      if (fineUsed >= fCap) break;
      const before = pool.length;
      ekle(artist, 0);
      if (pool.length > before) fineUsed++;
    }
  const komsu = komsuH.get(seed.no)?.komsular?.temsilciler ?? [];
  let neighUsed = 0;
  const kanitsiz = [];
  for (const cand of komsu) {
    if (neighUsed >= nCap) break;
    const overlap = tagOverlap(cand.mbTags, seedSet);
    const evidence = overlap === null ? 1 : overlap ? 0 : 2;
    if (evidence === 2) {
      kanitsiz.push(cand.ad);
      continue;
    }
    const before = pool.length;
    ekle(cand.ad, evidence);
    if (pool.length > before) neighUsed++;
  }
  for (const name of bucketArtists) ekle(name, 2);
  for (const name of kanitsiz) ekle(name, 2);
  const sirali = pool
    .map((row, at) => ({ row, at }))
    .sort((a, b) => a.row.evidence - b.row.evidence || a.at - b.at)
    .map(({ row }) => row)
    .slice(0, 10)
    .map((row) => olc(row.name));
  return {
    rows: sirali,
    kaynak: pages.length ? "fine" : "bucket",
    sayfa: pages.slice(0, 2).map((p) => `${p.slug}:score=${p.score.toFixed(2)},fit=${p.fit}`),
  };
}

function rapor(politika, etiket) {
  const satirlar = [];
  for (const seed of secim.seeds) {
    const { rows, kaynak, sayfa } = hesapla(seed, politika);
    const t = tabanH.get(seed.no);
    satirlar.push({
      no: seed.no,
      sanatci: seed.sanatci,
      grup: seed.grup,
      kova: seed.kova,
      kaynak,
      sayfa,
      genericOran: ozet(rows),
      uyum: uyum(seed.turler ?? [], rows),
      tabanGeneric: t.taban.genericOran,
      tabanUyum: t.taban.uyum.sanatciUyumu,
      eksikEtiket: rows.filter((r) => !r.mbTags).map((r) => r.ad),
      eksikFan: rows.filter((r) => r.generic === null).map((r) => r.ad),
      list: rows.map((r) => `${r.ad}${r.generic ? "*" : ""}`),
    });
  }
  const ort = (rows, pick) => {
    const v = rows.map(pick).filter((x) => x !== null && x !== undefined);
    return v.length ? Number((v.reduce((a, b) => a + b, 0) / v.length).toFixed(3)) : null;
  };
  const gruplar = {};
  for (const r of satirlar) (gruplar[r.grup] ??= []).push(r);
  const ozetGrup = {};
  for (const [g, rs] of Object.entries(gruplar))
    ozetGrup[g] = {
      seed: rs.length,
      tabanGeneric: ort(rs, (r) => r.tabanGeneric),
      generic: ort(rs, (r) => r.genericOran),
      tabanUyum: ort(rs, (r) => r.tabanUyum),
      uyum: ort(rs, (r) => r.uyum),
    };
  const toplam = {
    tabanGeneric: ort(satirlar, (r) => r.tabanGeneric),
    generic: ort(satirlar, (r) => r.genericOran),
    tabanUyum: ort(satirlar, (r) => r.tabanUyum),
    uyum: ort(satirlar, (r) => r.uyum),
    eksikEtiket: satirlar.reduce((a, r) => a + r.eksikEtiket.length, 0),
    eksikFan: satirlar.reduce((a, r) => a + r.eksikFan.length, 0),
  };
  return { etiket, politika, toplam, grupBazinda: ozetGrup, satirlar };
}

const politikaListesi = [
  { ad: "taban 0.5 / ince 10 / komşu 0 (2.84)", p: { fineCap: 10, neighCap: 0, esik: 0.5 } },
  { ad: "esik 0.2 / ince 10 / komşu 0", p: { fineCap: 10, neighCap: 0, esik: 0.2 } },
  { ad: "esik 0.2 / ince 5 / komşu 5", p: { fineCap: 5, neighCap: 5, esik: 0.2 } },
  { ad: "esik 0.2 / ince 4 / komşu 6", p: { fineCap: 4, neighCap: 6, esik: 0.2 } },
  { ad: "esik 0.2 / ince 3 / komşu 7", p: { fineCap: 3, neighCap: 7, esik: 0.2 } },
  { ad: "esik 0.2 / ince 0 / komşu 10", p: { fineCap: 0, neighCap: 10, esik: 0.2 } },
  // Komşu her kovada (dar kovada ince sayfa yok): dar kova da aile kazanır.
  { ad: "komşu her zaman / ince 5 / komşu 5", p: { fineCap: 5, neighCap: 5, esik: 0.2, komsuHerZaman: true } },
  { ad: "komşu her zaman / ince 4 / komşu 6", p: { fineCap: 4, neighCap: 6, esik: 0.2, komsuHerZaman: true } },
  { ad: "komşu her zaman / ince 3 / komşu 7", p: { fineCap: 3, neighCap: 7, esik: 0.2, komsuHerZaman: true } },
  { ad: "komşu her zaman / ince 2 / komşu 8", p: { fineCap: 2, neighCap: 8, esik: 0.2, komsuHerZaman: true } },
  { ad: "komşu her zaman / ince 0 / komşu 10", p: { fineCap: 0, neighCap: 10, esik: 0.2, komsuHerZaman: true } },
  // Merdiven her kovada (ör. nu-disco'ya da ince sayfa): uyum tavanı ölçümü.
  { ad: "merdiven her zaman / ince 5 / komşu 5", p: { fineCap: 5, neighCap: 5, esik: 0, komsuHerZaman: true } },
  { ad: "merdiven her zaman / ince 3 / komşu 7", p: { fineCap: 3, neighCap: 7, esik: 0, komsuHerZaman: true } },
  { ad: "merdiven her zaman / ince 0 / komşu 10", p: { fineCap: 0, neighCap: 10, esik: 0, komsuHerZaman: true } },
  // Kova-tekrar kapısı: ince sayfa yoksa ya da kovayı tekrarlıyorsa aile komşulardan gelir.
  { ad: "tekrar kapısı 0.5 / komşu 10", p: { fineCap: 10, neighCap: 0, esik: 0.2, tekrarEsik: 0.5, tekrarFineCap: 0, tekrarNeighCap: 10 } },
  { ad: "tekrar kapısı 0.7 / komşu 10", p: { fineCap: 10, neighCap: 0, esik: 0.2, tekrarEsik: 0.7, tekrarFineCap: 0, tekrarNeighCap: 10 } },
  { ad: "tekrar kapısı 0.7 / komşu 8 + kova 2", p: { fineCap: 10, neighCap: 0, esik: 0.2, tekrarEsik: 0.7, tekrarFineCap: 0, tekrarNeighCap: 8 } },
  { ad: "tekrar kapısı 0.9 / komşu 10", p: { fineCap: 10, neighCap: 0, esik: 0.2, tekrarEsik: 0.9, tekrarFineCap: 0, tekrarNeighCap: 10 } },
];

const cikti = politikaListesi.map(({ ad, p }) => rapor(p, ad));
for (const r of cikti) {
  console.log(`\n=== ${r.etiket} ===`);
  console.log(
    `TOPLAM generic ${r.toplam.tabanGeneric} → ${r.toplam.generic} | uyum ${r.toplam.tabanUyum} → ${r.toplam.uyum} | eksikEtiket ${r.toplam.eksikEtiket} eksikFan ${r.toplam.eksikFan}`,
  );
  for (const [g, s] of Object.entries(r.grupBazinda))
    console.log(
      `  ${g.padEnd(10)} ${s.seed} seed: generic ${s.tabanGeneric} → ${s.generic} | uyum ${s.tabanUyum} → ${s.uyum}`,
    );
}
fs.writeFileSync(
  path.join(BURASI, "sim.json"),
  `${JSON.stringify({ olcum: "tasarım simülasyonu (ağsız, önbellekten)", tarih: new Date().toISOString(), cikti }, null, 1)}\n`,
);
