/**
 * KOMŞU / reason ölçümü — ürünün komşu satırları (family) ile TÜR sütunu aynı
 * generic tanımıyla yan yana.
 *
 * Ürünün komşu (family) satırları src/sources/track-family.ts + family-catalog.ts'te
 * dört nedenden doğar: album · MusicBrainz, label · MusicBrainz, related · Spotify,
 * related · Deezer, fine/broad · Spotify+MB.
 *
 * Başsız ortamda ölçülebilenler:
 *   - related · Deezer  : Deezer /artist/{id}/related (gerçek istek)
 *   - album · MusicBrainz: kayıt → resmî sürüm → sürümdeki diğer kayıtlar (gerçek istek)
 * Spotify GraphQL (related · Spotify, fine, broad) canlı istemci token'ı ister → ölçülmedi.
 */
import fs from "node:fs";
import path from "node:path";
import { KOK, json, yazJson } from "./lib/at.mjs";
import { deezerArtist, deezerRelated, lbGlobalTop, onbellek } from "./lib/kaynaklar.mjs";
import { ozet, sanatciOlc, uyum } from "./lib/olcum-paylas.mjs";

const secim = JSON.parse(fs.readFileSync(path.join(KOK, "secim.json"), "utf8"));
const globalTop = await lbGlobalTop();

/** MusicBrainz: aynı albümdeki diğer kayıtlar = `album` nedeni. */
async function mbAlbum(sanatci, parca) {
  const anahtar = `mbalbum:${sanatci}|${parca}`;
  const hazir = onbellek.al(anahtar);
  if (hazir !== undefined) return hazir;
  const s = await json(
    "musicbrainz",
    `https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(`artist:"${sanatci}" AND recording:"${parca}"`)}&fmt=json&limit=3`,
  ).catch(() => null);
  const kayitlar = s?.veri?.recordings ?? [];
  const kayit = kayitlar.find((r) => r.releases?.length) ?? kayitlar[0];
  const surum = kayit?.releases?.[0];
  if (!surum?.id) return onbellek.koy(anahtar, { satirSayisi: null, neden: "kayıt/sürüm bulunamadı" });
  const rel = await json(
    "musicbrainz",
    `https://musicbrainz.org/ws/2/release/${surum.id}?inc=recordings&fmt=json`,
  ).catch(() => null);
  const toplam = rel?.veri?.media?.reduce((a, m) => a + (m.tracks?.length ?? 0), 0);
  if (typeof toplam !== "number") return onbellek.koy(anahtar, { satirSayisi: null, neden: "sürüm kayıtları okunamadı" });
  return onbellek.koy(anahtar, {
    satirSayisi: Math.max(0, Math.min(toplam - 1, 14)),
    surum: surum.title,
    kayitSayisi: toplam,
  });
}

const satirlar = [];
for (const s of secim.seeds) {
  const dz = await deezerArtist(s.sanatci);
  const rel = dz ? await deezerRelated(dz.id) : null;
  const komsuAdlar = (rel ?? []).slice(0, 10).map((x) => x.name);

  const komsuTemsilciler = [];
  for (const ad of komsuAdlar) komsuTemsilciler.push(await sanatciOlc(ad, globalTop));
  const komsuOzet = ozet(komsuTemsilciler);
  const komsuUyum = uyum(s.turler, komsuTemsilciler);

  const album = await mbAlbum(s.sanatci, s.parca);

  const satir = {
    no: s.no,
    key: s.key,
    sanatci: s.sanatci,
    grup: s.grup,
    kova: s.kova,
    turler: s.turler,
    komsular: {
      deezerRelated: rel ? rel.length : "ölçülmedi",
      deezerRelatedTop10: komsuAdlar,
      temsilciler: komsuTemsilciler,
      genericOran: komsuOzet.genericOran,
      genericSayi: komsuOzet.genericSayi,
      uyum: komsuUyum,
      albumSatir: album.satirSayisi,
      albumSurum: album.surum ?? null,
    },
    reasonDagilim: {
      "album · MusicBrainz": album.satirSayisi,
      "related · Deezer": rel ? rel.length : "ölçülmedi",
      "related · Spotify": "ölçülmedi",
      "label · MusicBrainz": "ölçülmedi",
      "fine · Spotify+MB": "ölçülmedi",
      "broad · Spotify+MB": "ölçülmedi",
      "seed": 1,
    },
  };
  satirlar.push(satir);
  console.log(
    `${String(s.no).padStart(2)} ${s.sanatci}: komşu Deezer=${rel ? rel.length : "-"} generic ${komsuOzet.genericOran} uyum ${komsuUyum.sanatciUyumu} | albüm ${album.satirSayisi} :: ${komsuAdlar.slice(0, 4).join(", ")}`,
  );
}

const olculen = satirlar.filter((r) => r.komsular.genericOran !== null);
const ort = (dizi, sec2) => (dizi.length ? Number((dizi.reduce((a, r) => a + sec2(r), 0) / dizi.length).toFixed(3)) : null);

yazJson("komsular.json", {
  olcum: "komşu (family) kanalı — reason dağılımı ve generic oranı",
  tarih: new Date().toISOString(),
  toplam: {
    ortalamaKomsuGenericOran: ort(olculen, (r) => r.komsular.genericOran),
    ortalamaKomsuUyum: ort(
      olculen.filter((r) => r.komsular.uyum.sanatciUyumu !== null),
      (r) => r.komsular.uyum.sanatciUyumu,
    ),
    ortalamaAlbumSatir: ort(
      satirlar.filter((r) => typeof r.komsular.albumSatir === "number"),
      (r) => r.komsular.albumSatir,
    ),
  },
  satirlar,
});

console.log("\nkomşu kanalı ortalama generic oranı:", ort(olculen, (r) => r.komsular.genericOran));
