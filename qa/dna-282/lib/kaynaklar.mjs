/**
 * Gerçek backend adaptörleri — hepsi anahtarsız/ücretsiz, hepsi bugün canlı denendi.
 * Aday başarısız olursa `null` döner ve çağıran o satırı UNMEASURED diye işaretler.
 */
import { json, Onbellek } from "./at.mjs";

export const onbellek = new Onbellek();

export const norm = (s) =>
  String(s ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Müzikalyst/EveryNoise aynası — ürünümüzün TÜR sütunu temsilcilerinin kaynağı. */
export async function muzSlug(slug) {
  const anahtar = `muz:${slug}`;
  const hazir = onbellek.al(anahtar);
  if (hazir !== undefined) return hazir;
  const r = await json(
    "musicalyst",
    `https://lucasoe.github.io/spicetify-genres/api/${encodeURIComponent(slug)}.json`,
  );
  if (!r.tamam || !r.veri?.pageProps) return onbellek.koy(anahtar, null);
  const p = r.veri.pageProps;
  const deger = {
    slug,
    genreName: p.genreName ?? null,
    topArtists: (p.topArtists ?? []).map((a) => String(a?.name ?? "").trim()).filter(Boolean).slice(0, 12),
    relatedGenres: (p.relatedGenres ?? []).map((g) => String(g?.genre ?? "").trim()).filter(Boolean).slice(0, 12),
  };
  return onbellek.koy(anahtar, deger);
}

/** Deezer: anahtarsız, bugün komşu kaynağımız. nb_fan = generic vekili (yöntem RAPOR). */
export async function deezerArtist(ad) {
  const anahtar = `dz:${norm(ad)}`;
  const hazir = onbellek.al(anahtar);
  if (hazir !== undefined) return hazir;
  let r;
  try {
    r = await json("deezer", `https://api.deezer.com/search/artist?q=${encodeURIComponent(ad)}&limit=1`);
  } catch {
    return null;
  }
  const a = r.veri?.data?.[0];
  return onbellek.koy(
    anahtar,
    a ? { id: a.id, name: a.name, nbFan: Number(a.nb_fan ?? 0) } : null,
  );
}

/** Deezer related — bugün komşu satırlarının kaynağı. */
export async function deezerRelated(id) {
  const anahtar = `dzrel:${id}`;
  const hazir = onbellek.al(anahtar);
  if (hazir !== undefined) return hazir;
  const r = await json("deezer", `https://api.deezer.com/artist/${id}/related?limit=30`);
  const d = (r.veri?.data ?? []).map((a) => ({ id: a.id, name: a.name, nbFan: Number(a.nb_fan ?? 0) }));
  return onbellek.koy(anahtar, d);
}

/** MusicBrainz: tür etiketleri (ince tür kümesi) — CC0, 1 istek/s. */
export async function mbArtist(ad) {
  const anahtar = `mb:${norm(ad)}`;
  const hazir = onbellek.al(anahtar);
  if (hazir !== undefined) return hazir;
  let r;
  try {
    r = await json(
      "musicbrainz",
      `https://musicbrainz.org/ws/2/artist?query=${encodeURIComponent(`artist:"${ad}"`)}&fmt=json&limit=1`,
    );
  } catch {
    // Geçici hata (503 hız sınırı vb.) — önbelleğe YAZMA, bu koşuda etiketsiz say.
    return null;
  }
  const a = r.veri?.artists?.[0];
  if (!a || Number(a.score ?? 0) < 80) return onbellek.koy(anahtar, null);
  const tags = (a.tags ?? [])
    .filter((t) => Number(t.count) > 0)
    .sort((x, y) => y.count - x.count)
    .map((t) => ({ ad: String(t.name).toLowerCase(), sayi: t.count }));
  return onbellek.koy(anahtar, { id: a.id, name: a.name, tags });
}

const LB_ALGO =
  "session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30";

/** ListenBrainz Labs benzer sanatçılar — anahtarsız, oturum-ortak dinleme grafiği. */
export async function lbSimilar(mbid) {
  const anahtar = `lbsim:${mbid}`;
  const hazir = onbellek.al(anahtar);
  if (hazir !== undefined) return hazir;
  const r = await json(
    "listenbrainz",
    `https://labs.api.listenbrainz.org/similar-artists/json?artist_mbids=${mbid}&algorithm=${LB_ALGO}`,
  );
  if (!r.tamam || !Array.isArray(r.veri)) return onbellek.koy(anahtar, null);
  const d = r.veri.map((x) => ({ mbid: x.artist_mbid, name: x.name, score: x.score })).slice(0, 30);
  return onbellek.koy(anahtar, d);
}

/** ListenBrainz site-geneli all-time ilk 1000 sanatçı = «global top liste» kriteri. */
export async function lbGlobalTop() {
  const anahtar = "lbtop1000";
  const hazir = onbellek.al(anahtar);
  if (hazir !== undefined) return new Set(hazir);
  const r = await json(
    "listenbrainz",
    "https://api.listenbrainz.org/1/stats/sitewide/artists?range=all_time&limit=1000",
  );
  const liste = (r.veri?.payload?.artists ?? []).map((a) => norm(a.artist_name));
  onbellek.koy(anahtar, liste);
  return new Set(liste);
}

/** ListenBrainz popülerlik — anahtarsız POST; ikinci generic sinyali. */
export async function lbPopularity(mbids) {
  if (!mbids.length) return {};
  const r = await json("listenbrainz", "https://api.listenbrainz.org/1/popularity/artist", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ artist_mbids: mbids }),
  });
  const cikti = {};
  for (const s of r.veri ?? []) cikti[s.artist_mbid] = s.total_listen_count;
  return cikti;
}

/** Ürünün slug üretimi: src/sources/genre-info.ts normalizeGenreName birebir kopyası. */
const mirrorAliases = new Map([
  ["house music", "house"],
  ["r&b", "rb"],
  ["deep house", "deep-house"],
]);
export function normalizeGenreName(name) {
  const fold = (value) =>
    value
      .trim()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const slugs = [];
  for (const part of [name, ...name.split(/[,\/]/)]) {
    const base = fold(part);
    if (!base) continue;
    const alias = mirrorAliases.get(base);
    if (alias) {
      slugs.push(alias);
      continue;
    }
    const dashed = base.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    slugs.push(dashed, dashed.replace(/-/g, ""));
  }
  return [...new Set(slugs)].filter(Boolean);
}

/** İlk tutan slug'ı aynala sorar — ürünün `alternate` dalının birebir eşdeğeri. */
export async function muzIlk(sluglar) {
  for (const slug of sluglar) {
    const m = await muzSlug(slug);
    if (m && m.topArtists.length) return m;
  }
  return null;
}
