/**
 * 2.98.0 — eksik girdili TÜR sütunu sonucu KISA ÖMÜRLÜ olur.
 *
 * Canlı kusur (Jack, 2026-12-10 21:0x, kurulu 2.97.3): MusicBrainz 503 +
 * TimeoutError verirken flyout'un komşu sorgusu boş kaldı ve sütun, ince
 * sayfanın genel listesini (Flume, Nujabes, Massive Attack…) 30 GÜN için
 * yazdı — `wtg:genre:v1:tr:electronic:…@bonobo`, revision 17, `until`
 * 2027-01-09, `diagnostics.pool = {fine:20, neighbours:0, …}`. Sağlıklı koşuda
 * aynı satır komşuları gösteriyordu (Nightmares On Wax, Catching Flies…).
 * Yani kesinti bittiğinde bile kullanıcı bir ay zayıf listeyi görüyordu.
 *
 * Kural: girdilerinden biri eksik/yarım kalan satır yazılır ama `provisional`
 * ve 1 saatlik ömürle yazılır; sonraki açılış yeniden sorar, sağlıklı tam
 * sonuç 30 günlük kaydı onun üstüne yazar. Tam sonuç 30 gün kalır.
 *
 * Dosya iki ağaçta da koşar:
 *
 *   node --test src/__tests__/genre-298.test.mjs                        (uç)
 *   WTG_SRC=<144ba8c>/node --test src/__tests__/genre-298.test.mjs      (taban)
 *
 * Taban `144ba8c`de (f1) KIRMIZI: kayıt 30 gün, `provisional` yok. (f2) YEŞİL
 * (regresyon nöbetçisi: sağlıklı yol değişmez). (f3) KIRMIZI: ikinci açılış
 * zayıf kaydı okuyup hiç istek atmıyor. (f4) KIRMIZI: soğuk dolum 10,0 s
 * (bütçe 5 s). (f5) KIRMIZI: eksik liste kaynağı hiç kaydedilmiyor.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withLiveLoop } from "./_keepalive.mjs";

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
const api = await loadEntry(
  `export {
     fetchGenreInfo,
     resetGenreInfoStateForTests,
   } from "./src/sources/genre-info.ts";
   export { resetMbGate } from "./src/sources/mb-gate.ts";
   export { resetLookupState } from "./src/utils.ts";`,
);

/* --- fixture: kamu yakalamalarından türetilmiş sayfalar ------------------- */
const BONOBO_MBID = "9c8f7d1e-0000-4000-8000-000000000001";
const BONOBO_ID = "0cmWgDlu9CwTgxPhf403hb";
const SEED_TAGS = ["downtempo", "trip hop", "nu jazz", "acid jazz"];
/** Canlı sağlıklı koşu (rev 11) temsilcileri: flyout'un komşuları. */
const HEALTHY = ["Nightmares On Wax", "Catching Flies", "Maribou State"];
/** Canlı kesinti koşulu (rev 17) temsilcileri: ince sayfanın genel listesi. */
const WEAK = ["Flume", "Nujabes", "Massive Attack", "The xx", "Moby"];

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
/** Sağlayıcı asılı kalır: istek gitti, cevap yok — zaman aşımı böyle görünür. */
const hanging = (url, init) =>
  new Promise((_, reject) => {
    const signal = init?.signal;
    if (!signal) return; // sonsuza kadar asılı: test kendi kendine ölür
    if (signal.aborted) return reject(signal.reason);
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    });
  });

const bucketPage = {
  pageProps: {
    genresAdvancedInfo: {
      description:
        "Electronic music is a broad class of music that makes use of " +
        "electronic instruments and circuitry-based music technology.",
    },
    topArtists: WEAK.map((name) => ({ name })),
    relatedGenres: ["trip hop", "downtempo", "electronica", "ambient"].map(
      (genre) => ({ genre }),
    ),
  },
};
/**
 * İnce sayfa: rev 17 kaydının temsilcilerini veren sayfa. Komşuları olmayan
 * bir açılışta satırı bu liste doldurur — yani kesintide gösterilen ZAYIF liste.
 */
const finePage = {
  pageProps: {
    genresAdvancedInfo: { description: "Downtempo is a broad genre of music." },
    topArtists: WEAK.map((name) => ({ name })),
    relatedGenres: ["downtempo", "trip hop", "electronica"].map((genre) => ({
      genre,
    })),
  },
};

const world = ({
  mb = "answer",
  mirror = "answer",
  traits = 0,
  delay = {},
} = {}) => {
  const answered = new Set();
  const wait = async (host) => {
    const ms = answered.has(host) ? 0 : (delay[host] ?? traits);
    answered.add(host);
    if (ms) await new Promise((resolve) => setTimeout(resolve, ms));
  };
  return async (url, init) => {
    const u = new URL(String(url));
    if (u.hostname === "lucasoe.github.io") {
      const slug = /\/api\/([\w-]+)\.json$/.exec(u.pathname)?.[1];
      await wait(u.hostname);
      if (mirror === "error") return gone(503);
      if (slug === "electronic") return ok(bucketPage);
      if (slug === "downtempo") return ok(finePage);
      return gone();
    }
    if (u.hostname === "www.wikidata.org") {
      // Tanım TÜRKÇE: kaydın `definitionLang`i tr olur ve okuyucu
      // (`savedGenreInfo`) kaydı kabul eder — canlı şekil de böyleydi.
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
              descriptions: {
                en: { value: "genre of music" },
                tr: {
                  value: "elektronik çalgılarla üretilen müzik türü",
                },
              },
              claims: {
                P31: [
                  {
                    mainsnak: {
                      datavalue: { value: { id: "Q188451" } },
                    },
                  },
                ],
              },
              sitelinks: { trwiki: { title: "Elektronik müzik" } },
            },
          },
        });
      return gone();
    }
    if (u.hostname === "tr.wikipedia.org") {
      return ok({
        type: "standard",
        title: "Elektronik müzik",
        description: "müzik türü",
        extract:
          "Elektronik müzik, elektronik çalgılarla üretilen bir müzik " +
          "türüdür.",
      });
    }
    if (u.hostname === "musicbrainz.org") {
      if (mb === "hang") return hanging(url, init);
      if (u.pathname === "/ws/2/url")
        return ok({
          relations: [
            {
              "target-type": "artist",
              artist: { id: BONOBO_MBID, name: "Bonobo" },
            },
          ],
        });
      if (/^\/ws\/2\/artist\/[0-9a-f-]{36}$/.test(u.pathname)) {
        await wait(u.hostname);
        return ok({
          genres: SEED_TAGS.map((name) => ({ name, count: 3 })),
          tags: SEED_TAGS.map((name) => ({ name, count: 3 })),
        });
      }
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
    .map(([, raw]) => JSON.parse(raw));
const only = () => {
  const rows = records();
  const keys = [...memory.keys()].filter((key) =>
    key.startsWith("wtg:genre:v1:"),
  );
  assert.equal(
    rows.length,
    1,
    `exactly one row is written (${rows.length}: ${keys.join(" | ")})`,
  );
  return rows[0];
};
const HOUR = 3600e3;

const open = (overrides = {}) =>
  api.fetchGenreInfo("Electronic", "tr", {
    interactive: true,
    seedGenres: ["Electronic"],
    seedArtist: "Bonobo",
    seedArtistId: BONOBO_ID,
    seedNeighbours: [],
    ...overrides,
  });

/* ------------------------------------------------------------------ */
/* (f1) kesinti: komşu kaynağı zaman aşımı + ince sayfa var            */
/*      → kayıt KISA (≤1 sa) ve provisional                            */
/* ------------------------------------------------------------------ */
test("(f1) komşu kaynağı kesikse kayıt 1 saatlik provisional olur", async () => {
  armed();
  const now = Date.now();
  const info = await open({
    neighboursIncomplete: true,
    fetcher: world({ traits: 10 }),
  });
  assert.ok(
    info.artists.length > 0,
    "the weak list is still allowed on screen",
  );
  const row = only();
  assert.equal(
    row.provisional,
    true,
    "the row's inputs were incomplete: the record says so",
  );
  assert.ok(
    row.until - now <= HOUR + 5000,
    `an incomplete row lives one hour, not 30 days ` +
      `(measured ${Math.round((row.until - now) / 60e3)} min)`,
  );
  assert.ok(
    row.value?.artists?.length > 0,
    "the weak list itself is kept — but for an hour",
  );
  assert.equal(memory.get(FOREIGN), "keep-me", "foreign keys are untouched");
});

/* ------------------------------------------------------------------ */
/* (f2) sağlıklı yol: sonuç ve 30 GÜNLÜK kayıt değişmez                */
/* ------------------------------------------------------------------ */
test("(f2) sağlıklı açılış: komşular satırda, kayıt 30 gün, provisional yok", async () => {
  armed();
  const now = Date.now();
  const info = await open({
    seedNeighbours: HEALTHY.map((name) => ({
      name,
      genres: ["downtempo", "trip hop"],
    })),
    fetcher: world({ traits: 10 }),
  });
  const shown = info.artists.map((artist) => artist.name);
  assert.deepEqual(
    shown.slice(0, HEALTHY.length),
    HEALTHY,
    `a healthy opening draws the flyout's neighbours (${shown.join(", ")})`,
  );
  const row = only();
  assert.notEqual(row.provisional, true, "a complete row is not provisional");
  assert.ok(
    row.until - now > 29 * 864e5,
    `a complete row keeps its 30 days ` +
      `(measured ${Math.round((row.until - now) / 3600e3)} h)`,
  );
});

/* ------------------------------------------------------------------ */
/* (f3) sonraki açılış: zayıf kayıt CEVAP DEĞİL — yeniden sorulur       */
/*      ve pencere YALNIZ ağı kısar: elde sağlıklı girdi varsa karar     */
/*      onunla yeniden verilir (Jack kuralı, 2.98.3)                    */
/* ------------------------------------------------------------------ */
test("(f3) sonraki sağlıklı açılış zayıf kaydın üstüne komşuları yazar", async () => {
  armed();
  const now = Date.now();
  await open({ neighboursIncomplete: true, fetcher: world({ traits: 5 }) });
  assert.equal(
    records().every((row) => row.provisional === true),
    true,
    "the first opening wrote a weak row",
  );

  /**
   * 2.98.3 — PENCERE İÇİNDE sağlıklı girdi (hakem 2.98.1 madde 6: iddia geri
   * gelir, gevşetme yok). Hakem fikstürü: Roosevelt biçimli açılışta komşular
   * kesik → ince sayfanın genel listesi (`fine`) provisional yazılır; bir saniye
   * sonra flyout SAĞLIKLI komşu listesini (etiketli) getirir. Pencere yalnız ağ
   * isteğini kısar: karar elde olan girdiyle yeniden verilir, tek istek
   * atılmaz ve 30 günlük TAM kayıt yazılır. 2.98.1'de bu açılış eski geçici
   * listeyi (`Cocteau Twins, Depeche Mode…`) 0 istekle döndürüyordu — canlıda
   * görülen kusur.
   */
  const inWindowLog = [];
  const inWindow = await open({
    now: now + 1000,
    seedNeighbours: HEALTHY.map((name) => ({
      name,
      genres: ["downtempo", "trip hop"],
    })),
    fetcher: world({ traits: 5, log: inWindowLog }),
  });
  const early = inWindow.artists.map((artist) => artist.name);
  assert.deepEqual(
    early.slice(0, HEALTHY.length),
    HEALTHY,
    `inside the window the healthy neighbours re-decide the row ` +
      `(measured ${early.join(", ")})`,
  );
  assert.equal(
    inWindowLog.length,
    0,
    `the window still shuts the wire: ${inWindowLog.length} request(s)`,
  );
  const earlyLong = records().filter((row) => row.provisional !== true);
  assert.equal(
    earlyLong.length,
    1,
    `the in-window answer writes a COMPLETE record (${earlyLong.length})`,
  );
  assert.ok(
    earlyLong[0].until - now > 29 * 864e5,
    `the complete record keeps its 30 days ` +
      `(measured ${Math.round((earlyLong[0].until - now) / 3600e3)} h)`,
  );

  /**
   * Pencere kapandı: kayıt artık TAM olduğu için açılış ondan cevaplanır ve
   * sağlıklı liste korunur — zayıf liste geri gelmez.
   */
  const healthy = await open({
    now: now + 61_000,
    seedNeighbours: HEALTHY.map((name) => ({ name })),
    fetcher: world({ traits: 5 }),
  });
  assert.equal(
    records().length,
    1,
    `both openings must share one key (${[...memory.keys()].join(" | ")})`,
  );
  const shown = healthy.artists.map((artist) => artist.name);
  assert.deepEqual(
    shown.slice(0, HEALTHY.length),
    HEALTHY,
    `the next opening asks again and shows the neighbours ` +
      `(measured ${shown.join(", ")})`,
  );
  /**
   * 2.98 — the weak record's key carries the seed evidence it was built with
   * (`…:acid jazz|downtempo|…@bonobo`), and the healthy opening proves its own
   * fine genres in its own order (`…:downtempo|acid jazz|…@bonobo`): the two
   * keys legitimately differ, so the assertion is on the record the healthy
   * opening writes, not on a hard-coded key.
   */
  const long = records().filter((row) => row.provisional !== true);
  assert.equal(long.length, 1, `one complete record (${long.length})`);
  assert.ok(
    long[0].until - now > 29 * 864e5,
    `the long record is written over the short one ` +
      `(measured ${Math.round((long[0].until - now) / 3600e3)} h)`,
  );
  assert.deepEqual(
    long[0].value?.artists
      ?.map((artist) => artist.name)
      .slice(0, HEALTHY.length),
    HEALTHY,
    "the stored row is the neighbour list",
  );
});

/* ------------------------------------------------------------------ */
/* (f4) soğuk dolum bütçesi: sağlayıcı asılıyken ilk sonuç ≤ 5 s       */
/* ------------------------------------------------------------------ */
test("(f4) bir sağlayıcı asılıyken ilk anlamlı sonuç ≤ 5 s", async () => {
  armed();
  const started = Date.now();
  // 2.98.4 — the cold fill is settled by the product's own unref'd deadline
  // (hung provider, no other ref): on Node 22 the loop would resolve and the
  // runner would cancel the wait. `withLiveLoop` holds one ref; the 5 s budget
  // and the assertions below are untouched.
  const info = await withLiveLoop(
    api.fetchGenreInfo("Electronic", "tr", {
      interactive: true,
      seedGenres: ["Electronic"],
      seedArtist: "Roosevelt",
      seedArtistId: "A".repeat(22),
      seedNeighbours: [{ name: "Miami Horror", genres: ["synth-pop"] }],
      fetcher: world({ mb: "hang", delay: { "lucasoe.github.io": 100 } }),
    }),
  );
  const took = Date.now() - started;
  assert.ok(
    info.artists.length > 0,
    "the row is drawn even while MusicBrainz hangs",
  );
  assert.ok(
    took <= 5000,
    `the cold fill must stay under 5 s, measured ${took} ms ` +
      `(base 144ba8c: the 5 s identity read ran before the row's own window; ` +
      `qa/genre-298/olcum-298.mjs measured 10003 ms there)`,
  );
  assert.equal(
    only().provisional,
    true,
    "the hanging provider's row is provisional",
  );
});

/* ------------------------------------------------------------------ */
/* (f5) liste kaynağı hatası (mirror 503) da girdiyi eksik bırakır     */
/* ------------------------------------------------------------------ */
test("(f5) liste kaynağı 503 verirse kayıt yine kısa ömürlü olur", async () => {
  armed();
  const now = Date.now();
  // 2.98.4 — same class as (f4): the record is only written once the product's
  // unref'd window closes, so the test must hold the loop for Node 22.
  const info = await withLiveLoop(
    open({
      seedNeighbours: HEALTHY.map((name) => ({ name, genres: ["downtempo"] })),
      fetcher: world({ mirror: "error", traits: 5 }),
    }),
  );
  assert.ok(info.artists.length > 0, "the tag route still fills the row");
  const row = only();
  assert.equal(
    row.provisional,
    true,
    "a list source that never answered leaves the row incomplete",
  );
  assert.ok(
    row.until - now <= HOUR + 5000,
    `the row lives an hour (measured ${Math.round((row.until - now) / 60e3)} min)`,
  );
});
