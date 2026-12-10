/**
 * 2.97 — hakem 2.96'nın kalan iki maddesi (#1, #4), ürün modülleriyle.
 *
 * Taban `f24ab15` (2.96), uç bu ağaç. Dosya iki ağaçta da koşar:
 *
 *   node --test src/__tests__/genre-297.test.mjs                          (uç)
 *   WTG_SRC=<f24ab15>/src node --test src/__tests__/genre-297.test.mjs    (taban)
 *
 *   #1  Rezerve edilen aralık zamanlayıcı sapmasına karşı paylı ve fiilî
 *       başlangıç kapıda izlenir: eşzamanlı üç girişte (merdiven + TÜR kuyruğu
 *       + aile girişi) gerçek başlangıç farkları 20 tekrarda HER ZAMAN ≥1000 ms
 *       (taban: 999 ms görüldü).
 *   #1b Geç uyanan çağrı sonrakinin başlangıcını öne alamaz (gerçek başlangıç
 *       kaydı kapıda).
 *   #1c Kapı kullanıcıyı yavaşlatmaz: Roosevelt soğuk dolum ≤5 s.
 *   #4  2.97.4: TAM girişte (`lookupChipGenre`, tüm sağlayıcılar boş) negatif
 *       kayıt ARTIK YAZILMAZ — 2. açılış yine merdiveni sorar (2.97: kayıt
 *       yazılır, 2. açılış 0 istek; Jack'in kapanış kararı, tablo-4).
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
   export {
     fetchFamilyMusicBrainz,
     fetchJson,
     resetLookupState,
   } from "./src/utils.ts";
   export { fetchGenreInfo, queuedJson } from "./src/sources/genre-info.ts";
   export * from "./src/sources/mb-gate.ts";`,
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
      return new Promise((_, reject) =>
        init?.signal?.addEventListener?.("abort", () =>
          reject(new Error("aborted")),
        ),
      );
    const wait = answered.has(host) ? 0 : (delays[host] ?? 0);
    answered.add(host);
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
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
      if (parsed.pathname === "/ws/2/url")
        return ok({
          relations: record.mbArtist?.exact?.json?.id
            ? [
                {
                  "target-type": "artist",
                  artist: {
                    id: record.mbArtist.exact.json.id,
                    name: record.mbArtist.exact.json.name,
                  },
                },
              ]
            : [],
        });
      if (parsed.pathname === "/ws/2/artist")
        return ok(record.mbArtist?.search?.json ?? { artists: [] });
      if (parsed.pathname.startsWith("/ws/2/artist/"))
        return ok(record.mbArtist?.detail?.json ?? {});
      if (parsed.pathname === "/ws/2/recording")
        return record.musicbrainz?.status === 200
          ? ok(record.musicbrainz.json)
          : gone(record.musicbrainz?.status ?? 404);
      if (parsed.pathname.startsWith("/ws/2/release/"))
        return ok({ genres: [], tags: [] });
      return gone(404);
    }
    return gone(404);
  };
}

/* ------------------------------------------------------------------ */
/* #1 — tek kapı, fiilî başlangıç, 20 tekrar                           */
/* ------------------------------------------------------------------ */

test("#1 eşzamanlı üç girişte gerçek MB başlangıçları 20 tekrarda hep ≥1000 ms", async () => {
  const gapsPerRun = [];
  for (let run = 0; run < 20; run++) {
    memory.clear();
    api.resetLookupState();
    const starts = [];
    const fetch = async () => {
      starts.push(Date.now());
      return ok({ recordings: [], artists: [], relations: [], genres: [] });
    };
    const signal = new AbortController().signal;
    const deps = { fetch, signal, now: () => Date.now() };
    await Promise.all([
      // parça merdiveni (utils.ts `fetchJson` → budget → kapı)
      api.fetchJson(
        "https://musicbrainz.org/ws/2/recording?query=ladder&fmt=json",
        deps,
        {},
        "MusicBrainz",
      ),
      // TÜR sütunu (genre-info.ts `queuedJson` → kapı)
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
    assert.equal(
      starts.length,
      3,
      `run ${run}: three MusicBrainz reads went out`,
    );
    const gaps = starts.slice(1).map((at, index) => at - starts[index]);
    gapsPerRun.push(...gaps);
  }
  const min = Math.min(...gapsPerRun);
  // Taban `f24ab15`: rezervasyon 1000 ms'ti, erken uyanan zamanlayıcı aralığı
  // 999 ms'e düşürdü (hakem 2.96 #1).
  assert.ok(
    min >= 1000,
    `every real start gap must be ≥1000 ms over 20 runs, min measured ${min} ms ` +
      `(gaps: ${gapsPerRun.join(", ")})`,
  );
});

test("#1b geç uyanan çağrı sonrakinin başlangıcını öne alamaz", async () => {
  api.resetMbGate();
  let clock = 0;
  const sleep = async (ms) => {
    clock += ms;
  };
  // A çağrısı slotunu 0'da aldı ama uyanması 300 ms gecikti: fiilî başlangıcı
  // 300. B çağrısı 1050'de uyanıyor; 1300'e kadar beklemek zorunda.
  assert.equal(api.reserveMbStart(clock), 0);
  clock = 300;
  api.noteMbStart(clock);
  await api.awaitMbStart(() => clock, sleep);
  assert.ok(
    clock >= 1300,
    `the next start must wait for the real one (expected ≥1300, measured ${clock})`,
  );
});

test("#1c kapı soğuk dolumu yavaşlatmaz: Roosevelt ilk kare ≤5 s", async () => {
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
/* #4 — tam giriş: boş sonuç ARTIK kayıt bırakmaz (2.97.4)             */
/* ------------------------------------------------------------------ */

const emptyKeys = () =>
  [...memory.keys()].filter((key) =>
    key.startsWith(`${consensus.CONSENSUS_KEY}:empty:`),
  );

test("#4 tam giriş: tüm sağlayıcılar boşsa 2. açılış yine istek atar (2.97.4)", async () => {
  memory.clear();
  memory.set(FOREIGN, "keep-me");
  api.resetLookupState();
  let calls = 0;
  /**
   * 2.97.4 — Jack'in kapanış kararı: 2.96/2.97'nin «türü bulunamadı» kaydı
   * kaldırıldı, okuma yolu da kapandı. Bu senaryo kaydın en elverişli hâli (her
   * istek gerçek 404 cevabı) ama artık kayıt yazılmıyor: 2. açılış merdiveni
   * yine sorar. Kayıt yanlış yazıldığında satır 15 dakika boş kalıyordu
   * (hakem 2.97.3: MB 503→404, 404→408).
   */
  const silent = async () => {
    calls++;
    return gone(404);
  };
  const deps = { ...armed(), consensus: true, fetch: silent };
  const track = trackOf(roosevelt);
  const first = await api.lookupChipGenre(track, deps);
  assert.equal(first, undefined, "a silent wire leaves no genre");
  const firstCalls = calls;
  assert.ok(
    firstCalls > 0,
    `the first opening really asks the ladder (${firstCalls} requests)`,
  );
  // 2.97.4 negatif kayıt yok: ne `:empty:` anahtarı ne dizin kaydı.
  assert.equal(
    emptyKeys().length,
    0,
    "no «produced nothing» record is written any more",
  );
  assert.equal(
    memory.has(consensus.PROVISIONAL_INDEX_KEY),
    false,
    "the temporary directory learns nothing about a silent opening",
  );
  assert.equal(memory.get(FOREIGN), "keep-me", "foreign keys are untouched");

  const second = await api.lookupChipGenre(track, deps);
  assert.equal(second, undefined);
  assert.ok(
    calls - firstCalls > 0,
    `the second opening must ask the ladder again (measured ${
      calls - firstCalls
    } requests)`,
  );

  // `force` kullanıcının «yeniden sor»u: merdiven yine koşar.
  const beforeForce = calls;
  const forced = await api.lookupChipGenre(track, { ...deps, force: true });
  assert.equal(forced, undefined);
  assert.ok(calls > beforeForce, "force always asks again");

  // 2.97.4: süresi dolacak bir kayıt yok — 15 dakika sonraki açılış da sorar.
  const before = calls;
  await api.lookupChipGenre(track, {
    ...deps,
    now: () => Date.now() + consensus.CONSENSUS_EMPTY_TTL_MS + 60e3,
  });
  assert.ok(
    calls > before,
    "an opening 16 minutes later asks the ladder again (nothing is remembered)",
  );
});

test("#4b başarılı giriş negatif kayıt bırakmaz (Roosevelt başlık korunur)", async () => {
  memory.clear();
  api.resetLookupState();
  const result = await api.lookupChipGenre(trackOf(roosevelt), {
    ...armed(),
    consensus: true,
    fetch: replay(roosevelt, { delays: { "api.deezer.com": 25 } }),
  });
  assert.ok(result?.genres?.length, "Roosevelt still resolves to a title");
  assert.equal(
    emptyKeys().length,
    0,
    "an opening that produced a genre leaves no negative record",
  );
});
