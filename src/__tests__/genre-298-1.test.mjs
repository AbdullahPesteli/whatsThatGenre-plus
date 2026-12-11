/**
 * 2.98.1 — ÜÇ DÜZELTME, ÜÇ KAPI (hakem 2.97.4+2.98 §B).
 *
 * (g1) KOMŞU İŞARETİ PARÇAYA BAĞLI. `app.tsx:1416` 2.98'de ortak
 *      `neighborDebug().steps` dizisini okuyordu; o dizi her okumanın
 *      adımlarını taşıyor ve her soruda sıfırlanıyor. Eşzamanlı iki parça
 *      (seed rafı + flyout'un «Buradan devam et» uçuşu) birbirinin hatasını
 *      görüyordu: A'nın kesilen adımı B'nin satırını provisional yapıyordu.
 *      Kural: tanı, o okumanın kendi kabında (`stages`) taşınır.
 *
 * (g2) REVİZYON ZARFI. A (2.97.4) ve B (2.98) aynı TR 18 / EN 17'yi
 *      kullanıyordu. Birleşik uç TR 19 / EN 18'dir: A'nın 30 günlük zayıf
 *      kaydı birleşik uçta «taze ve provisional değil» diye TAM kayıt
 *      sayılamaz.
 *
 * (g3) KESİNTİDE İSTEK SAYISI. 2.98'de her açılış yeniden soruyordu: beş
 *      açılış 32 / 25 istek (hakem). Taze provisional kayıt artık 60 saniyelik
 *      pencerede ağa çıkmaz; pencere geçince TEK açılış yeniden dener ve
 *      sağlıklı sonuç 30 günlük kaydı yazar.
 *
 * Dosya iki ağaçta da koşar (taban KIRMIZI olmalı):
 *
 *   node --test src/__tests__/genre-298-1.test.mjs                     (uç)
 *   WTG_SRC=<5ce52b9>/node --test src/__tests__/genre-298-1.test.mjs   (taban)
 *
 * Taban `5ce52b9`: (g1) KIRMIZI — okuma kendi kabına tek adım yazmaz, tanı
 * yalnız ortak dizide. (g2) KIRMIZI — revizyon 18, A'nın kaydı okunur.
 * (g3) KIRMIZI — beş açılışın dördü de merdiveni yeniden koşar.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.WTG_SRC
  ? path.resolve(process.env.WTG_SRC)
  : path.resolve(here, "../..");

const FOREIGN = "spicetify:somebody-elses-key";
const memory = new Map([[FOREIGN, "keep-me"]]);
const storage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: (key) => memory.delete(key),
  // `clear()` yok: ürün onu çağırırsa bu test kırmızı olur.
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

/**
 * TEK paket: `readTrackFamily` ve `neighborDebug` aynı modül örneğini
 * paylaşmalı, yoksa «ortak dizi» iddiası ölçülemez.
 */
const api = await loadEntry(
  `export { readTrackFamily } from "./src/sources/track-family.ts";
   export { neighborDebug } from "./src/sources/neighbor-debug.ts";
   export { fetchGenreInfo, resetGenreInfoStateForTests } from "./src/sources/genre-info.ts";
   export { resetMbGate } from "./src/sources/mb-gate.ts";
   export { resetLookupState } from "./src/utils.ts";`,
);

/* ------------------------------------------------------------------ */
/* (g1) fixture — aynı anda iki parça: biri kesilir, biri cevaplar      */
/* ------------------------------------------------------------------ */
const BONOBO_ID = "0cmWgDlu9CwTgxPhf403hb";
const seed = (uri) => ({
  track: {
    uri,
    title: "Kong",
    artist: "Bonobo",
    album: "Black Sands",
    durationMs: 300000,
  },
  artist: { spotifyId: BONOBO_ID, name: "Bonobo" },
  artistIds: new Set([BONOBO_ID]),
  albumUri: "spotify:album:black-sands",
});
/** Sağlayıcı asılı kalır: istek gitti, cevap yok — zaman aşımı böyle görünür. */
const hangingRequest = () => new Promise(() => {});
/** Cevap var, ama boş: bu bir CEVAP, kesinti değil (`rows: 0, err` yok). */
const emptyRequest = async () => ({ data: {} });
const noNetwork = {
  fetch: async () => {
    throw new Error("offline fixture");
  },
};
const stagesOf = (steps) => steps.some((step) => Boolean(step.err));

test("(g1) komşu tanısı o parçanın okumasıyla taşınır — başka uçuşun hatası bulaşmaz", async () => {
  // A: kesilen okuma (ağ asılı → bütçe keser). B: cevap veren ama boş okuma.
  const aStages = [];
  const bStages = [];
  const [a, b] = await Promise.allSettled([
    api.readTrackFamily(
      { Request: hangingRequest },
      [],
      seed("spotify:track:AAAAAAAAAAAAAAAAAAAAAA"),
      "tr",
      AbortSignal.timeout(900),
      noNetwork,
      { stages: aStages },
    ),
    api.readTrackFamily(
      { Request: emptyRequest },
      [],
      seed("spotify:track:BBBBBBBBBBBBBBBBBBBBBB"),
      "tr",
      AbortSignal.timeout(4000),
      noNetwork,
      { stages: bStages },
    ),
  ]);
  assert.equal(a.status, "fulfilled");
  assert.equal(b.status, "fulfilled");

  // A'nın kendi kabı kesintiyi SÖYLER (2.71 sözleşmesi: `err` = okunamadı).
  assert.ok(
    aStages.length > 0,
    "the cut read records its own stages (2.98.1: the diagnosis is per read)",
  );
  assert.equal(
    stagesOf(aStages),
    true,
    "the cut read's own stages carry the error — «could not read them»",
  );
  // B'nin kendi kabı temizdir: komşusu kesildi diye B «okunamadı» olmaz.
  assert.ok(
    bStages.length > 0,
    "the answering read records its own stages too",
  );
  assert.equal(
    stagesOf(bStages),
    false,
    `the answering read's verdict is its own (${bStages
      .map((step) => step.name)
      .join(", ")})`,
  );
  // ORTAK dizi hâlâ A'nın hatasını taşıyor: 2.98'in okuduğu kaynak buydu ve
  // tam da bu yüzden B'yi provisional yapıyordu.
  assert.equal(
    api.neighborDebug().steps.some((step) => Boolean(step.err)),
    true,
    "the shared live surface still holds the other flight's error — " +
      "reading it back was the defect",
  );
});

/* ------------------------------------------------------------------ */
/* (g2) zarf: 2.97.4'ün (A) 30 günlük zayıf kaydı birleşik uçta OKUNMAZ */
/* ------------------------------------------------------------------ */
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
const BONOBO_MBID = "9c8f7d1e-0000-4000-8000-000000000001";
const SEED_TAGS = ["downtempo", "trip hop", "nu jazz", "acid jazz"];
const HEALTHY = ["Nightmares On Wax", "Catching Flies", "Maribou State"];
/** Kesintide satırı dolduran zayıf liste (canlı rev 17 kaydı). */
const WEAK = ["Flume", "Nujabes", "Massive Attack", "The xx", "Moby"];
const page = (artists, related) => ({
  pageProps: {
    genresAdvancedInfo: {
      description: "Downtempo is a broad genre of electronic music.",
    },
    topArtists: artists.map((name) => ({ name })),
    relatedGenres: related.map((genre) => ({ genre })),
  },
});

/**
 * Sağlıklı dünya: komşular ince sayfada, MusicBrainz etiketleri var.
 * `mb = "error"` kesintiyi, `log` istek sayımını verir.
 */
const world = ({ mb = "answer", neighbourPage = true, log = [] } = {}) => {
  return async (url, init) => {
    const u = new URL(String(url));
    log.push(String(url));
    if (u.hostname === "lucasoe.github.io") {
      const slug = /\/api\/([\w-]+)\.json$/.exec(u.pathname)?.[1];
      if (slug === "electronic")
        return ok(page(WEAK, ["downtempo", "trip hop"]));
      if (slug === "downtempo")
        return ok(
          page(neighbourPage ? HEALTHY : WEAK, [
            "trip hop",
            "electronica",
            "ambient",
          ]),
        );
      return gone();
    }
    if (u.hostname === "www.wikidata.org") {
      if (/wbsearchentities/.test(u.search))
        return ok({ search: [{ id: "Q9778", label: "Electronic" }] });
      if (/wbgetentities/.test(u.search))
        return ok({
          entities: {
            Q9778: {
              labels: {
                en: { value: "Electronic" },
                tr: { value: "Elektronik müzik" },
              },
              descriptions: { tr: { value: "elektronik müzik türü" } },
              claims: {
                P31: [
                  { mainsnak: { datavalue: { value: { id: "Q188451" } } } },
                ],
              },
              sitelinks: { trwiki: { title: "Elektronik müzik" } },
            },
          },
        });
      return gone();
    }
    if (u.hostname === "tr.wikipedia.org")
      return ok({
        type: "standard",
        title: "Elektronik müzik",
        description: "müzik türü",
        extract: "Elektronik müzik, elektronik çalgılarla üretilen bir türdür.",
      });
    if (u.hostname === "musicbrainz.org") {
      if (mb === "error") {
        if (init?.signal?.aborted) throw init.signal.reason;
        return gone(503);
      }
      if (u.pathname === "/ws/2/url")
        return ok({
          relations: [
            {
              "target-type": "artist",
              artist: { id: BONOBO_MBID, name: "Bonobo" },
            },
          ],
        });
      if (/^\/ws\/2\/artist\/[0-9a-f-]{36}$/.test(u.pathname))
        return ok({
          genres: SEED_TAGS.map((name) => ({ name, count: 3 })),
          tags: SEED_TAGS.map((name) => ({ name, count: 3 })),
        });
      if (u.pathname === "/ws/2/artist")
        return ok({
          artists: WEAK.map((name, at) => ({
            id: `000000${at}${at}-1111-4222-8333-944455556666`,
            name,
            type: "Group",
            score: 100 - at,
            tags: [{ name: "downtempo", count: 9 }],
          })),
        });
      return ok({});
    }
    return gone();
  };
};

const armed = () => {
  api.resetLookupState();
  api.resetGenreInfoStateForTests();
  api.resetMbGate();
  memory.clear();
  memory.set(FOREIGN, "keep-me");
};
const records = () =>
  [...memory.entries()]
    .filter(([key]) => key.startsWith("wtg:genre:v1:"))
    .map(([key, raw]) => ({ key, ...JSON.parse(raw) }));
const open = (now, overrides = {}) =>
  api.fetchGenreInfo("Electronic", "tr", {
    interactive: true,
    now,
    seedGenres: ["Electronic"],
    seedArtist: "Bonobo",
    seedArtistId: BONOBO_ID,
    seedNeighbours: [],
    ...overrides,
  });

test("(g2) 2.97.4 revizyonuyla yazılmış 30 günlük zayıf kayıt birleşik uçta okunmaz", async () => {
  armed();
  const now = Date.now();
  const healthyNeighbours = HEALTHY.map((name) => ({
    name,
    genres: ["downtempo"],
  }));
  // 1) Sağlıklı açılış: satırın GERÇEK anahtarını ve tam kaydını öğren.
  const healthy = await open(now, {
    seedNeighbours: healthyNeighbours,
    fetcher: world({ neighbourPage: true }),
  });
  assert.ok(healthy.artists.length > 0, "the healthy opening draws a row");
  const [complete] = records();
  assert.ok(complete, "the healthy opening wrote its record");
  const key = complete.key;
  /**
   * 2) Kaydı A'nın (2.97.4) zarfına çevir: revision 18, 30 gün, `provisional`
   * yok — yani A'nın bıraktığı «tam» görünen zayıf kayıt, TAM da bu satırın
   * anahtarında. Birleşik uç bunu OKUMAMALI; 5ce52b9 (rev 18) okuyordu.
   */
  memory.set(
    key,
    JSON.stringify({
      revision: 18,
      until: now + 30 * 864e5,
      value: {
        ...complete.value,
        artists: WEAK.map((name) => ({ name })),
      },
    }),
  );

  const log = [];
  const second = await open(now + 1000, {
    seedNeighbours: healthyNeighbours,
    fetcher: world({ neighbourPage: true, log }),
  });
  assert.notEqual(
    second.cached,
    true,
    "a 2.97.4 record (rev 18) must not answer the merged tip (rev 19)",
  );
  assert.ok(
    log.length > 0,
    "the merged tip asked the network instead of reading the old envelope",
  );
  const shown = second.artists.map((artist) => artist.name);
  assert.ok(
    HEALTHY.some((name) => shown.includes(name)),
    `the healthy list is drawn, not the old weak one (${shown.join(", ")})`,
  );
  const left = records().find((entry) => entry.key === key);
  assert.ok(
    !left || left.revision !== 18,
    "the rev-18 record was not left readable under the same key",
  );
});

/* ------------------------------------------------------------------ */
/* (g3) kesinti: 5 açılış = en fazla 1 açılışlık istek + sağlıklı toparlanma */
/* ------------------------------------------------------------------ */
test("(g3) taze provisional kayıt 60 sn içinde ağa çıkmaz; pencere geçince tek deneme", async () => {
  armed();
  const t0 = Date.now();
  const first = [];
  const weak = await open(t0, {
    neighboursIncomplete: true,
    fetcher: world({ mb: "error", log: first }),
  });
  assert.ok(first.length > 0, "the first opening reads the ladder");
  assert.ok(weak.artists.length > 0, "the weak list is still shown");
  const [row] = records();
  assert.equal(row.provisional, true, "the outage row is provisional");
  assert.ok(
    row.until - t0 <= 3600e3 + 5000,
    "the record lives an hour, not 30 days",
  );

  // 2.–5. açılış: hepsi pencere içinde. Tek istek bile atılmamalı.
  let spent = first.length;
  for (const at of [t0 + 1000, t0 + 2000, t0 + 30_000, t0 + 59_000]) {
    const log = [];
    const again = await open(at, {
      neighboursIncomplete: true,
      fetcher: world({ mb: "error", log }),
    });
    spent += log.length;
    assert.equal(
      again.cached,
      true,
      "inside the window the provisional record answers the opening",
    );
    assert.ok(
      again.artists.length > 0,
      "the weak list is what the screen shows",
    );
  }
  assert.equal(
    spent,
    first.length,
    `five openings cost one opening's requests, measured ${spent} ` +
      `(first opening ${first.length}; 2.98 asked the ladder on every opening: ` +
      `32 / 25 requests in the hakem's fixture)`,
  );
  assert.equal(
    typeof records()[0].triedAt,
    "number",
    "the record carries when its inputs were last tried",
  );

  // Pencere geçti, sağlayıcı iyileşti: TEK deneme, tam liste, 30 günlük kayıt.
  const healLog = [];
  const healed = await open(t0 + 61_000, {
    seedNeighbours: HEALTHY.map((name) => ({ name, genres: ["downtempo"] })),
    fetcher: world({ neighbourPage: true, log: healLog }),
  });
  assert.ok(healLog.length > 0, "past the window one opening retries");
  const healedNames = healed.artists.map((artist) => artist.name);
  assert.ok(
    HEALTHY.some((name) => healedNames.includes(name)),
    `the healthy list comes back (${healedNames.join(", ")})`,
  );
  const long = records().find(
    (entry) => entry.provisional !== true && entry.until > t0 + 29 * 864e5,
  );
  assert.ok(long, "the healthy answer wrote the 30-day record");
  assert.equal(memory.get(FOREIGN), "keep-me", "foreign keys are untouched");
});
