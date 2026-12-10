/**
 * Taban ve öneri ölçümünün ORTAK parçaları — ağ isteği yapmayan saf fonksiyonlar.
 * (olcum.mjs ile oneri.mjs aynı tanımı kullansın diye ayrıldı; olcum.mjs'i import
 *  etmek onun tüm ölçümünü koştururdu.)
 */
import { json } from "./at.mjs";
import { deezerArtist, mbArtist, muzIlk, norm, normalizeGenreName } from "./kaynaklar.mjs";

/**
 * GENERIC TANIMI (RAPOR'da aynen yazılı yöntem):
 *   generic(sanatçı) := Deezer nb_fan ≥ 500.000 VEYA ListenBrainz site-geneli
 *   all-time ilk 1000 sanatçı listesinde olmak.
 *   Kalibrasyon: Jack'in canlı ekranındaki 5 generic temsilcinin 5/5'i eşiğin üstünde,
 *   akraba komşular (Nujabes 0,11M, Uyama Hiroto 0,006M, Madvillain 0,06M) altında.
 *   Spotify `popularity ≥80` başsızda ÖLÇÜLEMEDİ (token yok) — vekil kullanıldı.
 */
export const ESIK_FAN = 500_000;

export const turSeti = (turler) => new Set((turler ?? []).map(norm).filter(Boolean));

/** Sanatçı kimliği: Deezer fanı + global liste üyeliği + MusicBrainz ince türleri. */
export async function sanatciOlc(ad, globalTop) {
  const dz = await deezerArtist(ad);
  const mb = await mbArtist(ad);
  const fan = dz?.nbFan ?? null;
  return {
    ad,
    deezerId: dz?.id ?? null,
    fan,
    globalTop: globalTop.has(norm(ad)),
    generic: fan === null ? null : fan >= ESIK_FAN || globalTop.has(norm(ad)),
    mbTags: mb?.tags?.map((t) => t.ad) ?? null,
  };
}

/**
 * Tür uyumu. Üç sayı birden verilir çünkü tek başına Jaccard yanıltıcı:
 * 10 sanatçının etiket birleşimi büyük olduğu için Jaccard herkeste küçük çıkar.
 *  - jaccard  : |seed ∩ birleşim| / |seed ∪ birleşim| (istenen ölçü, aynen)
 *  - kapsama  : seed türlerinin ne kadarı önerilerde geçiyor
 *  - sanatciUyumu: önerilen sanatçıların kaçta kaçı seed türlerinden en az birini taşıyor
 */
export function uyum(seedTurler, temsilciler) {
  const seed = turSeti(seedTurler);
  const birlesim = new Set();
  const kapsanan = new Set();
  let uyumlu = 0;
  let olculen = 0;
  for (const t of temsilciler) {
    if (!t.mbTags) continue;
    olculen += 1;
    let ortak = false;
    for (const tag of t.mbTags) {
      birlesim.add(tag);
      if (seed.has(tag)) {
        kapsanan.add(tag);
        ortak = true;
      }
    }
    if (ortak) uyumlu += 1;
  }
  const kesisim = [...seed].filter((g) => kapsanan.has(g)).length;
  const birlesimBoy = new Set([...seed, ...birlesim]).size;
  return {
    jaccard: birlesimBoy ? Number((kesisim / birlesimBoy).toFixed(3)) : null,
    kapsama: seed.size ? Number((kesisim / seed.size).toFixed(3)) : null,
    sanatciUyumu: olculen ? Number((uyumlu / olculen).toFixed(3)) : null,
    ortakTurler: [...kapsanan],
    olculenSanatci: olculen,
  };
}

export function ozet(temsilciler) {
  const olculen = temsilciler.filter((t) => t.generic !== null);
  const genericSayi = olculen.filter((t) => t.generic).length;
  return {
    komşuSayisi: temsilciler.length,
    olculenSayi: olculen.length,
    genericSayi,
    genericOran: olculen.length ? Number((genericSayi / olculen.length).toFixed(3)) : null,
  };
}

/**
 * Kaba kova için BUGÜNKÜ ürünün temsilci listesi:
 * src/sources/genre-info.ts sırası — ayna sayfası varsa topArtists (10),
 * yoksa MusicBrainz `tag:"<slug>"` sanatçıları.
 */
export async function tabanTemsilciler(kova, kovaSlug) {
  const muz = await muzIlk(normalizeGenreName(kova));
  if (muz) {
    return {
      kaynak: "musicalyst/mirror topArtists",
      slug: muz.slug,
      adlar: muz.topArtists.slice(0, 10),
    };
  }
  const mb = await json(
    "musicbrainz",
    `https://musicbrainz.org/ws/2/artist?query=${encodeURIComponent(`tag:"${kovaSlug}"`)}&fmt=json&limit=10`,
  ).catch(() => null);
  const adlar = (mb?.veri?.artists ?? []).map((a) => a.name).slice(0, 10);
  return { kaynak: adlar.length ? "musicbrainz tag (ayna yok)" : "kaynak yok", slug: kovaSlug, adlar };
}
