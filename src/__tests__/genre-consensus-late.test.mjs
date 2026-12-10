/**
 * 2.94 — GEÇ GELEN SAĞLAYICI kararı günceller; tek sağlayıcının ince türü
 * hiçbir zaman başlık olmaz.
 *
 * Canlı kusur (Jack, kurulu 2.93 `72d525a`, kareler
 * `qa/live-e2e/runs/2026-12-10-293/`): Roosevelt – Moving On soğuk açılışta
 * başlık «Ambient · iTunes etiketi», TÜR sütunu «Genel liste: Aphex Twin,
 * Grouper, Brian Eno…» oldu. Sıra canlıdaki gibiydi: iTunes 50 ms'de cevap
 * veriyor, Deezer saniyelerce, MusicBrainz daha da geç geliyor. 2.93 uzlaşıyı
 * 2,5 s'de KAPATIYORDU: o an tek ses vardı, karar «Ambient» oldu ve kayda
 * yazıldı; Deezer/MB cevapları geldiğinde kimse yeniden hesaplamadı.
 *
 * Bu dosya aynı canlı şekli (gecikmeler gerçek saniyeler) ürünün kendi
 * modülleriyle koşar ve şunları kanıtlar:
 *
 *   1. Ara karelerin HİÇBİRİNDE başlık «Ambient» değil (kareler gerçek
 *      `shelf.ts` DOM'unda okunur).
 *   2. Geç gelen cevap kararı yeniden hesaplar: son başlık «Electronic»,
 *      kaynak satırı kararın kendi sağlayıcıları («Deezer + MusicBrainz»).
 *   3. Deezer hiç gelmese bile başlık «Ambient» olmaz: karar yoksa satır en
 *      geniş GÜVENLİ kovaya («Electronic») düşer; o da yoksa satır iskelet
 *      kalır ve tek sağlayıcılı kayıt KARAR olarak yazılmaz.
 *   4. TÜR sütununun temsilcileri ambient sayfasından gelmez: Aphex Twin /
 *      Brian Eno / Grouper yok.
 *
 * Taban (72d525a): `consensusLookup` 2,5 s'de tek sesle kapanır, tek
 * sağlayıcılı kararı kaydeder ve `widestSafeGenre` yoktur — test KIRMIZI.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadShelf, shelfDom, shelfModel } from "./shelf-harness.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.WTG_SRC
  ? path.resolve(process.env.WTG_SRC)
  : path.resolve(here, "../..");

/* --- yalnız host primitifleri; karar ürünün kendi kodu --------------------- */
const memory = new Map();
const storage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: (key) => memory.delete(key),
  clear: () => memory.clear(),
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
   export { fetchGenreInfo } from "./src/sources/genre-info.ts";
   export { savedTrackGenre, rememberTrackGenre, resetLookupState, sourceBadge, camelize } from "./src/utils.ts";`,
);
const consensus = await loadEntry(
  `export * from "./src/sources/genre-consensus.ts";`,
);
const { createShelf } = await loadShelf();

const fixtures = path.resolve(here, "fixtures/consensus");
const fixture = (name) =>
  JSON.parse(fs.readFileSync(path.join(fixtures, `${name}.json`), "utf8"));

const ok = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => null },
  json: async () => body,
});
const gone = (status = 503) => ok({}, status);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A wait the caller's abort really cuts — the live client cut its reads too. */
function abortable(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("aborted"));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener?.(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new Error("aborted"));
      },
      { once: true },
    );
  });
}

/**
 * Canlı yanıtlar; `delays` *kimin ne zaman* cevap verdiğini değiştirir.
 * Gecikme sağlayıcının İLK cevabına uygulanır: canlıda yavaş olan şey
 * bağlantının kendisi, ardışık her okuma değil (MusicBrainz üç okuma yapar).
 * `silent` bir sağlayıcıyı tamamen susturur (canlıda olan şey: hiç gelmiyor).
 * `init.signal` DİNLENİR: canlı kusurun tam şekli, cevabın yarıda kesilmesiydi
 * (2.93 uzlaşıyı 2,5 s'de kapatıyordu ve Deezer/MB o an hâlâ yoldaydı).
 */
function replay(record, delays = {}, silent = []) {
  const delayed = new Set();
  return async (url, init) => {
    const parsed = new URL(url);
    const host = parsed.hostname;
    if (silent.includes(host)) return gone(503);
    const wait = delayed.has(host) ? 0 : (delays[host] ?? 0);
    delayed.add(host);
    if (wait) await abortable(wait, init?.signal);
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

function trackOf(record, overrides = {}) {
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
}

const armed = () => {
  api.resetLookupState?.();
  return { storage, now: () => Date.now() };
};

const roosevelt = fixture("roosevelt-moving-on");

/** Canlı gecikme profilleri: iTunes hızlı, Deezer saniyeler, MB daha geç. */
const LIVE_ORDER = {
  "itunes.apple.com": 50,
  "api.deezer.com": 3000,
  "musicbrainz.org": 5000,
};

/* --- kare okuyucu: gerçek shelf DOM'u ------------------------------------- */
const BADGE_LANG = "tr";

async function drawFrame(t, chips) {
  const dom = shelfDom(t);
  const shelf = createShelf(() => dom.storage);
  shelf.show(true);
  shelf.setModel(
    shelfModel(
      "spotify:track:" + "B".repeat(22),
      chips.map(({ name, result }) => ({
        name,
        label: api.camelize(name),
        source: api.sourceBadge(result, BADGE_LANG).text,
      })),
      { lang: BADGE_LANG },
    ),
  );
  shelf.select(chips[0].name);
  return {
    title: shelf.root.find("wtg-shelf-title")?.textContent,
    why: shelf.root.find("wtg-shelf-why")?.textContent,
    chips: chips.map(({ name }) => name),
  };
}

/** Bir sonucun ekrana geldiği kare: çipler kendi sağlayıcılarıyla. */
const chipsOf = (track, deps, result) =>
  result
    ? api.provenanceChips(api.artistChips(track, result, deps), result)
    : [];

/* ------------------------------------------------------------------ */
/* 1. Geç gelen sağlayıcı: karar kapanmaz, ara kare Ambient değil      */
/* ------------------------------------------------------------------ */

test("iTunes 50 ms, Deezer 3 s, MB 5 s: ara karelerde «Ambient» başlık YOK, son başlık Electronic", async (t) => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  const deps = { ...armed(), fetch: replay(roosevelt, LIVE_ORDER) };
  const painted = [];
  const final = await api.lookupChipGenre(
    track,
    { ...deps, consensus: true },
    {
      // Ürünün `paint()` çağrısı: her ara karar bir kare.
      onProvisional: (partial) => painted.push(partial),
    },
  );
  assert.ok(final, "the row must answer at all");

  // (a) Ara kararların hiçbiri tek sağlayıcının ince türünü başlık yapmaz.
  const titles = [final, ...painted].map((result) => result.genres[0]);
  assert.ok(
    titles.length >= 2,
    `the row must repaint as answers land: ${titles}`,
  );
  for (const title of titles)
    assert.notEqual(
      title,
      "Ambient",
      `no frame may be titled Ambient: ${titles}`,
    );

  // (b) Son başlık kararın kendisi: iki sağlayıcı, tutarlı kaynak satırı.
  assert.equal(final.genres[0], "Electronic", final.genres.join(", "));
  assert.equal(api.sourceBadge(final, BADGE_LANG).text, "Deezer + MusicBrainz");
  assert.equal(
    final.provisional,
    undefined,
    "the settled row is not provisional",
  );

  // Kareler gerçek DOM'da: başlık ve kaynak satırı ürünün çizimi.
  for (const result of [...painted, final]) {
    const chips = chipsOf(track, deps, result);
    const frame = chips.length
      ? await drawFrame(t, chips)
      : { title: undefined };
    assert.notEqual(frame.title, "Ambient", `frame title: ${frame.title}`);
  }
  const last = await drawFrame(t, chipsOf(track, deps, final));
  assert.equal(last.title, "Electronic");
  assert.equal(last.why, "Deezer + MusicBrainz etiketi");
});

test("geç gelen Deezer/MB kararı değiştirir: ara kare «Electronic», son karar iki sağlayıcı", async () => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  const deps = { ...armed(), fetch: replay(roosevelt, LIVE_ORDER) };
  const painted = [];
  const final = await api.lookupChipGenre(
    track,
    { ...deps, consensus: true },
    { onProvisional: (partial) => painted.push(partial) },
  );
  // Deezer 3 s'de gelir; MB gelmeden önce satır güvenli kovaya düşer ve bu
  // bir KARAR değildir (kayda yazılmaz), sonra MB ile karar tamamlanır.
  const wide = painted.find((result) => result.genres[0] === "Electronic");
  assert.ok(
    wide,
    `a safe frame must appear before the vote settles: ${painted.map((p) => p.genres[0])}`,
  );
  assert.equal(wide.provisional, true, "drawn before the vote settled");
  assert.equal(final.provisional, undefined);
  assert.deepEqual(final.corroboratedBy, ["MusicBrainz"]);
});

/* ------------------------------------------------------------------ */
/* 2. Deezer HİÇ gelmez: başlık yine «Ambient» olamaz                  */
/* ------------------------------------------------------------------ */

test("Deezer hiç gelmez: başlık yine «Ambient» değil — güvenli kova ya da hiç", async () => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  const deps = {
    ...armed(),
    fetch: replay(roosevelt, LIVE_ORDER, ["api.deezer.com"]),
  };
  const painted = [];
  const final = await api.lookupChipGenre(
    track,
    { ...deps, consensus: true },
    { onProvisional: (partial) => painted.push(partial) },
  );
  const titles = [final, ...painted]
    .filter(Boolean)
    .map((result) => result.genres[0]);
  assert.ok(titles.length >= 1, "the row must answer on the safe bucket");
  assert.ok(
    !titles.includes("Ambient"),
    `no frame may be titled Ambient: ${titles.join(", ")}`,
  );
  // MB sanatçı etiketi «synth-pop» der: aile Electronic'tir, geniş güvenli kova.
  assert.equal(final.genres[0], "Electronic", final.genres.join(", "));
  assert.equal(api.sourceBadge(final, BADGE_LANG).text, "MusicBrainz");
  // Tek sağlayıcılı bir satır KARAR olarak saklanmaz.
  assert.equal(
    consensus.readConsensusDecision(
      storage,
      track.artist,
      track.title,
      Date.now(),
    ),
    undefined,
    "a provisional row is not a decision record",
  );
});

test("yalnız iTunes cevap verirse satır iskelette kalır ve karar yazılmaz", async () => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  const deps = {
    ...armed(),
    fetch: replay(roosevelt, { "itunes.apple.com": 50 }, [
      "api.deezer.com",
      "musicbrainz.org",
    ]),
  };
  const painted = [];
  const final = await api.lookupChipGenre(
    track,
    { ...deps, consensus: true },
    { onProvisional: (partial) => painted.push(partial) },
  );
  // Güvenli geniş kova yok: «Ambient» başlık olmaz, satır hiçbir şey iddia etmez.
  assert.equal(final, undefined, final?.genres?.join(", "));
  assert.deepEqual(painted, [], "no frame may be drawn from one provider");
  assert.equal(
    consensus.readConsensusDecision(
      storage,
      track.artist,
      track.title,
      Date.now(),
    ),
    undefined,
    "one provider's fine name is a chip, never a stored decision",
  );
  // Aynı tek ses, geniş bir raf söylerse satır o rafa düşer (güvenli kova).
  const wide = consensus.widestSafeGenre([
    { provider: "Apple Music", scope: "track", genres: ["Hip-Hop/Rap"] },
  ]);
  assert.equal(wide.title, "Hip-Hop/Rap");
  assert.equal(wide.settled, false);
  assert.equal(
    consensus.widestSafeGenre([
      { provider: "Apple Music", scope: "track", genres: ["Ambient"] },
    ]),
    undefined,
    "«Ambient» is a fine family: never the fallback",
  );
});

/* ------------------------------------------------------------------ */
/* 3. TÜR sütunu: temsilciler ambient sayfasından gelmez               */
/* ------------------------------------------------------------------ */

const AMBIENT_ARTISTS = ["Aphex Twin", "Brian Eno", "Grouper"];
/** Jack'in canlı tablosundaki DOĞRU liste (Roosevelt 2. açılış, Deezer+MB). */
const FAMILY_ARTISTS = ["Miami Horror", "Poolside", "Satin Jackets"];

/**
 * Canlı mirror şekli (`qa/dna-289`): kovanın kendi sayfası YOK
 * (`api/electronic.json` → 404), ince sayfalar var. Kusur sayfası `ambient`,
 * doğru aile sayfası `synth-pop`.
 */
function mirrorStub(calls) {
  const pages = {
    ambient: {
      description: "Ambient is a genre of music.",
      topArtists: AMBIENT_ARTISTS,
      relatedGenres: ["Drone", "Sound Art", "Compositional Ambient"],
    },
    "synth-pop": {
      description: "Synth-pop is a genre of popular music.",
      topArtists: FAMILY_ARTISTS,
      relatedGenres: ["Nu-Disco", "Downtempo", "New Wave"],
    },
  };
  return async (address) => {
    const url = new URL(String(address));
    calls.push(url.hostname + url.pathname);
    if (url.hostname !== "lucasoe.github.io") return gone(404);
    const slug = /\/api\/([\w-]+)\.json$/.exec(url.pathname)?.[1];
    const page = slug ? pages[slug] : undefined;
    if (!page) return gone(404);
    return ok({
      pageProps: {
        genresAdvancedInfo: { description: page.description },
        topArtists: page.topArtists.map((name) => ({ name })),
        relatedGenres: page.relatedGenres.map((genre) => ({ genre })),
      },
    });
  };
}

test("TÜR sütunu: seed ambient sayfasını açmaz, Aphex Twin/Brian Eno/Grouper yok", async () => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  const deps = { ...armed(), fetch: replay(roosevelt, LIVE_ORDER) };
  const final = await api.lookupChipGenre(track, { ...deps, consensus: true });
  const seed = api.seedGenreNames(
    api
      .provenanceChips(api.artistChips(track, final, deps, Date.now()), final)
      .map(({ name, result }) => ({ name, source: result.source })),
    final,
  );
  assert.ok(!seed.includes("Ambient"), seed.join(", "));
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = mirrorStub(calls);
  try {
    memory.clear();
    const info = await api.fetchGenreInfo(final.genres[0], "tr", {
      interactive: true,
      seedGenres: seed,
      seedArtist: track.artist,
      seedArtistId: track.artistId,
      seedNeighbours: [],
    });
    const finePages = info?.diagnostics?.finePages ?? [];
    assert.ok(
      !finePages.includes("ambient"),
      `the column must not build on the ambient page: ${finePages.join(", ")}`,
    );
    const artists = (info?.artists ?? []).map((row) => row.name);
    assert.deepEqual(
      artists.filter((name) => AMBIENT_ARTISTS.includes(name)),
      [],
      `representatives: ${artists.join(", ")}`,
    );
    assert.ok(
      !calls.some((call) => call.endsWith("/api/ambient.json")),
      calls.join(", "),
    );

    // Negatif kontrol: AYNI stub, kararın reddettiği seed («Ambient» dahil) ile
    // canlı belirtiyi üretir — yani test yeşil değil, sadece doğru satır yeşil.
    memory.clear();
    const broken = await api.fetchGenreInfo(final.genres[0], "tr", {
      interactive: true,
      seedGenres: [...final.genres],
      seedArtist: track.artist,
      seedArtistId: track.artistId,
      seedNeighbours: [],
    });
    assert.ok(
      (broken?.diagnostics?.finePages ?? []).includes("ambient"),
      "the old seed must reach the ambient page in this stub",
    );
    assert.ok(
      (broken?.artists ?? []).some((row) => AMBIENT_ARTISTS.includes(row.name)),
      "the old seed must reproduce the live representative list",
    );
  } finally {
    globalThis.fetch = previous;
  }
});
