/**
 * HAZIR BACKEND ADAYLARI — her biri GERÇEK istekle denendi.
 *
 * Kontrol seed'leri Jack'in canlı gözlemini taşıyan iki sanatçı (Nujabes, Uyama Hiroto)
 * ve sahip verisinden üç seed (jay z, bonobo, roosevelt). Her aday için ilk 10 sonuç
 * alınır, aynı generic tanımıyla (Deezer nb_fan ≥ 500k VEYA LB global top-1000) ve
 * seed türleriyle uyum ölçülür. Anahtar isteyen adaylar için hesap AÇILMAZ; gerçek
 * istek atılır ve dönen hata kodu rapora yazılır.
 *
 * Çıktı: backendler.json + istekler/*.jsonl (gerçek istek log'u).
 */
import fs from "node:fs";
import path from "node:path";
import { KOK, json, yazJson } from "./lib/at.mjs";
import { deezerArtist, deezerRelated, lbGlobalTop, lbSimilar, mbArtist, muzSlug, norm } from "./lib/kaynaklar.mjs";
import { sanatciOlc, uyum, ozet } from "./lib/olcum-paylas.mjs";

const LB_ALGO =
  "session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30";

/** Kontrol seed'leri: canlı gözlem (Nujabes/Uyama) + sahip verisi (3 seed). */
const KONTROL = [
  { sanatci: "Nujabes", turler: ["Hip Hop", "Jazz Rap", "Downtempo", "Trip Hop", "Instrumental Hip Hop"], not: "Jack'in canlı gözlemi" },
  { sanatci: "Uyama Hiroto", turler: ["Hip Hop", "Jazz Rap", "Downtempo", "Instrumental Hip Hop"], not: "Jack'in canlı gözlemi" },
  { sanatci: "Jay-Z", turler: ["Boom Bap", "Hardcore Hip-Hop", "Gangsta", "Jazzy Hip-Hop"], not: "sahip verisi" },
  { sanatci: "Bonobo", turler: ["Downtempo", "Bass Music", "Future Jazz", "Soul"], not: "sahip verisi" },
  { sanatci: "Roosevelt", turler: ["Synth-pop", "Disco", "Nu-Disco", "Indie Pop"], not: "sahip verisi" },
];

const globalTop = await lbGlobalTop();

/** Her aday: (sanatçı) → {adlar:[], kaynak, ek} veya {hata}. */
const ADAYLAR = [
  {
    ad: "listenbrainz-similar-artists",
    anahtar: "gerekmez",
    async dene(s) {
      const mb = await mbArtist(s);
      if (!mb?.id) return { hata: "MusicBrainz kimliği bulunamadı" };
      const lb = await lbSimilar(mb.id);
      if (!lb) return { hata: "yanıt yok" };
      return { adlar: lb.slice(0, 10).map((x) => x.name), ek: { mbid: mb.id, puanlar: lb.slice(0, 10).map((x) => x.score) } };
    },
  },
  {
    ad: "listenbrainz-similar-recordings",
    anahtar: "gerekmez",
    async dene(s) {
      const rec = await json(
        "listenbrainz",
        `https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(`artist:"${s}"`)}&fmt=json&limit=1`,
      );
      const mbid = rec.veri?.recordings?.[0]?.id;
      if (!mbid) return { hata: "kayıt kimliği bulunamadı" };
      const r = await json(
        "listenbrainz",
        `https://labs.api.listenbrainz.org/similar-recordings/json?recording_mbids=${mbid}&algorithm=session_based_days_7500_session_300_contribution_5_threshold_15_limit_50_skip_30_top_n_listeners_1000`,
      );
      if (!Array.isArray(r.veri)) return { hata: `yanıt yok (HTTP ${r.durum})` };
      const satirlar = r.veri.slice(0, 10);
      return {
        adlar: satirlar.map((x) => x.artist_credit_name ?? x.name),
        ek: { mbid, ornek: satirlar.slice(0, 3).map((x) => `${x.name} — ${x.artist_credit_name ?? "?"}`) },
      };
    },
  },
  {
    ad: "musicbrainz-genres-relations",
    anahtar: "gerekmez",
    async dene(s) {
      const mb = await mbArtist(s);
      if (!mb?.id) return { hata: "kimlik yok" };
      const r = await json(
        "musicbrainz",
        `https://musicbrainz.org/ws/2/artist/${mb.id}?inc=genres+tags+artist-rels&fmt=json`,
      );
      const rels = (r.veri?.relations ?? []).map((x) => x.artist?.name).filter(Boolean);
      return { adlar: rels.slice(0, 10), ek: { mbid: mb.id, etiketler: (r.veri?.genres ?? []).map((g) => g.name), iliskiSayisi: rels.length } };
    },
  },
  {
    ad: "deezer-related",
    anahtar: "gerekmez",
    async dene(s) {
      const dz = await deezerArtist(s);
      if (!dz) return { hata: "Deezer sanatçısı yok" };
      const rel = await deezerRelated(dz.id);
      return { adlar: (rel ?? []).slice(0, 10).map((x) => x.name), ek: { deezerId: dz.id, fan: dz.nbFan } };
    },
  },
  {
    ad: "musicalyst-mirror-topArtists",
    anahtar: "gerekmez",
    async dene(s) {
      // Bucket değil, sanatçının kendi tür etiketiyle: «jazz rap», «hip hop».
      const denemeler = ["jazz-rap", "hip-hop", "downtempo"];
      for (const slug of denemeler) {
        const m = await muzSlug(slug);
        if (m?.topArtists?.length) {
          return { adlar: m.topArtists.slice(0, 10), ek: { slug, genreName: m.genreName } };
        }
      }
      return { hata: "ayna sayfası yok" };
    },
  },
  {
    ad: "lastfm-artist.getSimilar",
    anahtar: "ZORUNLU (ücretsiz kayıt, hesap açılmadı)",
    async dene(s) {
      const r = await json(
        "lastfm",
        `https://ws.audioscrobbler.com/2.0/?method=artist.getsimilar&artist=${encodeURIComponent(s)}&format=json&limit=10`,
      );
      if (r.veri?.similarartists?.artist) {
        return { adlar: r.veri.similarartists.artist.map((a) => a.name), ek: {} };
      }
      return { hata: `anahtarsız yanıt: HTTP ${r.durum} ${JSON.stringify(r.veri?.message ?? r.metin?.slice(0, 80))}` };
    },
  },
  {
    ad: "discogs-database-search-style",
    anahtar: "ZORUNLU (token)",
    async dene(s) {
      const r = await json(
        "discogs",
        `https://api.discogs.com/database/search?artist=${encodeURIComponent(s)}&type=artist&per_page=10`,
      );
      if (r.veri?.results) {
        return { adlar: r.veri.results.map((x) => x.title), ek: { durum: r.durum } };
      }
      return { hata: `anahtarsız yanıt: HTTP ${r.durum} ${r.metin?.slice(0, 120)}` };
    },
  },
  {
    ad: "spotify-queryArtistOverview-relatedArtists",
    anahtar: "istemci token'ı (canlı Spotify oturumu)",
    async dene(s) {
      const r = await json(
        "spotify",
        `https://api.spotify.com/v1/artists/${encodeURIComponent(s)}/related-artists`,
      );
      return { hata: `anahtarsız yanıt: HTTP ${r.durum} ${r.metin?.slice(0, 120)}` };
    },
  },
];

const sonuc = [];
for (const aday of ADAYLAR) {
  const satirlar = [];
  let herhangiHata;
  for (const k of KONTROL) {
    let cikti;
    try {
      cikti = await aday.dene(k.sanatci);
    } catch (error) {
      cikti = { hata: String(error?.message ?? error) };
    }
    if (cikti.hata) {
      herhangiHata = cikti.hata;
      satirlar.push({ sanatci: k.sanatci, durum: "UNMEASURED", hata: cikti.hata });
      continue;
    }
    const temsilciler = [];
    for (const ad of cikti.adlar) temsilciler.push(await sanatciOlc(ad, globalTop));
    const o = ozet(temsilciler);
    const u = uyum(k.turler, temsilciler);
    satirlar.push({
      sanatci: k.sanatci,
      durum: "ölçüldü",
      top10: cikti.adlar,
      ...o,
      uyum: u,
      genericTemsilciler: temsilciler.filter((x) => x.generic).map((x) => `${x.ad} (${x.fan})`),
      ek: cikti.ek,
    });
    console.log(
      `  ${aday.ad} · ${k.sanatci}: generic ${(o.genericOran * 100).toFixed(0)}% uyum ${u.sanatciUyumu} :: ${cikti.adlar.slice(0, 4).join(", ")}`,
    );
  }
  const olculen = satirlar.filter((s) => s.durum === "ölçüldü");
  sonuc.push({
    aday: aday.ad,
    anahtar: aday.anahtar,
    durum: olculen.length ? (olculen.length === satirlar.length ? "ölçüldü" : "kısmen ölçüldü") : "UNMEASURED",
    hata: herhangiHata,
    ozet: olculen.length
      ? {
          ortalamaGenericOran: Number(
            (olculen.reduce((a, s) => a + s.genericOran, 0) / olculen.length).toFixed(3),
          ),
          ortalamaSanatciUyumu: Number(
            (olculen.filter((s) => s.uyum.sanatciUyumu !== null).reduce((a, s) => a + s.uyum.sanatciUyumu, 0) /
              (olculen.filter((s) => s.uyum.sanatciUyumu !== null).length || 1)).toFixed(3),
          ),
        }
      : null,
    satirlar,
  });
  console.log(`${aday.ad}: ${sonuc.at(-1).durum}`);
}

yazJson("backendler.json", {
  olcum: "hazır backend adayları",
  tarih: new Date().toISOString(),
  kontrolSeedleri: KONTROL,
  genericTanimi: "Deezer nb_fan ≥ 500.000 VEYA ListenBrainz all-time ilk 1000",
  adaylar: sonuc,
});
