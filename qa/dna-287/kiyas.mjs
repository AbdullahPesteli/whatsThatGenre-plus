/**
 * 2.87 — iki karşılaştırma (ağ isteği YOK).
 *
 * Manşet ölçü `sanatciUyumu` MusicBrainz etiket adlarını seed türleriyle
 * KARAKTER KARAKTER karşılaştırır (`qa/dna-282/lib/olcum-paylas.mjs`): seed
 * «Nu-Disco» → `norm` → «nu disco», MB etiketi «nu-disco» → eşleşmez. Ürün
 * kendi kanıt kapısında iki tarafı da `genreKey` ile katlıyor (tire/boşluk
 * farkı kimlik değildir), bu yüzden ürünün seçtiği komşular manşet ölçüde
 * «uyumsuz» görünebiliyor.
 *
 * Bu betik aynı satırları iki tanımla da hesaplar — manşet ölçü (literal) ve
 * katlanmış (harf/tire/boşluk farkı eşitlenmiş) — ve 2.84 tabanıyla kıyaslar.
 * Uydurma yok: satır listeleri `qa/dna-284/olcum.json` (taban) ve
 * `qa/dna-287/olcum-*.json` (2.87) dosyalarından okunur.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BURASI = path.dirname(fileURLToPath(import.meta.url));
const oku = (p) => JSON.parse(fs.readFileSync(path.join(BURASI, p), "utf8"));

/** Manşet ölçünün kendi normalizasyonu (dna-282). */
const norm = (s) =>
  String(s ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Ürünün kimlik katlaması: tire, boşluk, noktalama kimlik değildir. */
const fold = (s) =>
  String(s ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function uyum(turler, rows, key) {
  const seed = new Set((turler ?? []).map(key).filter(Boolean));
  let uyumlu = 0;
  let olculen = 0;
  for (const row of rows) {
    if (!Array.isArray(row.mbTags)) continue;
    olculen += 1;
    if (row.mbTags.some((tag) => seed.has(key(tag)))) uyumlu += 1;
  }
  return olculen ? Number((uyumlu / olculen).toFixed(3)) : null;
}

const taban = oku("../dna-284/olcum.json");
const gecisler = {
  etiketli: oku("olcum-etiketli.json"),
  isim: oku("olcum-isim.json"),
};
const tabanH = new Map(taban.satirlar.map((r) => [r.no, r]));

const ort = (values) => {
  const v = values.filter((x) => x !== null && x !== undefined);
  return v.length ? Number((v.reduce((a, b) => a + b, 0) / v.length).toFixed(3)) : null;
};

const cikti = {};
for (const [ad, gecis] of Object.entries(gecisler)) {
  const satirlar = gecis.satirlar.map((r) => {
    const t = tabanH.get(r.no);
    return {
      no: r.no,
      grup: r.grup,
      kaynak: r.yeni.kaynak,
      tabanLiteral: uyum(r.turler, t.yeni.list, norm),
      yeniLiteral: uyum(r.turler, r.yeni.list, norm),
      tabanKatli: uyum(r.turler, t.yeni.list, fold),
      yeniKatli: uyum(r.turler, r.yeni.list, fold),
    };
  });
  const gruplar = {};
  for (const r of satirlar) (gruplar[r.grup] ??= []).push(r);
  const grupBazinda = {};
  for (const [g, rows] of Object.entries(gruplar))
    grupBazinda[g] = {
      seed: rows.length,
      tabanLiteral: ort(rows.map((r) => r.tabanLiteral)),
      yeniLiteral: ort(rows.map((r) => r.yeniLiteral)),
      tabanKatli: ort(rows.map((r) => r.tabanKatli)),
      yeniKatli: ort(rows.map((r) => r.yeniKatli)),
    };
  cikti[ad] = {
    toplam: {
      tabanLiteral: ort(satirlar.map((r) => r.tabanLiteral)),
      yeniLiteral: ort(satirlar.map((r) => r.yeniLiteral)),
      tabanKatli: ort(satirlar.map((r) => r.tabanKatli)),
      yeniKatli: ort(satirlar.map((r) => r.yeniKatli)),
    },
    grupBazinda,
    satirlar,
  };
  console.log(`\n=== ${ad} ===`);
  console.log(JSON.stringify(cikti[ad].toplam));
  for (const [g, s] of Object.entries(grupBazinda))
    console.log(
      `  ${g.padEnd(10)} literal ${s.tabanLiteral} → ${s.yeniLiteral} | katlı ${s.tabanKatli} → ${s.yeniKatli}`,
    );
}

fs.writeFileSync(
  path.join(BURASI, "kiyas.json"),
  `${JSON.stringify({ olcum: "uyum: manşet (literal) vs ürün katlaması", tarih: new Date().toISOString(), cikti }, null, 1)}\n`,
);
