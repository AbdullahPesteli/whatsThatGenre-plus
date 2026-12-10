/**
 * AYNA, KOVA YERİNE İNCE TÜRLE SORULURSA — dar ölçüm.
 *
 * Ürün bugün TÜR sütununda `normalizeGenreName("<kaba kova>")` slug'ını soruyor
 * (Hip-Hop/Rap → `hip-hop`). Bu betik aynı aynayı seed'in MusicBrainz ince
 * etiketlerinden türetilen slug'larla sorar ve ilk tutan sayfanın temsilcilerini
 * aynı generic tanımıyla ölçer. Ek istek maliyeti: sanatçı başına ≤4 ayna isteği.
 */
import { json, yazJson } from "./lib/at.mjs";
import { lbGlobalTop, mbArtist, muzIlk, norm, normalizeGenreName } from "./lib/kaynaklar.mjs";
import { ozet, sanatciOlc, uyum } from "./lib/olcum-paylas.mjs";

const ŞEMSİYE = new Set([
  "pop", "dance", "rock", "electronic", "electronica", "hip hop", "rap", "r b soul", "r b",
  "alternative", "jazz", "classical", "folk", "world", "country", "blues", "latin", "metal",
  "soundtrack", "music", "japan", "united states", "male vocalists", "female vocalists",
]);

const KONTROL = [
  { sanatci: "Nujabes", turler: ["Hip Hop", "Jazz Rap", "Downtempo", "Trip Hop", "Instrumental Hip Hop"] },
  { sanatci: "Uyama Hiroto", turler: ["Hip Hop", "Jazz Rap", "Downtempo", "Instrumental Hip Hop"] },
  { sanatci: "Jay-Z", turler: ["Boom Bap", "Hardcore Hip-Hop", "Gangsta", "Jazzy Hip-Hop"] },
  { sanatci: "Bonobo", turler: ["Downtempo", "Bass Music", "Future Jazz", "Soul"] },
  { sanatci: "Roosevelt", turler: ["Synth-pop", "Disco", "Nu-Disco", "Indie Pop"] },
  { sanatci: "toşca", turler: [] },
];

const globalTop = await lbGlobalTop();
const satirlar = [];
for (const k of KONTROL.slice(0, 5)) {
  const mb = await mbArtist(k.sanatci);
  const ince = (mb?.tags ?? [])
    .map((t) => t.ad)
    .filter((t) => !ŞEMSİYE.has(t) && !/(^| )pop$/.test(t) && !/(^| )rock$/.test(t))
    .slice(0, 4);
  const sayfa = await muzIlk(ince.flatMap((t) => normalizeGenreName(t)));
  if (!sayfa) {
    satirlar.push({ sanatci: k.sanatci, denenenInce: ince, durum: "ayna sayfası yok" });
    console.log(`${k.sanatci}: ince ${JSON.stringify(ince)} → ayna sayfası YOK`);
    continue;
  }
  const temsilciler = [];
  for (const ad of sayfa.topArtists.slice(0, 10)) temsilciler.push(await sanatciOlc(ad, globalTop));
  const o = ozet(temsilciler);
  const u = uyum(k.turler, temsilciler);
  satirlar.push({
    sanatci: k.sanatci,
    denenenInce: ince,
    durum: "ölçüldü",
    slug: sayfa.slug,
    top10: sayfa.topArtists.slice(0, 10),
    ...o,
    uyum: u,
    genericTemsilciler: temsilciler.filter((t) => t.generic).map((t) => `${t.ad} (${t.fan})`),
  });
  console.log(
    `${k.sanatci}: ince ${JSON.stringify(ince)} → ayna:${sayfa.slug} generic ${(o.genericOran * 100).toFixed(0)}% uyum ${u.sanatciUyumu} :: ${sayfa.topArtists.slice(0, 5).join(", ")}`,
  );
}

yazJson("ayna-ince.json", {
  olcum: "ayna ince tür slug'ıyla sorulduğunda",
  tarih: new Date().toISOString(),
  aciklama:
    "Ürün bugün kova slug'ını soruyor (hip-hop). Burada MusicBrainz ince etiketlerinden türetilen slug deneniyor.",
  satirlar,
});
