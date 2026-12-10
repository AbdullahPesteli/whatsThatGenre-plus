/**
 * 2.97.4 — «türü bulunamadı» (negatif) kaydı KAPATILDI.
 *
 * Jack'in kapanış kararı (hakem 2.97.3, `t_9c28b335`): dört turda hiçbir «bu
 * kayıt hakkında kesin bir cevap» kuralı deliksiz çıkmadı. Sabit uç `144ba8c`de
 * iki delik daha ölçüldü ve ikisi de 15 dakikalık YANLIŞ negatif kayıt yazıyor:
 *
 *   mb-503-then-404 — MusicBrainz aynı URL'ye önce 503, yeniden denemede 404
 *                     döner (`utils.ts` `retryRecording`): ilk 503 gerçekten
 *                     gönderilmiş ayrı bir denemedir, sonraki 404 onu silmez.
 *   mb-408-after-404 — MusicBrainz ilk kayıt aramasına 404, sonraki sorgulara
 *                     408 döner: 408 «istek zamanında tamamlanamadı»dır,
 *                     «kayıt yok» değildir.
 *
 * Her iki sıralamada da kayıt yazılıyor, sağlıklı ikinci açılış 0 istek
 * harcıyordu — yani satır 15 dakika boş kalıyordu. Özelliğin değeri birkaç
 * istek tasarrufuydu; kaldırıldı (yazım YOK, okuma da YOK: önceki sürümlerin
 * bıraktığı kayıtlar da dikkate alınmaz).
 *
 * Bu dosya kapanışın kilidi: hakemin iki senaryosu + gerçek boş arama, üçünde
 * de negatif anahtar 0 ve ikinci açılış istek > 0.
 *
 *   node --test src/__tests__/genre-297-4.test.mjs                        (uç)
 *   WTG_SRC=<144ba8c>/src node --test src/__tests__/genre-297-4.test.mjs  (taban: kırmızı)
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

/** Sözdizımsal parça: gerçek bir kayda gerek yok, akış aynı. */
const track = {
  title: "Fixture Signal",
  artist: "Fixture Quartet",
  album: "Fixture Album",
  durationMs: 211000,
  artistId: "A".repeat(22),
  uri: `spotify:track:${"B".repeat(22)}`,
  albumUri: `spotify:album:${"C".repeat(22)}`,
};

/** 404/408/503: sağlayıcı CEVAP verdi (ya da veremedi) — gövde yok. */
const status = (code) => ({
  ok: false,
  status: code,
  headers: { get: () => "0" },
  json: async () => ({}),
});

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
const isMusicBrainz = (url) =>
  new URL(String(url)).hostname === "musicbrainz.org";

/** Her isteğe 404: sağlayıcılar gerçekten cevap verdi, hiçbiri tür bilmiyor. */
const silentWire = (calls) => async (url) => {
  calls.push(String(url));
  return status(404);
};

/** Aynı parçayı ikinci kez açar; kaç istek gittiğini döndürür. */
const reopen = async (deps) => {
  const calls = [];
  api.resetLookupState();
  await api.lookupChipGenre(track, {
    ...deps,
    storage,
    now: () => Date.now(),
    fetch: silentWire(calls),
  });
  return calls.length;
};

/** Kapanışın tek iddiası, üç senaryoda ortak. */
const assertClosed = async (deps) => {
  assert.deepEqual(
    emptyKeys(),
    [],
    "2.97.4: no «produced nothing» record is written at all",
  );
  assert.equal(memory.get(FOREIGN), "keep-me", "foreign keys are untouched");
  const back = await reopen(deps);
  assert.ok(
    back > 0,
    `the next healthy opening asks the wire again (measured ${back} requests)`,
  );
};

/* ------------------------------------------------------------------ */
/* (g1) hakem deliği 1: MB 503 → aynı URL yeniden denenir → 404        */
/* ------------------------------------------------------------------ */

test("(g1) MB 503 → yeniden deneme 404: negatif kayıt yok, 2. açılış sorar", async () => {
  const deps = { ...armed(), consensus: true };
  let mb = 0;
  const first = await api.lookupChipGenre(track, {
    ...deps,
    fetch: async (url) => {
      if (!isMusicBrainz(url)) return status(404);
      mb += 1;
      // Hakemin izi: İLK MusicBrainz isteği 503, `Retry-After: 0` ile AYNI URL
      // yeniden denenir ve 404 döner; sonraki bütün sorgular 404.
      return mb === 1 ? status(503) : status(404);
    },
  });
  assert.equal(first, undefined, "a recording nobody knows has no genre");
  assert.ok(
    mb > 1,
    `the fixture really retried MusicBrainz (${mb} MB requests)`,
  );
  assert.deepEqual(
    emptyKeys(),
    [],
    "a 503 that is retried into a 404 is not a verdict about the recording",
  );
  await assertClosed(deps);
});

/* ------------------------------------------------------------------ */
/* (g2) hakem deliği 2: MB 404 → sonraki MB sorguları 408             */
/* ------------------------------------------------------------------ */

test("(g2) MB 404 → 408: negatif kayıt yok, 2. açılış sorar", async () => {
  const deps = { ...armed(), consensus: true };
  let mb = 0;
  const first = await api.lookupChipGenre(track, {
    ...deps,
    fetch: async (url) => {
      if (!isMusicBrainz(url)) return status(404);
      mb += 1;
      // İlk MB kayıt araması «bu kaydı bilmiyorum»; sonrakiler 408.
      return mb === 1 ? status(404) : status(408);
    },
  });
  assert.equal(first, undefined, "a half-finished sweep still has no genre");
  assert.ok(mb > 1, `the fixture really 404s then 408s (${mb} MB)`);
  assert.deepEqual(
    emptyKeys(),
    [],
    "408 is «not finished in time», not «no such recording»",
  );
  await assertClosed(deps);
});

/* ------------------------------------------------------------------ */
/* (g3) gerçek boş arama — kayıt yine de YOK                          */
/* ------------------------------------------------------------------ */

test("(g3) her istek gerçek 404: negatif kayıt yok, 2. açılış sorar", async () => {
  const deps = { ...armed(), consensus: true };
  const calls = [];
  const first = await api.lookupChipGenre(track, {
    ...deps,
    fetch: silentWire(calls),
  });
  assert.equal(first, undefined, "nobody knows this recording");
  assert.ok(
    calls.length > 0,
    `the opening does ask the wire (${calls.length})`,
  );
  await assertClosed(deps);
});
