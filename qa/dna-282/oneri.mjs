/**
 * ÖNERİ ölçümü — «temsilcileri seed'in alt türünden ve komşularından seç, global kova
 * temsilcisi yalnız son çare» kuralı gerçek veride ne kazandırıyor?
 *
 * Ürün kodu DEĞİŞMEZ. Bu betik, aynı kaynaklarla (Musicalyst aynası, MusicBrainz,
 * Deezer, ListenBrainz) önerilen seçim kuralını uygular ve taban listesiyle yan yana
 * ölçer. Taban satırları olcum.json'dan okunur (aynı koşuda üretildi).
 *
 * Öneri listesi üç kademe:
 *   1. KOMŞU  : seed sanatçının gerçek komşuları — ListenBrainz ortak-dinleme benzerliği
 *               (ilk 6) + Deezer related (ilk 6, tekrarsız). En güçlü akrabalık sinyali.
 *   2. ALT TÜR: seed'in kova olmayan ince türleri (Future Jazz, Acid Jazz, Jazzy Hip-Hop…)
 *               için ayna sayfası varsa topArtists, yoksa MusicBrainz tag sanatçıları (4).
 *   3. SON ÇARE: global kova temsilcileri — yalnız liste 10'a dolmuyorsa.
 */
import fs from "node:fs";
import path from "node:path";
import { KOK, json, yazJson } from "./lib/at.mjs";
import {
  deezerArtist,
  deezerRelated,
  lbGlobalTop,
  lbSimilar,
  mbArtist,
  muzIlk,
  norm,
  normalizeGenreName,
} from "./lib/kaynaklar.mjs";
import { ESIK_FAN, ozet, sanatciOlc, uyum } from "./lib/olcum-paylas.mjs";

const secim = JSON.parse(fs.readFileSync(path.join(KOK, "secim.json"), "utf8"));
const taban = JSON.parse(fs.readFileSync(path.join(KOK, "olcum.json"), "utf8"));
const tabanHarita = new Map(taban.satirlar.map((r) => [r.no, r]));
const globalTop = await lbGlobalTop();

const KOMŞU_KOTA = 6;
const ALT_TUR_KOTA = 4;
const HEDEF = 10;

/** MusicBrainz tag sanatçıları — aynada sayfası olmayan ince tür için yedek. */
async function mbTagSanatci(tur, limit = 4) {
  const r = await json(
    "musicbrainz",
    `https://musicbrainz.org/ws/2/artist?query=${encodeURIComponent(`tag:"${tur}"`)}&fmt=json&limit=${limit}`,
  ).catch(() => null);
  return (r?.veri?.artists ?? []).slice(0, limit).map((a) => ({ ad: a.name, kaynak: `MB tag · ${tur}` }));
}

/** 1. Kademe — seed sanatçının komşuları. */
export async function komsular(sanatci) {
  const cikti = [];
  const gorulen = new Set([norm(sanatci)]);
  const seed = await deezerArtist(sanatci);
  const seedMb = await mbArtist(sanatci);
  const lb = seedMb?.id ? await lbSimilar(seedMb.id) : null;
  if (lb) {
    for (const x of lb) {
      const k = norm(x.name);
      if (gorulen.has(k) || cikti.length >= KOMŞU_KOTA) continue;
      gorulen.add(k);
      cikti.push({ ad: x.name, kaynak: "ListenBrainz benzer", puan: x.score });
    }
  }
  const dz = seed ? await deezerRelated(seed.id) : null;
  if (dz) {
    for (const x of dz) {
      const k = norm(x.name);
      if (gorulen.has(k) || cikti.length >= KOMŞU_KOTA * 2) continue;
      gorulen.add(k);
      cikti.push({ ad: x.name, kaynak: "Deezer related", puan: null });
    }
  }
  return { liste: cikti, lbVar: Boolean(lb?.length), dzVar: Boolean(dz?.length) };
}

/**
 * 2. Kademe — seed'in ince tür temsilcileri.
 *
 * «Alt tür» gerçekten alt tür olmalı: sağlayıcının şemsiye kovaları (pop, dance, rock,
 * electronic, hip hop, jazz…) ve `-pop`/`-rock` ile biten geniş etiketler (Dance-pop,
 * Synth-pop, Indie Pop, Alternative Rock) alt tür değildir — bunlar zaten kovanın
 * kendisidir. Liste, ürünün kendi şemsiye tanımından (src/sources/family-evidence.ts
 * `umbrellas`) türetildi; ölçüm bunları atlar ve atladığını raporlar.
 */
const ŞEMSİYE = new Set([
  "pop",
  "dance",
  "rock",
  "electronic",
  "electronica",
  "hip hop",
  "rap",
  "r&b/soul",
  "r&b",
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
]);
export function altTurMu(tur) {
  const n = norm(tur);
  if (!n || ŞEMSİYE.has(n)) return false;
  if (/(^| )pop$/.test(n) || /(^| )rock$/.test(n)) return false;
  return true;
}

export async function altTurTemsilcileri(turler, kovaAd) {
  const ince = (turler ?? []).filter((t) => norm(t) !== norm(kovaAd) && altTurMu(t)).slice(0, 2);
  const cikti = [];
  const kullanilan = [];
  for (const tur of ince) {
    if (cikti.length >= ALT_TUR_KOTA) break;
    const muz = await muzIlk(normalizeGenreName(tur));
    kullanilan.push(`${tur}${muz ? ` → ayna:${muz.slug}` : " → MB tag"}`);
    const kaynak = muz ? muz.topArtists.slice(0, 2).map((ad) => ({ ad, kaynak: `ayna · ${muz.slug}` })) : await mbTagSanatci(tur, 2);
    for (const x of kaynak) {
      if (cikti.length >= ALT_TUR_KOTA) break;
      cikti.push(x);
    }
  }
  return { liste: cikti, kullanilan };
}

function tekille(liste, haric = new Set()) {
  const gorulen = new Set();
  const cikti = [];
  for (const x of liste) {
    const k = norm(x.ad);
    if (!k || gorulen.has(k) || haric.has(k)) continue;
    gorulen.add(k);
    cikti.push(x);
  }
  return cikti;
}

const satirlar = [];
for (const s of secim.seeds) {
  const t = tabanHarita.get(s.no);
  const komsu = await komsular(s.sanatci);
  const altTur = await altTurTemsilcileri(s.turler, s.kova);

  const temel = [
    ...komsu.liste.slice(0, KOMŞU_KOTA),
    ...altTur.liste,
  ];
  const secilen = tekille(temel).slice(0, HEDEF);
  const sonCare = [];
  if (secilen.length < HEDEF) {
    for (const ad of t.taban.temsilciler.map((x) => x.ad)) {
      if (secilen.length >= HEDEF) break;
      if (secilen.some((x) => norm(x.ad) === norm(ad))) continue;
      sonCare.push(ad);
      secilen.push({ ad, kaynak: "SON ÇARE · global kova" });
    }
  }

  const temsilciler = [];
  for (const x of secilen) {
    const olcum = await sanatciOlc(x.ad, globalTop);
    temsilciler.push({ ...olcum, kaynak: x.kaynak });
  }

  const o = ozet(temsilciler);
  const u = uyum(s.turler, temsilciler);
  const satir = {
    no: s.no,
    key: s.key,
    sanatci: s.sanatci,
    grup: s.grup,
    kova: s.kova,
    turler: s.turler,
    taban: {
      genericOran: t.taban.genericOran,
      komşuSayisi: t.taban.komşuSayisi,
      uyum: t.taban.uyum,
      genericTemsilciler: t.taban.genericTemsilciler,
    },
    oneri: {
      ...o,
      uyum: u,
      genericTemsilciler: temsilciler.filter((x) => x.generic).map((x) => `${x.ad} (${x.fan})`),
      sonCareSayisi: sonCare.length,
      altTurler: altTur.kullanilan,
      kaynakDagilim: temsilciler.reduce((a, x) => ((a[x.kaynak] = (a[x.kaynak] ?? 0) + 1), a), {}),
      temsilciler,
    },
    komsuKanallari: { listenbrainz: komsu.lbVar, deezer: komsu.dzVar },
    delta: {
      genericOran: Number(((o.genericOran ?? 0) - (t.taban.genericOran ?? 0)).toFixed(3)),
      sanatciUyumu: Number(((u.sanatciUyumu ?? 0) - (t.taban.uyum.sanatciUyumu ?? 0)).toFixed(3)),
    },
  };
  satirlar.push(satir);
  console.log(
    `${String(s.no).padStart(2)} [${s.kova}] ${s.sanatci}: taban ${(t.taban.genericOran * 100).toFixed(0)}% → öneri ${((o.genericOran ?? 0) * 100).toFixed(0)}% | uyum ${t.taban.uyum.sanatciUyumu} → ${u.sanatciUyumu} | son çare ${sonCare.length}`,
  );
}

const gecerli = satirlar.filter((r) => r.oneri.genericOran !== null && r.taban.genericOran !== null);
const ort = (dizi, sec) => (dizi.length ? Number((dizi.reduce((a, r) => a + sec(r), 0) / dizi.length).toFixed(3)) : null);

function grupTopla(anahtar) {
  const g = {};
  for (const r of satirlar) (g[anahtar(r)] ??= []).push(r);
  const cikti = {};
  for (const [k, rs] of Object.entries(g)) {
    cikti[k] = {
      seed: rs.length,
      tabanGenericOran: ort(rs, (r) => r.taban.genericOran ?? 0),
      oneriGenericOran: ort(rs, (r) => r.oneri.genericOran ?? 0),
      tabanUyum: ort(rs, (r) => r.taban.uyum.sanatciUyumu ?? 0),
      oneriUyum: ort(rs, (r) => r.oneri.uyum.sanatciUyumu ?? 0),
    };
  }
  return cikti;
}

const toplamTaban = ort(gecerli, (r) => r.taban.genericOran);
const toplamOneri = ort(gecerli, (r) => r.oneri.genericOran);

yazJson("oneri.json", {
  olcum: "öneri (seed komşuları + ince tür, global kova son çare)",
  tarih: new Date().toISOString(),
  kural: {
    komsuKota: KOMŞU_KOTA,
    altTurKota: ALT_TUR_KOTA,
    hedef: HEDEF,
    sonCare: "yalnız liste 10'a dolmuyorsa global kova temsilcisi",
    genericEsigi: ESIK_FAN,
  },
  seedSayi: satirlar.length,
  toplam: {
    tabanGenericOran: toplamTaban,
    oneriGenericOran: toplamOneri,
    fark: Number(((toplamOneri ?? 0) - (toplamTaban ?? 0)).toFixed(3)),
    sonCareKullananSeed: satirlar.filter((r) => r.oneri.sonCareSayisi > 0).length,
  },
  grupBazinda: grupTopla((r) => r.grup),
  kovaBazinda: grupTopla((r) => r.kova),
  satirlar,
});

console.log(
  `\nTOPLAM: taban ${(toplamTaban * 100).toFixed(1)}% → öneri ${(toplamOneri * 100).toFixed(1)}%`,
);
