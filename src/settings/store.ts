/**
 * Settings + manual genre storage. Pure logic (no Spicetify, no React) so it
 * runs under plain node tests. Every reader repairs bad data silently and
 * falls back to defaults; nothing here throws.
 */

export const SETTINGS_KEY = "whatsthatgenre:settings";
const FAMILY_LABEL_KEY = "wtg:family-label";
export const SHELF_STATE_KEY = "wtg:shelf-state";
export const SHELF_PIN_KEY = "wtg:shelf-pin";
/** Preferences under the cache prefix; "clear cache" must not reset them. */
const KEPT_KEYS = [FAMILY_LABEL_KEY, SHELF_STATE_KEY, SHELF_PIN_KEY];
export const MANUAL_KEY = "whatsthatgenre:manual";
/** User-owned data lives here; "clear cache" must never delete it. */
export const USER_DATA_PREFIX = "wtg:user:";
/** Collections share the "wtg:" namespace but are user data, not cache. */
export const COLLECTION_PREFIX = "wtg:collection:";
/** Every prefix that marks a key as user data, never cache. */
export const USER_DATA_PREFIXES = [USER_DATA_PREFIX, COLLECTION_PREFIX];
/** Only keys with these prefixes are touched by "clear cache". */
export const WTG_CACHE_PREFIXES = ["wtg:", "hermesGenre:"];

/**
 * Family (track-neighbour) result cache. The key carries its version, so a
 * verdict written by an older release can never be read by this one: the
 * version is the only way to invalidate a cached "no neighbours" answer whose
 * reason no longer exists.
 */
export const FAMILY_CACHE_PREFIX = "wtg:family";
export const FAMILY_CACHE_VERSION = 3;
/** A real answer is reused for six hours; the only thing stored is a result. */
export const FAMILY_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
/** Empty answers are never stored (see `writeFamilyCache`). */
export function familyCacheKey(trackUri: string, evidenceKey = ""): string {
  return `${FAMILY_CACHE_PREFIX}:v${FAMILY_CACHE_VERSION}:${evidenceKey ? `${evidenceKey}:` : ""}${trackUri}`;
}

/** True when the key belongs to the user, so "clear cache" must leave it alone. */
export function isUserDataKey(key: string): boolean {
  return USER_DATA_PREFIXES.some((p) => key.startsWith(p));
}

export const SOURCE_IDS = ["discogs", "musicbrainz", "itunes"] as const;
export type SourceId = (typeof SOURCE_IDS)[number];
export type Lang = "en" | "tr";
export type LangSetting = "auto" | Lang;

export function trackSourceLabel(source: string, lang: Lang = "tr"): string {
  switch (source) {
    case "Apple Music":
      return "iTunes";
    case "local":
      return lang === "tr" ? "Yerel sözlük" : "Local dictionary";
    case "deezer-album":
      return `${lang === "tr" ? "Albüm" : "Album"} · Deezer`;
    case "deezer-artist":
      return `${lang === "tr" ? "Sanatçı" : "Artist"} · Deezer`;
    case "album":
      return lang === "tr" ? "Albüm" : "Album";
    case "artist":
      return lang === "tr" ? "Sanatçı" : "Artist";
    default:
      return source;
  }
}

export type Settings = {
  v: 1;
  sourceOrder: SourceId[];
  lang: LangSetting;
};

export type KV = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
  key?(index: number): string | null;
  readonly length?: number;
};

export const defaultSettings = (): Settings => ({
  v: 1,
  sourceOrder: [...SOURCE_IDS],
  lang: "auto",
});

const isSourceId = (x: unknown): x is SourceId =>
  typeof x === "string" && (SOURCE_IDS as readonly string[]).includes(x);

/** Strict: must be a permutation of the three sources, else null. */
export function validSourceOrder(x: unknown): SourceId[] | null {
  if (!Array.isArray(x) || x.length !== SOURCE_IDS.length) return null;
  if (!x.every(isSourceId) || new Set(x).size !== SOURCE_IDS.length)
    return null;
  return [...x] as SourceId[];
}

/** Lenient (lookup): keep valid unique ids in order, append the missing ones. */
export function completeSourceOrder(x: unknown): SourceId[] {
  const out: SourceId[] = [];
  if (Array.isArray(x))
    for (const s of x) if (isSourceId(s) && !out.includes(s)) out.push(s);
  for (const s of SOURCE_IDS) if (!out.includes(s)) out.push(s);
  return out;
}

/** Any input -> a valid Settings object. Bad fields fall back individually. */
export function normalizeSettings(raw: unknown): Settings {
  const d = defaultSettings();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return d;
  const r = raw as Record<string, unknown>;
  const order = validSourceOrder(r.sourceOrder);
  const lang =
    r.lang === "auto" || r.lang === "tr" || r.lang === "en" ? r.lang : d.lang;
  return { v: 1, sourceOrder: order ?? d.sourceOrder, lang };
}

export function parseSettings(raw: string | null | undefined): Settings {
  if (!raw) return defaultSettings();
  try {
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return defaultSettings();
  }
}

/** Read settings; if the stored value was damaged, rewrite it repaired. */
export function loadSettings(storage: KV | undefined): Settings {
  if (!storage) return defaultSettings();
  let raw: string | null = null;
  try {
    raw = storage.getItem(SETTINGS_KEY);
  } catch {
    return defaultSettings();
  }
  const s = parseSettings(raw);
  if (raw !== null && raw !== JSON.stringify(s)) saveSettings(storage, s);
  return s;
}

export function saveSettings(storage: KV | undefined, s: Settings): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(normalizeSettings(s)));
    return true;
  } catch {
    return false;
  }
}

export function resetSettings(storage: KV | undefined): Settings {
  const d = defaultSettings();
  saveSettings(storage, d);
  return d;
}

/* ---------------- manual genres ---------------- */

export type ManualMap = Record<string, string>;

export function parseManual(raw: string | null | undefined): ManualMap {
  const out: ManualMap = Object.create(null);
  if (!raw) return out;
  try {
    const p = JSON.parse(raw);
    if (!p || typeof p !== "object" || Array.isArray(p)) return out;
    for (const [k, v] of Object.entries(p))
      if (typeof v === "string" && v.trim() && k) out[k] = v.trim();
  } catch {}
  return out;
}

export function loadManual(storage: KV | undefined): ManualMap {
  if (!storage) return Object.create(null);
  let raw: string | null = null;
  try {
    raw = storage.getItem(MANUAL_KEY);
  } catch {
    return Object.create(null);
  }
  const m = parseManual(raw);
  if (raw !== null && raw !== JSON.stringify(m)) writeManual(storage, m);
  return m;
}

function writeManual(storage: KV, m: ManualMap) {
  try {
    storage.setItem(MANUAL_KEY, JSON.stringify(m));
  } catch {}
}

export function getManualGenre(
  storage: KV | undefined,
  uri: string | undefined,
): string | undefined {
  if (!uri) return undefined;
  return loadManual(storage)[uri];
}

export function setManualGenre(
  storage: KV | undefined,
  uri: string,
  genre: string,
): boolean {
  const g = (genre ?? "").trim();
  if (!storage || !uri || !g) return false;
  const m = loadManual(storage);
  m[uri] = g;
  writeManual(storage, m);
  return true;
}

export function removeManualGenre(
  storage: KV | undefined,
  uri: string,
): boolean {
  if (!storage || !uri) return false;
  const m = loadManual(storage);
  if (!(uri in m)) return false;
  delete m[uri];
  writeManual(storage, m);
  return true;
}

/* ---------------- cache clear ---------------- */

/** Remove only wtg-prefixed cache keys. User data and preferences survive; storage.clear() is never called. */
export function clearWtgCache(storage: KV | undefined): number {
  if (!storage) return 0;
  const doomed: string[] = [];
  try {
    const len = storage.length ?? 0;
    for (let i = 0; i < len; i++) {
      const k = storage.key?.(i);
      if (
        k &&
        !KEPT_KEYS.includes(k) &&
        !isUserDataKey(k) &&
        WTG_CACHE_PREFIXES.some((p) => k.startsWith(p))
      )
        doomed.push(k);
    }
    for (const k of doomed) storage.removeItem?.(k);
  } catch {}
  return doomed.length;
}

/* ---------------- language ---------------- */

export function resolveLang(
  setting: LangSetting,
  spotifyLocale?: string | null,
): Lang {
  if (setting === "tr" || setting === "en") return setting;
  const l = String(spotifyLocale ?? "").toLowerCase();
  return l.startsWith("tr") ? "tr" : "en";
}

/** Spotify UI language, best effort. */
export function spotifyLocale(): string {
  try {
    const S = (globalThis as any).Spicetify;
    const loc = S?.Locale?.getLocale?.();
    if (typeof loc === "string" && loc) return loc;
  } catch {}
  try {
    return (
      (globalThis as any).document?.documentElement?.lang ||
      (globalThis as any).navigator?.language ||
      ""
    );
  } catch {
    return "";
  }
}

export function currentLang(storage: KV | undefined): Lang {
  return resolveLang(loadSettings(storage).lang, spotifyLocale());
}

/* Existing EN strings stay as the source of truth; TR is looked up by EN text. */
const TR: Record<string, string> = {
  "Looking for genre...": "Tür aranıyor...",
  "Genre not found": "Tür bulunamadı",
  "Couldn't reach Discogs/Apple Music - check your connection":
    "Discogs/Apple Music'e ulaşılamadı - bağlantını kontrol et",
  "Updating...": "Güncelleniyor...",
  "You're offline, no saved genre for this track":
    "Çevrimdışısın, bu parça için kayıtlı tür yok",
  "Couldn't get the genre right now": "Tür şu an alınamadı",
  "Update failed": "Güncelleme başarısız",
  "Try again": "Tekrar dene",
  "This genre has no description available": "Bu tür için açıklama bulunamadı",
  "Looking for genre information…": "Tür bilgisi aranıyor…",
  "English source": "İngilizce kaynak",
  Source: "Kaynak",
  "source: {label}": "kaynak: {label}",
  Track: "Parça",
  "Related genres": "İlgili türler",
  "Find artists on Spotify": "Spotify’da sanatçı ara",
  "Open genre playlist": "Tür çalma listesini aç",
  "Top Artists": "Öne çıkan sanatçılar",
  "Could not load artists": "Sanatçılar yüklenemedi",
  "Could not load artist information": "Sanatçı bilgisi yüklenemedi",
  "No artists found for this genre": "Bu türde sanatçı bulunamadı",
  "Retry artist search": "Yeniden dene",
  "Genre’s official playlist": "Türün resmî listesi",
  "Search genre playlists": "Tür listelerini ara",
  "Spotify curator": "Spotify küratörü",
  "Similar artists": "Benzer sanatçılar",
  "Around {track}": "{track} çevresi",
  Artist: "Sanatçı",
  Album: "Albüm",
  "Record label": "Plak şirketi",
  Style: "Stil",
  Broad: "Geniş",
  "Finding track family": "Aile aranıyor",
  "No genre combination for this track": "Bu parça için tür birleşimi yok",
  "Could not find track family": "Parçanın ailesi bulunamadı",
  "This track’s family": "Parçanın ailesi",
  "Artist profile": "Sanatçı profili",
  "Album cover": "Albüm kapağı",
  Neighbours: "Yakın parçalar",
  Nearby: "Yakın parçalar",
  "All genres": "Tüm türler",
  "Artists, tracks and albums close to this track":
    "Bu parçaya yakın sanatçı, parça ve albümler",
  "Could not start playback": "Çalma başlatılamadı",
  "Could not add to queue": "Sıraya eklenemedi",
  "Similar tracks": "Benzer parçalar",
  "Broad genre": "Geniş tür",
  "Fine genre": "Alt tür",
  neighbors: "yakın sonuç",
  "Nearest tracks": "Yakın parçalar",
  "Show more": "Daha fazla göster",
  Neighbors: "Yakın parçalar",
  Genre: "Tür",
  track: "parça",
  tracks: "parça",
  artists: "sanatçı",
  "Top tracks · 30 sec taste": "En iyi parçalar · 30 sn tadım",
  Genres: "Türleri",
  "Observed tracks in memory": "Hafızada gözlenen parça sayısı",
  Close: "Kapat",
  Albums: "Albümler",
  "Start radio": "Radyo başlat",
  "Back to track family": "Parça ailesine dön",
  "Open profile": "Profili aç",
  "monthly listeners": "aylık dinleyici",
  "Top tracks": "En iyi parçalar",
  "{artist} panel": "{artist} paneli",
  "Close artist panel": "Sanatçı panelini kapat",
  "Previous artist": "Önceki sanatçı",
  "Open {artist} panel": "{artist} panelini aç",
  "Play track": "Parçayı çal",
  "Pause track": "Parçayı duraklat",
  "Could not play track": "Parça çalınamadı",
  "+{count} more": "+{count} daha",
  // 2.86: the «+N» chip's aria-label. Turkish does not inflect after a number,
  // so the singular and the plural share one form.
  "{count} hidden genre": "{count} gizli tür",
  "{count} hidden genres": "{count} gizli tür",
  "Show less": "Daha az",
  "Open artist profile": "Sanatçı profilini aç",
  "Loading similar artists…": "Benzer sanatçılar yükleniyor…",
  "No similar artists available": "Benzer sanatçı bulunamadı",
  Radio: "Radyo",
  "Opening artist radio…": "Sanatçı radyosu açılıyor…",
  "Could not open artist radio": "Sanatçı radyosu açılamadı",
  "Community playlists": "Topluluk çalma listeleri",
  "No results for {genre} — {near} playlists":
    "{genre} için sonuç yok — {near} listeleri",
  Explore: "Keşfet",
  "Genre page": "Tür sayfası",
  Wikipedia: "Vikipedi",
  "Search on Spotify": "Spotify’da ara",
  follower: "takipçi",
  followers: "takipçi",
  "Search again": "Tekrar ara",
};

export function familyChipLabel(storage: KV | undefined, lang: Lang): string {
  let label = "Neighbours";
  try {
    switch (storage?.getItem(FAMILY_LABEL_KEY)) {
      case "yakini":
        label = "Nearby";
        break;
      case "tumturler":
        label = "All genres";
        break;
    }
  } catch {} // Storage may be disabled; keep the default label.
  return tr(label, lang);
}

/** Translate a user-visible message (EN in, EN/TR out). */
export function tr(text: string, lang: Lang): string {
  if (lang !== "tr") return text === "neighbors" ? "nearby results" : text;
  if (TR[text]) return TR[text];
  const m = /^Offline - last known genre \((\d+) days? ago\)$/.exec(text);
  if (m) return `Çevrimdışı - bilinen son tür (${m[1]} gün önce)`;
  return text;
}

type PanelKey =
  | "title"
  | "version"
  | "secSource"
  | "descSource"
  | "secLang"
  | "descLang"
  | "secTrack"
  | "descTrack"
  | "langAuto"
  | "save"
  | "noTrack"
  | "refreshNow"
  | "descRefresh"
  | "clearCache"
  | "descClear"
  | "tipRightClick"
  | "confirm"
  | "source_discogs"
  | "source_musicbrainz"
  | "source_itunes"
  | "sourceFirst";

const PANEL: Record<Lang, Record<PanelKey, string>> = {
  en: {
    title: "What's That Genre? Plus",
    version: "Version",
    tipRightClick: "Right-click the genre row to open this panel any time.",
    secSource: "Where to look for the genre?",
    descSource: "If no track matches, try its album and then its artists.",
    secLang: "Language",
    descLang: "Language of this panel and the notes under the genre.",
    secTrack: "This track",
    descTrack:
      "Type your own genre for the song playing now. Leave empty to remove it.",
    langAuto: "Same as Spotify",
    save: "Save",
    noTrack: "No track playing",
    refreshNow: "Refresh",
    descRefresh: "Look up the genre of the current song again.",
    clearCache: "Clear cache",
    descClear: "Forget every genre found so far. Your own genres are kept.",
    confirm: "Click again to confirm",
    source_discogs: "Discogs",
    source_musicbrainz: "MusicBrainz",
    source_itunes: "iTunes",
    sourceFirst: "First source",
  },
  tr: {
    title: "What's That Genre? Plus",
    version: "Sürüm",
    tipRightClick:
      "Tür satırına sağ tıklayarak bu paneli her zaman açabilirsin.",
    secSource: "Türü nereden arasın?",
    descSource: "Parça eşleşmezse önce albümüne, sonra sanatçılarına bakılır.",
    secLang: "Dil",
    descLang: "Bu panelin ve türün altındaki notların dili.",
    secTrack: "Bu parça",
    descTrack: "Çalan şarkı için kendi türünü yaz. Boş bırakırsan silinir.",
    langAuto: "Spotify ile aynı",
    save: "Kaydet",
    noTrack: "Çalan parça yok",
    refreshNow: "Yenile",
    descRefresh: "Çalan şarkının türünü yeniden ara.",
    clearCache: "Önbelleği temizle",
    descClear: "Bulunan tüm türler unutulur. Kendi yazdıkların kalır.",
    confirm: "Onaylamak için tekrar tıkla",
    source_discogs: "Discogs",
    source_musicbrainz: "MusicBrainz",
    source_itunes: "iTunes",
    sourceFirst: "İlk kaynak",
  },
};

export function panelText(lang: Lang, key: PanelKey): string {
  return PANEL[lang][key];
}
export type { PanelKey };
