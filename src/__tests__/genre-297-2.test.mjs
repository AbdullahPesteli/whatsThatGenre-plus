/**
 * 2.97.2 — hakem 2.97.1: BİR sağlayıcı zaman aşımına uğrarken diğerleri 404
 * derse negatif kayıt YAZILMAMALI.
 *
 * Canlı kusur: MusicBrainz yavaşken merdivenin aşama bütçesi MB isteğini
 * kesiyor; 2.97.1 bu kesilmeyi `aborted` sayacına yazıp kararın DIŞINDA
 * bırakıyordu. Kalan üç sağlayıcının 404'leri «hepsi boş» gibi okunuyor ve 15
 * dakikalık negatif kayıt yazılıyordu — aynı parçaya dönüş hiçbir sağlayıcıyı
 * sormuyordu. Kural (Jack): kayıt yalnız HER sağlayıcı kesin bir boş cevap
 * verdiyse yazılır; cevapsız/kesilen sağlayıcı varsa kayıt YOK.
 *
 * Dosya iki ağaçta da koşar:
 *
 *   node --test src/__tests__/genre-297-2.test.mjs                        (uç)
 *   WTG_SRC=<1d8ab70>/src node --test src/__tests__/genre-297-2.test.mjs  (taban)
 *
 * Taban `1d8ab70`de (f1) ve (f2) KIRMIZI — kayıt yazılıyor, dönüş 0 istek.
 *
 * 2.97.4 — Jack'in kapanış kararı: negatif kayıt kaldırıldı, okuma yolu da
 * kapandı. (f3) artık «kayıt YOK, 2. açılış yine oylar» iddiasını taşır.
 * Tablo: `qa/genre-297/tablo-4.md`.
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
   export { fetchJson, resetLookupState } from "./src/utils.ts";
   export { createWireLedger } from "./src/sources/wire-verdict.ts";`,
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

/**
 * Sağlayıcı asılı kalır: istek kesilene (aşama bütçesi) kadar cevap yok.
 * Gerçek sokette zaman aşımının gördüğü şey budur.
 */
const hanging = (url, init) =>
  new Promise((_, reject) => {
    const signal = init?.signal;
    if (!signal) return; // sonsuza kadar asılı: test kendi kendine ölür
    if (signal.aborted) return reject(signal.reason);
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    });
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

/**
 * Karma kablo: MusicBrainz ASILI kalır, diğer her sağlayıcı 404 der. Yani
 * «bir sağlayıcı cevap vermedi, kalanlar boş dedi» — kayıt yazılmamalı.
 */
const mixedWire = (calls) => async (url, init) => {
  calls.push(String(url));
  if (String(url).includes("musicbrainz")) return hanging(url, init);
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
/* (f1) tam giriş: MB zaman aşımı + diğerleri 404 → kayıt YOK          */
/* ------------------------------------------------------------------ */

test("(f1) MB zaman aşımı, diğerleri 404: tam giriş negatif kayıt bırakmaz", async () => {
  const deps = { ...armed(), consensus: true };
  const calls = [];
  const first = await api.lookupChipGenre(track, {
    ...deps,
    signal: new AbortController().signal,
    fetch: mixedWire(calls),
  });
  assert.equal(first, undefined, "a mixed sweep still has no genre");
  assert.ok(
    calls.length > 0,
    `the opening does ask the wire (${calls.length})`,
  );
  assert.deepEqual(
    emptyKeys(),
    [],
    "one provider that timed out is a gap, not «everybody said nothing»",
  );
  assert.equal(memory.get(FOREIGN), "keep-me", "foreign keys are untouched");

  const back = await reopen(deps);
  assert.ok(
    back > 0,
    `coming back to the recording must ask again (measured ${back} requests)`,
  );
});

/* ------------------------------------------------------------------ */
/* (f2) oy yolu: aynı defter, MB zaman aşımı, Deezer 404 → kayıt YOK   */
/* ------------------------------------------------------------------ */

test("(f2) MB zaman aşımı + Deezer 404: oy yolu negatif kayıt bırakmaz", async () => {
  const base = armed();
  /**
   * Canlı sıra: merdiven iki sağlayıcıdan gerçek 404 aldı, MusicBrainz'in
   * kayıt isteği aşama bütçesiyle kesildi; aynı defter oya devrediliyor. Oy
   * MusicBrainz'e yeniden sorar ve bu kez sanatçı ucundan 404 alır — ama
   * kesilen kayıt isteği «boş cevap» değildir, defterde eksik kalır. Defteri
   * ürünün kendi `fetchJson`ı doldurur, elle kurulmuş bir nesne değil.
   */
  const wire = api.createWireLedger();
  const silent = async () => gone(404);
  await api.fetchJson("https://itunes.apple.com/search?term=fixture", {
    ...base,
    wire,
    fetch: silent,
  });
  await api.fetchJson("https://api.deezer.com/search?q=fixture", {
    ...base,
    wire,
    fetch: silent,
  });
  const stage = new AbortController();
  const cut = setTimeout(() => stage.abort(new Error("stage budget")), 60);
  const timedOut = await api.fetchJson(
    "https://musicbrainz.org/ws/2/recording?query=fixture",
    { ...base, wire, signal: stage.signal, fetch: hanging },
  );
  clearTimeout(cut);
  assert.notEqual(
    timedOut.kind,
    "ok",
    "the fixture must really cut the MusicBrainz request",
  );

  const primary = {
    genres: ["Ambient"],
    source: "Apple Music",
    confidence: 0.9,
  };
  const calls = [];
  const vote = await api.consensusLookup(track, primary, {
    ...base,
    wire,
    fetch: silentWire(calls),
  });
  assert.ok(calls.length > 0, `the vote does ask the wire (${calls.length})`);
  assert.equal(vote, undefined, "one voice is not a decision");
  assert.deepEqual(
    emptyKeys(),
    [],
    "a vote on a ledger with a timed-out provider writes no record",
  );

  const back = await reopen(base);
  assert.ok(
    back > 0,
    `the next opening must vote again (measured ${back} requests)`,
  );
});

/* ------------------------------------------------------------------ */
/* (f3) gerçek boş oy — kayıt YOK, 2. açılış yine oylar (2.97.4)       */
/* ------------------------------------------------------------------ */

test("(f3) hepsi gerçekten 404 derse oy kaydı yazılmaz, 2. açılış yine oylar", async () => {
  const base = armed();
  const primary = {
    genres: ["Ambient"],
    source: "Apple Music",
    confidence: 0.9,
  };
  const calls = [];
  await api.consensusLookup(track, primary, {
    ...base,
    fetch: silentWire(calls),
  });
  assert.ok(calls.length > 0, `the vote asks the wire (${calls.length})`);
  assert.equal(
    emptyKeys().length,
    0,
    "2.97.4: even a full sweep of 404s writes no «produced nothing» record",
  );

  assert.ok(
    (await reopen(base)) > 0,
    "the second opening of a recording nobody knows votes again",
  );
});
