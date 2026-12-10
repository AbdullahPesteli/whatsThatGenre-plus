/**
 * 2.97.1 — hakem 2.97 #4b: İPTAL edilen açılış «boş sonuç» sayılmamalı.
 *
 * Canlı kusur: şarkı hızlı geçilince açılış iptal ediliyor (parça değişimi
 * `AbortController.abort()`), merdiven boş dönüyor, bu «her sağlayıcı sessizdi»
 * gibi okunuyor ve 15 dakikalık negatif kayıt yazılıyordu. Aynı parçaya geri
 * dönüldüğünde hiçbir sağlayıcı sorulmuyor, satır boş kalıyordu. Ağ hatası,
 * 429/503 ve zaman aşımı da bir cevap değildir.
 *
 * Dosya iki ağaçta da koşar:
 *
 *   node --test src/__tests__/genre-297-1.test.mjs                        (uç)
 *   WTG_SRC=<8984200>/src node --test src/__tests__/genre-297-1.test.mjs  (taban)
 *
 * Taban `8984200`de (a) (b) (c) KIRMIZI — kayıt yazılıyor, dönüş 0 istek.
 *
 * 2.97.4 — Jack'in kapanış kararı: negatif kayıt tümden kaldırıldı, okuma yolu
 * da kapandı. (d) artık «kayıt YOK, 2. açılış yine sorar» iddiasını taşır;
 * (a)/(b)/(c)/(e) zaten «kayıt yok» diyordu. Değişen iddiaların tablosu
 * `qa/genre-297/tablo-4.md`.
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
  `export * from "./src/sources/chip-union.ts";
   export { fetchJson, resetLookupState } from "./src/utils.ts";`,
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
/** 404: sağlayıcı CEVAP verdi — «bu kaydı bilmiyorum». */
const gone = (status = 404) => ({
  ok: false,
  status,
  // 429/503 yolu `Retry-After`ı okur; beklemesiz koşsun.
  headers: { get: () => "0" },
  json: async () => ({}),
});

const roosevelt = fixture("roosevelt-moving-on");
const trackOf = (record) => ({
  title: record.title,
  artist: record.artist,
  album: record.deezerTracks?.[0]?.json?.album?.title ?? "",
  durationMs: (record.deezerTracks?.[0]?.json?.duration ?? 0) * 1000,
  artistId: "A".repeat(22),
  uri: "spotify:track:" + "B".repeat(22),
  albumUri: "spotify:album:" + "C".repeat(22),
});
const track = trackOf(roosevelt);

const armed = () => {
  api.resetLookupState();
  memory.clear();
  memory.set(FOREIGN, "keep-me");
  return { storage, now: () => Date.now() };
};
const emptyKeys = () =>
  [...memory.keys()].filter((key) =>
    key.startsWith(`${consensus.CONSENSUS_KEY}:empty:`),
  );

/** Her isteğe 404: sağlayıcılar gerçekten cevap verdi, hiçbiri tür bilmiyor. */
const silentWire = (calls) => async (url) => {
  calls.push(String(url));
  return gone(404);
};

/** Aynı parçayı ikinci kez açar; kaç istek gittiğini döndürür. */
const reopen = async (deps) => {
  const calls = [];
  // Depo (negatif kayıt) korunur; yalnız modül içi uçuş durumu sıfırlanır.
  api.resetLookupState();
  await api.lookupChipGenre(track, {
    ...deps,
    storage,
    now: () => Date.now(),
    fetch: silentWire(calls),
  });
  return calls.length;
};

/* ------------------------------------------------------------------ */
/* (d) gerçek boş cevap — kayıt YOK, 2. açılış yine sorar (2.97.4)     */
/* ------------------------------------------------------------------ */

test("(d) tüm sağlayıcılar 404 derse kayıt yazılmaz, 2. açılış yine istek atar", async () => {
  const deps = { ...armed(), consensus: true };
  const calls = [];
  const first = await api.lookupChipGenre(track, {
    ...deps,
    fetch: silentWire(calls),
  });
  assert.equal(first, undefined, "a silent recording still has no genre");
  assert.ok(calls.length > 0, `the first opening asks (${calls.length})`);
  assert.equal(
    emptyKeys().length,
    0,
    "2.97.4: even the most favourable «nobody knows it» writes no record",
  );
  assert.equal(memory.get(FOREIGN), "keep-me", "foreign keys are untouched");

  assert.ok(
    (await reopen(deps)) > 0,
    "the second opening of a recording nobody knows asks the wire again",
  );
});

/* ------------------------------------------------------------------ */
/* (a) fetch başlamadan iptal                                          */
/* ------------------------------------------------------------------ */

test("(a) fetch başlamadan iptal edilen açılış kayıt bırakmaz", async () => {
  const deps = { ...armed(), consensus: true };
  const controller = new AbortController();
  controller.abort();
  const calls = [];
  const first = await api.lookupChipGenre(track, {
    ...deps,
    signal: controller.signal,
    fetch: silentWire(calls),
  });
  assert.equal(first, undefined);
  assert.equal(calls.length, 0, "a cancelled opening asks nobody");
  assert.deepEqual(
    emptyKeys(),
    [],
    "an opening that never reached the wire is not a verdict about the recording",
  );

  const back = await reopen(deps);
  assert.ok(
    back > 0,
    `coming back to the recording must ask again (measured ${back} requests)`,
  );
});

/* ------------------------------------------------------------------ */
/* (b) ilk fetch sürerken iptal (şarkıyı hızlı geçme)                  */
/* ------------------------------------------------------------------ */

test("(b) ilk fetch sırasında iptal edilen açılış kayıt bırakmaz", async () => {
  const deps = { ...armed(), consensus: true };
  const controller = new AbortController();
  let started = 0;
  const hanging = (url, init) =>
    new Promise((_, reject) => {
      started++;
      init?.signal?.addEventListener?.("abort", () =>
        reject(new Error("aborted")),
      );
    });
  const running = api.lookupChipGenre(track, {
    ...deps,
    signal: controller.signal,
    fetch: hanging,
  });
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.ok(started > 0, "the lookup really had a request in flight");
  controller.abort();
  assert.equal(await running, undefined, "a cancelled opening has no genre");
  assert.deepEqual(
    emptyKeys(),
    [],
    "an aborted opening leaves no negative record",
  );

  const back = await reopen(deps);
  assert.ok(
    back > 0,
    `coming back to the recording must ask again (measured ${back} requests)`,
  );
});

/* ------------------------------------------------------------------ */
/* (c) ağ hatası ve 503 bir cevap değildir                             */
/* ------------------------------------------------------------------ */

test("(c1) ağ hatası negatif kayıt bırakmaz", async () => {
  const deps = { ...armed(), consensus: true };
  let calls = 0;
  const broken = async () => {
    calls++;
    throw new TypeError("fixture: network down");
  };
  const first = await api.lookupChipGenre(track, {
    ...deps,
    signal: new AbortController().signal,
    fetch: broken,
  });
  assert.equal(first, undefined);
  assert.ok(calls > 0, `the opening does try the wire (${calls})`);
  assert.deepEqual(emptyKeys(), [], "a network error is not a verdict");

  const back = await reopen(deps);
  assert.ok(back > 0, `the next opening asks again (measured ${back})`);
});

test("(c2) 503 negatif kayıt bırakmaz", async () => {
  const deps = { ...armed(), consensus: true };
  const calls = [];
  const busy = async (url) => {
    calls.push(String(url));
    return gone(503);
  };
  const first = await api.lookupChipGenre(track, {
    ...deps,
    signal: new AbortController().signal,
    fetch: busy,
  });
  assert.equal(first, undefined);
  assert.ok(
    calls.length > 0,
    `the opening does try the wire (${calls.length})`,
  );
  assert.deepEqual(emptyKeys(), [], "a 503 is not a verdict about a recording");

  const back = await reopen(deps);
  assert.ok(back > 0, `the next opening asks again (measured ${back})`);
});

/* ------------------------------------------------------------------ */
/* (e) oy yolu (genre-consensus) aynı sözleşmeye bağlı                 */
/* ------------------------------------------------------------------ */

test("(e) iptal edilen oy da negatif kayıt bırakmaz", async () => {
  const deps = { ...armed(), consensus: true };
  const controller = new AbortController();
  controller.abort();
  // Tek başına «Ambient» güvenli kova değil: oy güvenli kova bulamaz ve
  // (tabanda) boş kaydı yazardı.
  const primary = {
    genres: ["Ambient"],
    source: "Apple Music",
    confidence: 0.9,
  };
  await api.consensusLookup(track, primary, {
    ...deps,
    signal: controller.signal,
    fetch: async () => {
      throw new TypeError("fixture: cancelled");
    },
  });
  assert.deepEqual(
    emptyKeys(),
    [],
    "an aborted vote must not remember the recording as unknown",
  );
});
