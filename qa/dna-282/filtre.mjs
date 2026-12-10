/**
 * ÜÇÜNCÜ VARYANT — «kanıt kapılı» seçim (filtre).
 *
 * Yukarıdaki iki varyanta (taban = kova listesi, öneri = komşu+alt tür) ek olarak
 * ölçülen üçüncü kural: adayları popülerliğe göre değil, KANITA göre sırala.
 *
 *   aday havuzu = ince tür temsilcileri + seed komşuları + kova temsilcileri
 *   kanıt       = sanatçının MusicBrainz etiketleri, seed'in şemsiye olmayan
 *                 türlerinden en az biriyle kesişiyor mu?
 *   sıralama    = kanıtlı (0) → etiketi okunamadı (1) → kanıtsız (2); eşitlikte
 *                 ince tür > komşu > kova
 *
 * Yeni istek ATMAZ: aday sanatçıların hepsi önceki üç koşuda zaten ölçüldü
 * (olcum.json / komsular.json / oneri.json), etiketleri ve generic bayrakları hazır.
 */
import fs from "node:fs";
import path from "node:path";
import { KOK, yazJson } from "./lib/at.mjs";
import { norm } from "./lib/kaynaklar.mjs";
import { ozet, uyum } from "./lib/olcum-paylas.mjs";

const ŞEMSİYE = new Set([
  "pop",
  "dance",
  "rock",
  "electronic",
  "electronica",
  "hip hop",
  "rap",
  "r b soul",
  "r b",
  "alternative",
  "jazz",
  "classical",
  "folk",
  "world",
  "country",
  "blues",
  "latin",
  "metal",
  "soundtrack",
  "music",
  "dance pop",
  "synth pop",
  "alt pop",
  "indie pop",
  "indie rock",
  "pop rock",
]);

const oku = (ad) => JSON.parse(fs.readFileSync(path.join(KOK, ad), "utf8"));
const olcum = oku("olcum.json");
const komsular = oku("komsular.json");
const oneri = oku("oneri.json");

const olcumH = new Map(olcum.satirlar.map((r) => [r.no, r]));
const komsuH = new Map(komsular.satirlar.map((r) => [r.no, r]));
const oneriH = new Map(oneri.satirlar.map((r) => [r.no, r]));

const KAYNAK_SIRA = (kaynak) => (kaynak.startsWith("ayna") || kaynak.startsWith("MB tag") ? 0 : kaynak.startsWith("SON ÇARE") ? 2 : 1);

function etiketli(s) {
  return Array.isArray(s?.mbTags) && s.mbTags.length > 0;
}

const satirlar = [];
for (const s of olcum.satirlar) {
  const komsu = komsuH.get(s.no);
  const on = oneriH.get(s.no);
  const seedTur = new Set(
    s.turler.map((t) => norm(t)).filter((t) => !ŞEMSİYE.has(t)),
  );

  const havuz = [];
  const ekle = (t, kaynak) => {
    const anahtar = norm(t.ad);
    if (!anahtar || havuz.some((x) => norm(x.ad) === anahtar)) return;
    const paylasim = Array.isArray(t.mbTags) ? t.mbTags.filter((tag) => seedTur.has(tag)).length : null;
    havuz.push({ ...t, kaynak, paylasim, kanit: paylasim === null ? 1 : paylasim > 0 ? 0 : 2 });
  };
  for (const t of on.oneri.temsilciler) if (KAYNAK_SIRA(t.kaynak) === 0) ekle(t, t.kaynak);
  for (const t of komsu.komsular.temsilciler) ekle(t, "komşu · Deezer");
  for (const t of s.taban.temsilciler) ekle(t, "kova · global");

  const sirali = havuz
    .slice()
    .sort((a, b) => a.kanit - b.kanit || KAYNAK_SIRA(a.kaynak) - KAYNAK_SIRA(b.kaynak))
    .slice(0, 10);

  const o = ozet(sirali);
  const u = uyum(s.turler, sirali);
  const kaynakDagilim = sirali.reduce((a, x) => ((a[x.kaynak] = (a[x.kaynak] ?? 0) + 1), a), {});
  satirlar.push({
    no: s.no,
    sanatci: s.sanatci,
    grup: s.grup,
    kova: s.kova,
    turler: s.turler,
    tabanGenericOran: s.taban.genericOran,
    oneriGenericOran: on.oneri.genericOran,
    filtre: {
      ...o,
      uyum: u,
      kanitliSanatci: sirali.filter((x) => x.kanit === 0).length,
      genericTemsilciler: sirali.filter((x) => x.generic).map((x) => `${x.ad} (${x.fan})`),
      kaynakDagilim,
      list: sirali.map((x) => ({ ad: x.ad, kaynak: x.kaynak, kanit: x.kanit, generic: x.generic, fan: x.fan })),
    },
    delta: {
      tabanaGore: Number(((o.genericOran ?? 0) - (s.taban.genericOran ?? 0)).toFixed(3)),
    },
  });
  console.log(
    `${String(s.no).padStart(2)} [${s.kova}] ${s.sanatci}: taban ${(s.taban.genericOran * 100).toFixed(0)}% → filtre ${((o.genericOran ?? 0) * 100).toFixed(0)}% | kanıtlı ${sirali.filter((x) => x.kanit === 0).length}/10`,
  );
}

const ort = (dizi, sec) => (dizi.length ? Number((dizi.reduce((a, r) => a + sec(r), 0) / dizi.length).toFixed(3)) : null);
function grupTopla(anahtar) {
  const g = {};
  for (const r of satirlar) (g[anahtar(r)] ??= []).push(r);
  const cikti = {};
  for (const [k, rs] of Object.entries(g)) {
    cikti[k] = {
      seed: rs.length,
      tabanGenericOran: ort(rs, (r) => r.tabanGenericOran ?? 0),
      filtreGenericOran: ort(rs, (r) => r.filtre.genericOran ?? 0),
      tabanUyum: ort(rs, (r) => (olcumH.get(r.no).taban.uyum.sanatciUyumu ?? 0)),
      filtreUyum: ort(rs, (r) => r.filtre.uyum.sanatciUyumu ?? 0),
    };
  }
  return cikti;
}

yazJson("filtre.json", {
  olcum: "kanıt kapılı seçim (üçüncü varyant)",
  tarih: new Date().toISOString(),
  kural: "aday havuzu = ince tür + komşu + kova; sıralama = seed ince türüyle etiket kesişimi olan önce",
  toplam: {
    tabanGenericOran: ort(satirlar, (r) => r.tabanGenericOran ?? 0),
    oneriGenericOran: ort(satirlar, (r) => r.oneriGenericOran ?? 0),
    filtreGenericOran: ort(satirlar, (r) => r.filtre.genericOran ?? 0),
    ortalamaKanitliSanatci: ort(satirlar, (r) => r.filtre.kanitliSanatci / 10),
  },
  grupBazinda: grupTopla((r) => r.grup),
  kovaBazinda: grupTopla((r) => r.kova),
  satirlar,
});

console.log("\nTOPLAM filtre generic oranı:", ort(satirlar, (r) => r.filtre.genericOran ?? 0));
console.log(JSON.stringify(grupTopla((r) => r.grup), null, 1));
