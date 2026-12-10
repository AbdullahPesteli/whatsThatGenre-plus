/**
 * TABAN ölçümü — «bizim bugünkü kodumuz ne veriyor?»
 *
 * Ürünün TÜR sütunu temsilcileri src/sources/genre-info.ts içinde iki yerden gelir:
 *   1. lucasoe.github.io/spicetify-genres aynası (Musicalyst/EveryNoise) `topArtists`
 *   2. ayna sayfası yoksa MusicBrainz `artist?query=tag:"<tür>"` sonucu
 * Bu betik o iki dalı birebir aynı slug üretimiyle (`normalizeGenreName`) çağırır ve
 * dönen 10 temsilciyi ölçer. Kod değiştirmez; ürün dosyalarına dokunmaz.
 *
 * GENERIC TANIMI (yöntem — RAPOR'da aynen yazılı):
 *   generic(sanatçı) := Deezer nb_fan ≥ 500.000  VEYA  ListenBrainz site-geneli
 *   all-time ilk 1000 sanatçı listesinde.
 *   Eşik kalibrasyonu: Jack'in canlı ekranındaki 5 generic temsilcinin 5/5'i bu eşiğin
 *   üstünde (Drake 24,2M / Kanye 4,6M / Kendrick 6,2M / Tyler 1,4M / Metro 0,77M),
 *   akraba öneriler eşiğin altında (Nujabes 0,11M / Uyama Hiroto 0,006M / Madvillain 0,06M).
 *   Spotify `popularity ≥80` başsız ortamda ÖLÇÜLEMEDİ (token yok; canlı istemci GraphQL'i
 *   gerekiyor) — bu yüzden Deezer fan + LB top-1000 vekil olarak kullanıldı.
 */
import fs from "node:fs";
import path from "node:path";
import { KOK, json, yazJson } from "./lib/at.mjs";
import {
  deezerArtist,
  deezerRelated,
  lbGlobalTop,
  norm,
} from "./lib/kaynaklar.mjs";
import { ESIK_FAN, ozet, sanatciOlc, tabanTemsilciler, uyum } from "./lib/olcum-paylas.mjs";

const secim = JSON.parse(fs.readFileSync(path.join(KOK, "secim.json"), "utf8"));

const globalTop = await lbGlobalTop();
const LIMIT = Number(process.env.LIMIT ?? 0) || secim.seeds.length;

const satirlar = [];
for (const s of secim.seeds.slice(0, LIMIT)) {
  const temel = await tabanTemsilciler(s.kova, s.kovaSlug);
  const temsilciler = [];
  for (const ad of temel.adlar) temsilciler.push(await sanatciOlc(ad, globalTop));

  // Ölçülebilen komşu kanalları: Deezer related (bugünkü `related · Deezer` kaynağı)
  const dzSeed = await deezerArtist(s.sanatci);
  const dzRelated = dzSeed ? await deezerRelated(dzSeed.id) : null;

  const satir = {
    no: s.no,
    key: s.key,
    sanatci: s.sanatci,
    grup: s.grup,
    kova: s.kova,
    turler: s.turler,
    taban: {
      kaynak: temel.kaynak,
      slug: temel.slug,
      ...ozet(temsilciler),
      genericTemsilciler: temsilciler.filter((t) => t.generic).map((t) => `${t.ad} (${t.fan})`),
      temsilciler,
      uyum: uyum(s.turler, temsilciler),
    },
    komsular: {
      "related · Deezer": dzRelated ? dzRelated.length : "ölçülmedi",
      "related · Spotify": "ölçülmedi",
      "fine/broad · Spotify+MB": "ölçülmedi",
      "album · MusicBrainz": "ölçülmedi (bu koşuda ayrı ölçülmedi)",
    },
    reasonDagilim: {
      not: "related · Deezer dışındaki nedenler canlı Spotify GraphQL istiyor (token yok) — ölçülmedi",
      "related · Deezer": dzRelated ? dzRelated.length : "ölçülmedi",
    },
  };
  satirlar.push(satir);
  const t = satir.taban;
  console.log(
    `${String(s.no).padStart(2)} [${s.kova}] ${s.sanatci}: ${t.kaynak} n=${t.komşuSayisi} generic=${t.genericOran} uyum=${t.uyum.sanatciUyumu} jaccard=${t.uyum.jaccard} :: ${temel.adlar.slice(0, 4).join(", ")}`,
  );
}

/** Toplulaştırma — grup ve kova bazında ağırlıklı generic oranı. */
function topla(anahtar) {
  const gruplar = {};
  for (const r of satirlar) {
    const k = anahtar(r);
    (gruplar[k] ??= []).push(r);
  }
  const cikti = {};
  for (const [k, rs] of Object.entries(gruplar)) {
    const olculen = rs.filter((r) => r.taban.genericOran !== null);
    const genel = olculen.reduce((a, r) => a + r.taban.genericOran, 0) / (olculen.length || 1);
    const uy = rs.filter((r) => r.taban.uyum.sanatciUyumu !== null);
    cikti[k] = {
      seed: rs.length,
      ortalamaGenericOran: Number(genel.toFixed(3)),
      ortalamaSanatciUyumu: uy.length
        ? Number((uy.reduce((a, r) => a + r.taban.uyum.sanatciUyumu, 0) / uy.length).toFixed(3))
        : null,
    };
  }
  return cikti;
}

const toplam = satirlar.filter((r) => r.taban.genericOran !== null);
const genelOran = toplam.reduce((a, r) => a + r.taban.genericOran, 0) / (toplam.length || 1);
const uyumlu = satirlar.filter((r) => r.taban.uyum.sanatciUyumu !== null);

yazJson("olcum.json", {
  olcum: "taban (bugünkü kod yolu)",
  tarih: new Date().toISOString(),
  genericTanimi: {
    kural: `Deezer nb_fan ≥ ${ESIK_FAN} VEYA ListenBrainz site-geneli all-time ilk 1000`,
    spotifyPopularity: "ölçülmedi — başsız ortamda token yok",
  },
  seedSayi: satirlar.length,
  toplam: {
    ortalamaGenericOran: Number(genelOran.toFixed(3)),
    ortalamaSanatciUyumu: uyumlu.length
      ? Number((uyumlu.reduce((a, r) => a + r.taban.uyum.sanatciUyumu, 0) / uyumlu.length).toFixed(3))
      : null,
  },
  kovaBazinda: topla((r) => r.kova),
  grupBazinda: topla((r) => r.grup),
  satirlar,
});

console.log(`\nTOPLAM taban generic oranı: ${(genelOran * 100).toFixed(1)}%`);
