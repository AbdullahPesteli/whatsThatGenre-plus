/**
 * 2.96 — hakem 2.95'in altı maddesi, ürün modülleriyle.
 *
 * Taban `d44371c` (2.95), uç bu ağaç. Dosya iki ağaçta da koşar:
 *
 *   node --test src/__tests__/genre-296.test.mjs                 (uç)
 *   WTG_SRC=<d44371c>/src node --test src/__tests__/genre-296.test.mjs   (taban)
 *
 * Maddeler ve tabandaki ölçüm:
 *
 *   #1  musicbrainz.org'a giden TÜM istekler tek istek-başlangıç
 *       sınırlayıcısından geçer (≥1000 ms). Taban: parça merdiveni
 *       (`fetchJson` → budget) ile TÜR sütunu (`queuedJson` → per-host kuyruk)
 *       ayrı sayaçlar, başlangıç farkı 0 ms.
 *   #1b Sınırlayıcı kullanıcıyı yavaşlatmaz: Roosevelt soğuk dolum ≤ 5 s.
 *   #4  2.97.4: güvenli kova hiç oluşmayan açılış negatif kayıt BIRAKMAZ —
 *       2. açılış yine oy ister (2.96/2.97: kayıt yazılır, 2. açılış 0 istek;
 *       Jack'in kapanış kararıyla kayıt kaldırıldı, qa/genre-297/tablo-4.md).
 *   #5  Geçici kayıt dizini sınırlı (200) + süresi dolan okurken silinir
 *       (taban: 230 yazım → 230 anahtar, TTL sonrası anahtar duruyor).
 *   #6  Temsilciler komşudan geldiyse `artistSource:"neighbours"`, ilgili
 *       türler ince sayfadan gelse bile ayrı alan `relatedSource:"fine"`
 *       (taban: Roosevelt'te temsilciler komşu, kaynak «fine»).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.WTG_SRC
  ? path.resolve(process.env.WTG_SRC)
  : path.resolve(here, "../..");

/* --- yalnız host primitifleri -------------------------------------------- */
const FOREIGN = "spicetify:somebody-elses-key";
const memory = new Map([[FOREIGN, "keep-me"]]);
const storage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: (key) => memory.delete(key),
  // `clear()` yok: ürün onu çağırırsa bu test kırmızı olur (hakem #5).
};
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: storage,
});

const loadEntry = async (contents) => {
  const { outputFiles } = await build({
    stdin: { contents, resolveDir: root, loader: "ts" },
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  return import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].text).toString("base64")
  );
};
const api = await loadEntry(
  `export * from "./src/sources/chip-union.ts";
   export {
     fetchFamilyMusicBrainz,
     fetchJson,
     resetLookupState,
   } from "./src/utils.ts";
   export { fetchGenreInfo, queuedJson } from "./src/sources/genre-info.ts";`,
);
const consensus = await loadEntry(
  `export * from "./src/sources/genre-consensus.ts";`,
);

const fixtures = path.resolve(here, "fixtures/consensus");
const fixture = (name) =>
  JSON.parse(fs.readFileSync(path.join(fixtures, `${name}.json`), "utf8"));

const ok = (body) => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => body,
});
const gone = (status = 404) => ({
  ok: false,
  status,
  headers: { get: () => null },
  json: async () => ({}),
});
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const roosevelt = fixture("roosevelt-moving-on");
const AMBIENT = { genres: ["Ambient"], source: "Apple Music", confidence: 0.9 };
const trackOf = (record, overrides = {}) => {
  const deezer = record.deezerTracks?.[0]?.json;
  return {
    title: record.title,
    artist: record.artist,
    album: deezer?.album?.title ?? "",
    durationMs: (deezer?.duration ?? 0) * 1000,
    artistId: "A".repeat(22),
    uri: "spotify:track:" + "B".repeat(22),
    albumUri: "spotify:album:" + "C".repeat(22),
    ...overrides,
  };
};
const armed = () => {
  api.resetLookupState();
  return { storage, now: () => Date.now() };
};

/** Canlı yanıtlar; `delays`/`hang` yalnız kimin ne zaman cevap verdiğini değiştirir. */
function replay(record, { delays = {}, hang = [], calls = [] } = {}) {
  const answered = new Set();
  return async (url, init) => {
    const parsed = new URL(String(url));
    const host = parsed.hostname;
    calls.push({ at: Date.now(), host, path: parsed.pathname });
    if (hang.includes(host))
      return new Promise((_, reject) => {
        init?.signal?.addEventListener?.("abort", () =>
          reject(new Error("aborted")),
        );
      });
    const wait = answered.has(host) ? 0 : (delays[host] ?? 0);
    answered.add(host);
    if (wait) await pause(wait);
    if (host === "itunes.apple.com") return ok(record.itunes.json);
    if (host === "api.deezer.com") {
      if (parsed.pathname === "/search") return ok(record.deezerSearch.json);
      if (parsed.pathname.startsWith("/track/")) {
        const id = Number(parsed.pathname.split("/").pop());
        const row = (record.deezerTracks ?? []).find((t) => t.json?.id === id);
        return row ? ok(row.json) : gone(404);
      }
      if (parsed.pathname.startsWith("/album/")) {
        const id = Number(parsed.pathname.split("/").pop());
        const row = (record.deezerAlbums ?? []).find((a) => a.albumId === id);
        return row ? ok(row.json) : gone(404);
      }
      return gone(404);
    }
    if (host === "musicbrainz.org") {
      if (parsed.pathname === "/ws/2/url") return ok({ relations: [] });
      if (parsed.pathname === "/ws/2/artist")
        return ok(record.mbArtist.search.json);
      if (parsed.pathname.startsWith("/ws/2/artist/"))
        return record.mbArtist.detail
          ? ok(record.mbArtist.detail.json)
          : gone(503);
      if (parsed.pathname === "/ws/2/recording")
        return record.musicbrainz.status === 200
          ? ok(record.musicbrainz.json)
          : gone(record.musicbrainz.status);
      if (parsed.pathname.startsWith("/ws/2/release/"))
        return ok({ genres: [], tags: [] });
      return gone(404);
    }
    return gone(404);
  };
}

/* ------------------------------------------------------------------ */
/* #1 — tek MusicBrainz istek-başlangıç sınırlayıcısı                  */
/* ------------------------------------------------------------------ */

test("#1 üç ayrı giriş noktasından eşzamanlı MB isteği: başlangıçlar ≥1000 ms", async () => {
  memory.clear();
  api.resetLookupState();
  const starts = [];
  const fetch = async (url) => {
    starts.push({ url: String(url), at: Date.now() });
    return ok({ recordings: [], artists: [], relations: [], genres: [] });
  };
  const signal = new AbortController().signal;
  const deps = { fetch, signal, now: () => Date.now() };
  await Promise.all([
    // parça merdiveni (utils.ts `fetchJson`)
    api.fetchJson(
      "https://musicbrainz.org/ws/2/recording?query=ladder&fmt=json",
      deps,
      {},
      "MusicBrainz",
    ),
    // TÜR sütunu (genre-info.ts `queuedJson`)
    api.queuedJson(
      "https://musicbrainz.org/ws/2/artist/00000000-0000-0000-0000-000000000000?inc=genres&fmt=json",
      signal,
      fetch,
    ),
    // kimlik / aile (panel yolu, `fetchFamilyMusicBrainz` → `fetchJson`)
    api.fetchFamilyMusicBrainz(
      "https://musicbrainz.org/ws/2/recording?query=panel&fmt=json",
      deps,
    ),
  ]);
  assert.equal(starts.length, 3, "three MusicBrainz reads really went out");
  const gaps = starts.slice(1).map((row, at) => row.at - starts[at].at);
  // The gate reserves the start, so wall-clock jitter is the only slack. Base
  // `d44371c` measured 0 ms here: the ladder and the column used two counters.
  assert.ok(
    gaps.every((gap) => gap >= 950),
    `MusicBrainz starts must be a second apart, measured ${gaps.join(", ")} ms`,
  );
});

test("#1b sınırlayıcı soğuk dolumu yavaşlatmaz: Roosevelt ilk kare ≤ 5 s", async () => {
  memory.clear();
  const started = Date.now();
  const frames = [];
  await api.consensusLookup(
    trackOf(roosevelt),
    AMBIENT,
    {
      ...armed(),
      fetch: replay(roosevelt, {
        delays: { "api.deezer.com": 1000 },
        hang: ["musicbrainz.org"],
      }),
    },
    { onProvisional: (partial) => frames.push(Date.now() - started) },
  );
  assert.ok(frames.length, "a safe bucket was drawn while MusicBrainz hung");
  assert.ok(
    frames[0] <= 5000,
    `the cold fill must stay under 5 s, measured ${frames[0]} ms`,
  );
});

/* ------------------------------------------------------------------ */
/* #4 — güvenli kova yok: negatif kayıt ARTIK YOK (2.97.4)             */
/* ------------------------------------------------------------------ */

test("#4 boş sonuç hatırlanmaz: 2. açılış yine oy ister (2.97.4)", async () => {
  memory.clear();
  api.resetLookupState();
  let calls = 0;
  /**
   * 2.97.4 — Jack'in kapanış kararı (hakem 2.97.3): «türü bulunamadı» kaydı
   * kaldırıldı. 2.96/2.97 burada 15 dakikalık bir negatif kayıt yazıyordu ve
   * ikinci açılış 0 istekle dönüyordu; kayıt yanlış yazıldığında satır 15 dakika
   * boş kalıyordu (MB 503→404, 404→408). Artık kayıt yok: ikinci açılış yine
   * oylar. Sağlayıcılar GERÇEKTEN cevap veriyor (her istek 404) — «boş sonuç»un
   * en elverişli hâli bile kayıt bırakmaz.
   */
  const silent = async () => {
    calls++;
    return gone(404);
  };
  const deps = { ...armed(), fetch: silent };
  const track = trackOf(roosevelt);
  const first = await api.consensusLookup(track, AMBIENT, deps);
  assert.equal(first, undefined, "a silent wire leaves no decision");
  assert.ok(
    calls >= 3,
    `the cold vote really ran (${calls} requests, iTunes' lone «Ambient» is not a bucket)`,
  );
  const afterFirst = calls;
  assert.deepEqual(
    [...memory.keys()].filter((key) =>
      key.startsWith(`${consensus.CONSENSUS_KEY}:empty:`),
    ),
    [],
    "2.97.4: a silent vote leaves no «produced nothing» record",
  );
  const second = await api.consensusLookup(track, AMBIENT, deps);
  assert.equal(second, undefined);
  assert.ok(
    calls > afterFirst,
    `the second opening must vote again, not answer from a record (measured ${
      calls - afterFirst
    } requests)`,
  );
  // 2.97.4: süresi dolacak bir kayıt yok; 16 dakika sonraki açılış da oylar.
  const beforeLate = calls;
  await api.consensusLookup(track, AMBIENT, {
    ...deps,
    now: () => Date.now() + 16 * 60e3,
  });
  assert.ok(
    calls > beforeLate,
    "an opening 16 minutes later asks the wire again (nothing is remembered)",
  );
});

/* ------------------------------------------------------------------ */
/* #5 — geçici anahtarlar: sınırlı dizin, okurken temizlik             */
/* ------------------------------------------------------------------ */

const provisionalDecision = (name) => ({
  title: name,
  bucket: "electronic",
  support: 1,
  sources: ["MusicBrainz"],
  order: [name],
  minority: [],
  nameProviders: { [name.toLowerCase()]: ["MusicBrainz"] },
  voters: 1,
  settled: false,
});

const consensusKeys = () =>
  [...memory.keys()].filter(
    (key) =>
      key.startsWith(`${consensus.CONSENSUS_KEY}:`) &&
      key !== consensus.PROVISIONAL_INDEX_KEY,
  );

test("#5 230 geçici yazım ≤200 anahtar bırakır ve süresi dolan okurken silinir", () => {
  memory.clear();
  memory.set(FOREIGN, "keep-me");
  const now = 1_000_000;
  for (let index = 0; index < 230; index++)
    consensus.writeProvisionalDecision(
      storage,
      `Artist ${index}`,
      `Track ${index}`,
      provisionalDecision("Electronic"),
      now,
    );
  const keys = consensusKeys();
  // The 230 writes leave a bounded directory: records + the directory itself.
  assert.ok(
    keys.length <= 200,
    `temporary records must stay bounded, found ${keys.length} keys`,
  );
  const directory = JSON.parse(memory.get(consensus.PROVISIONAL_INDEX_KEY));
  assert.equal(
    directory.length,
    keys.length,
    "the directory lists the records",
  );
  assert.equal(memory.get(FOREIGN), "keep-me", "no foreign key is touched");

  // An expired record is deleted by the read that refuses it.
  const key = consensus.consensusStorageKey("Expired", "Song");
  consensus.writeProvisionalDecision(
    storage,
    "Expired",
    "Song",
    provisionalDecision("Electronic"),
    now,
  );
  assert.equal(memory.has(key), true);
  assert.equal(
    consensus.readProvisionalDecision(
      storage,
      "Expired",
      "Song",
      now + consensus.CONSENSUS_PROVISIONAL_TTL_MS + 1,
    ),
    undefined,
    "an expired temporary record is not a decision",
  );
  assert.equal(
    memory.has(key),
    false,
    "the read deletes the record it refuses (hakem #5)",
  );
});

/* ------------------------------------------------------------------ */
/* #6 — tanı alanı: temsilciler komşudan, ilgili türler ince sayfadan  */
/* ------------------------------------------------------------------ */

const ROOSEVELT_NEIGHBOURS = [
  "Miami Horror",
  "Poolside",
  "Satin Jackets",
  "Paco Versailles",
  "The Knocks",
  "Franco Moody",
  "Kraak & Smaak",
  "SG Lewis",
];
const SYNTHPOP = {
  topArtists: [
    "Cocteau Twins",
    "Depeche Mode",
    "Tears For Fears",
    "Blondie",
    "New Order",
    "Duran Duran",
    "Pet Shop Boys",
    "Modern Talking",
    "The Cars",
    "a-ha",
  ],
  related: [
    "new romantic",
    "new wave pop",
    "new wave",
    "sophisti-pop",
    "dance rock",
  ],
};

test("#6 Roosevelt: temsilciler komşudan (artistSource neighbours), ilgili türler ince sayfadan", async () => {
  memory.clear();
  const previous = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const parsed = new URL(String(url));
    if (parsed.hostname !== "lucasoe.github.io") return gone(404);
    const slug = /\/api\/([\w-]+)\.json$/.exec(parsed.pathname)?.[1];
    if (slug !== "synthpop") return gone(404);
    return ok({
      pageProps: {
        genresAdvancedInfo: { description: "Synth-pop is a genre of music." },
        topArtists: SYNTHPOP.topArtists.map((name) => ({ name })),
        relatedGenres: SYNTHPOP.related.map((genre) => ({ genre })),
      },
    });
  };
  try {
    const info = await api.fetchGenreInfo("Electronic", "tr", {
      interactive: true,
      seedGenres: ["Electronic", "synth-pop"],
      seedArtist: roosevelt.artist,
      seedArtistId: "84825fb6-c98c-4b43-a184-c7f70619f355",
      seedNeighbours: ROOSEVELT_NEIGHBOURS,
    });
    const artists = (info.artists ?? []).map((row) => row.name);
    // The representatives are the flyout's neighbours; no synth-pop scene name
    // (Cocteau Twins, Depeche Mode) becomes a representative of this seed.
    assert.deepEqual(
      artists.filter((name) => SYNTHPOP.topArtists.includes(name)),
      [],
      artists.join(", "),
    );
    assert.equal(
      info.artistSource,
      "neighbours",
      "the artists came from the seed's neighbours, so the row says so",
    );
    // ... while the related genres really are the fine page's own.
    assert.deepEqual(
      (info.related ?? [])
        .map((row) => row.name.toLowerCase())
        .filter((name) => SYNTHPOP.related.includes(name))
        .slice(0, 5),
      SYNTHPOP.related,
    );
    assert.equal(
      info.diagnostics?.relatedSource,
      "fine",
      "the related genres keep their own source field (hakem #6)",
    );
  } finally {
    globalThis.fetch = previous;
  }
});
