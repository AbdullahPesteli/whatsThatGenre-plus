/**
 * 2.97.3 — hakem 2.97.2 (üçüncü delik): negatif kayıt kararı HOST bazından
 * İSTEK bazına geçti.
 *
 * Canlı kusur: MusicBrainz ilk kayıt aramasına 404 verir, sonraki iki sorgusu
 * (başlıkla kayıt araması + sanatçı araması) yanıtsız kalır. 2.97.2 defteri
 * HOST bazlıydı: ilk 404 `musicbrainz.org`ı «answered» kümesine yazıyor,
 * `noteWireGap` o host için gap yazmıyor ve `wireAnsweredEmpty` `aborted`
 * sayacına bakmıyordu. Böylece YARIM arama «kimse bilmiyor» sayılıp 15
 * dakikalık negatif kayıt yazılıyordu; aynı parçanın sağlıklı ikinci açılışı
 * hiçbir sağlayıcıyı sormuyordu.
 *
 * Jack'in kararı: kayıt ancak aramadaki HER İSTEK kesin bir cevapla (2xx gövde
 * ya da 404) bittiyse yazılır; tek bir zaman aşımı/iptal/ağ hatası/429/5xx/
 * parse hatası varsa kayıt YOK. Tek karar fonksiyonu, tek sayaç çifti.
 *
 * Dosya iki ağaçta da koşar:
 *
 *   node --test src/__tests__/genre-297-3.test.mjs                        (uç)
 *   WTG_SRC=<4dc0a25>/src node --test src/__tests__/genre-297-3.test.mjs  (taban)
 *
 * Taban `4dc0a25`de (f1) ve (f2) KIRMIZI — kayıt yazılıyor, dönüş 0 istek.
 *
 * 2.97.4 — Jack'in kapanış kararı: negatif kayıt kaldırıldı, okuma yolu da
 * kapandı (dört turda hiçbir «ne zaman güvenli» kuralı deliksiz çıkmadı).
 * (f3) artık «kayıt YOK, 2. açılış yine sorar» iddiasını taşır.
 * Tablo: `qa/genre-297/tablo-4.md`.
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
const primary = { genres: ["Ambient"], source: "Apple Music", confidence: 0.9 };

/** 404: sağlayıcı CEVAP verdi — «bu kaydı bilmiyorum». */
const gone = (status = 404) => ({
  ok: false,
  status,
  headers: { get: () => "0" },
  json: async () => ({}),
});

/**
 * Sağlayıcı asılı kalır: istek kesilene kadar cevap yok. Gerçek sokette zaman
 * aşımının gördüğü şey budur; istek FİİLEN gönderilmiştir.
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
  return gone(404);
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

/* ------------------------------------------------------------------ */
/* (f1) tam giriş: MB 404 → sonraki MB sorguları ASILI                */
/*      diğerleri 404 → negatif kayıt YOK                              */
/* ------------------------------------------------------------------ */

test("(f1) MB 404 alıp sonraki sorguları asılırsa negatif kayıt yazılmaz", async () => {
  const deps = { ...armed(), consensus: false };
  const calls = [];
  let mb = 0;
  const first = await api.lookupChipGenre(track, {
    ...deps,
    signal: new AbortController().signal,
    fetch: async (url, init) => {
      calls.push(String(url));
      if (!isMusicBrainz(url)) return gone(404);
      mb += 1;
      // İlk MB kayıt araması «bu kaydı bilmiyorum» der; sonrakiler asılı kalır.
      return mb === 1 ? gone(404) : hanging(url, init);
    },
  });
  assert.equal(first, undefined, "a half-finished sweep still has no genre");
  assert.equal(mb > 1, true, `the fixture really 404s then hangs (${mb} MB)`);
  assert.deepEqual(
    emptyKeys(),
    [],
    "one 404 does not make the next unanswered query of the same host an answer",
  );
  assert.equal(memory.get(FOREIGN), "keep-me", "foreign keys are untouched");

  const back = await reopen(deps);
  assert.ok(
    back > 0,
    `coming back to the recording must ask again (measured ${back} requests)`,
  );
});

/* ------------------------------------------------------------------ */
/* (f2) oy yolu: aynı defter, aynı istek-bazlı karar                  */
/* ------------------------------------------------------------------ */

test("(f2) MB 404 + kesilen MB isteği: oy yolu negatif kayıt bırakmaz", async () => {
  const base = armed();
  /**
   * Canlı bağ: oy, merdivenin defterini devralır (`consensusLookup(track,
   * result, scoped)`). Defteri ürünün kendi `fetchJson`ı doldurur: iki sağlayıcı
   * 404, MusicBrainz önce 404, sonra aşama bütçesiyle kesilen bir MB isteği.
   * 2.97.2'de MB «answered» olduğu için kesilme gap sayılmıyordu; 2.97.3 onu
   * `incompleteRequests` olarak sayar ve oy kayıt yazmaz.
   */
  const wire = api.createWireLedger();
  const silent = async () => gone(404);
  for (const url of [
    "https://itunes.apple.com/search?term=fixture",
    "https://api.deezer.com/search?q=fixture",
    "https://musicbrainz.org/ws/2/recording?query=fixture",
  ])
    await api.fetchJson(url, { ...base, wire, fetch: silent });

  const stage = new AbortController();
  const cut = setTimeout(() => stage.abort(new Error("stage budget")), 60);
  const timedOut = await api.fetchJson(
    "https://musicbrainz.org/ws/2/recording?query=fixture&limit=25",
    { ...base, wire, signal: stage.signal, fetch: hanging },
  );
  clearTimeout(cut);
  assert.notEqual(
    timedOut.kind,
    "ok",
    "the fixture must really cut the MusicBrainz request",
  );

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
    "a vote on a ledger with a cut-off request writes no record",
  );

  const back = await reopen(base);
  assert.ok(
    back > 0,
    `the next opening must vote again (measured ${back} requests)`,
  );
});

/* ------------------------------------------------------------------ */
/* (f3) gerçek boş — kayıt YOK, 2. açılış yine sorar (2.97.4)         */
/* ------------------------------------------------------------------ */

test("(f3) hepsi gerçekten 404 derse kayıt yazılmaz, 2. açılış yine istek atar", async () => {
  const base = armed();
  const calls = [];
  const first = await api.lookupChipGenre(track, {
    ...base,
    consensus: false,
    fetch: silentWire(calls),
  });
  assert.equal(first, undefined, "nobody knows this recording");
  assert.ok(
    calls.length > 0,
    `the opening does ask the wire (${calls.length})`,
  );
  assert.equal(
    emptyKeys().length,
    0,
    "2.97.4: even a full sweep of 404s writes no «produced nothing» record",
  );

  assert.ok(
    (await reopen(base)) > 0,
    "the second opening of a recording nobody knows asks the wire again",
  );
});
