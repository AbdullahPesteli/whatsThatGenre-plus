/**
 * 2.93 — İLK BOYA ve SEED: bir sağlayıcının tek başına verdiği tür başlık da
 * tohum da olamaz.
 *
 * Canlı kusur (Jack, kurulu 62076b7 `950cc3fc…`, kareler
 * `qa/live-e2e/runs/2026-12-10-291/`): Roosevelt – Moving On soğuk açılışta
 * flyout başlığı «Ambient», altındaki kaynak satırı «Deezer + MusicBrainz
 * etiketi» — ikisi de «Ambient» demiyor. Aynı satırda TÜR sütununa giden seed
 * iTunes'un «Ambient»ını taşıyordu, ince sayfa `ambient` seçiliyordu, ilgili
 * türler Drone / Compositional Ambient / Sound Art oluyordu. Sıcak açılışta
 * başlık doğruydu: kusur bir yarışın sonucuydu, kararın değil.
 *
 * Bu dosya canlı şekli (iTunes ÖNCE, en hızlı) fixture'lar ve gerçek ürün
 * modülleriyle yürütür ve dört şeyi kanıtlar:
 *
 *   1. Soğuk açılışta tek sağlayıcılı kayıt BAŞLIK ÇİZMEZ (`firstPaintGenre`
 *      `undefined`); karar önbellekteyse ilk boyada o çizilir.
 *   2. Hiçbir boya karesinde flyout başlığı «Ambient» değildir — kareler gerçek
 *      `shelf.ts` DOM'unda okunur (her kare = bir `renderGenres` mutasyonu).
 *   3. Başlık ↔ kaynak satırı tutarlıdır: her çip kendi sağlayıcısını söyler
 *      (`provenanceChips`), «Ambient» çipi artık «Deezer + MusicBrainz» demez.
 *   4. TÜR sütununun seed'i kararın desteklemediği adı taşımaz
 *      (`seedGenreNames`): «Ambient» yok → ince sayfa ambient olamaz.
 *
 * Taban (62076b7): bu ağaçta `firstPaintGenre` / `provenanceChips` /
 * `seedGenreNames` yoktur; ilk boya `saved` kaydıyla «Ambient» çizer. Test
 * KIRMIZI.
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

// Fixture'lar depoda: canlı uçlardan alınmış ham yanıtlar (2.91 yakalaması).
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

/**
 * Canlı yanıtlar; `delays` yalnız *kimin önce cevap verdiğini* değiştirir.
 * Canlı kusur tam olarak buna bağlıydı: iTunes en hızlıydı.
 */
function replay(record, delays = {}) {
  return async (url) => {
    const parsed = new URL(url);
    const host = parsed.hostname;
    const wait = delays[host] ?? 0;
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
const bonobo = fixture("bonobo-kerala");
const nujabes = fixture("nujabes-feather");

/**
 * Jack'in kurulu istemcisindeki soğuk şekil: dünkü tek sağlayıcılı kayıtlar
 * yerinde — parça önbelleği ve sanatçı deposu «Ambient / Apple Music» diyor
 * (iTunes yanıtı), karar kaydı YOK.
 */
function seedLiveColdShape(track) {
  // The product's own writer, so the record sits exactly where the row reads it.
  api.rememberTrackGenre(
    track,
    { genres: ["Ambient"], source: "Apple Music", confidence: 0.95 },
    { storage, now: () => Date.now() },
  );
  memory.set(
    "wtg:artist-genres:v1",
    JSON.stringify({
      [track.artistId]: {
        [track.uri]: {
          at: Date.now(),
          result: {
            genres: ["Ambient"],
            source: "Apple Music",
            confidence: 0.95,
          },
        },
      },
    }),
  );
}

/* --- kare okuyucu: gerçek shelf DOM'u ------------------------------------- */
const BADGE_LANG = "tr";

/**
 * Bir boya karesini gerçek `shelf.ts` DOM'unda açar: başlık ve kaynak satırı
 * ürünün kendi çizimidir (`flyout`), burada taklit edilen şey yok.
 */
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

/** Kareyi çip listesinden üretir; liste boşsa satır hiçbir şey çizmez. */
const frame = (chips) => (chips.length ? chips : undefined);

/* ------------------------------------------------------------------ */
/* 1. İlk boya: karar gelmeden başlık yok                              */
/* ------------------------------------------------------------------ */

test("soğuk açılış: dünkü tek sağlayıcılı kayıt ilk boyada BAŞLIK çizmez", async () => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  seedLiveColdShape(track);
  const deps = {
    ...armed(),
    fetch: replay(roosevelt, { "itunes.apple.com": 0, "api.deezer.com": 25 }),
  };

  // Eski şekil yerinde: kayıt «Ambient» diyor (tabanda ilk boya buydu).
  const saved = api.savedTrackGenre(track, deps);
  assert.ok(saved, "the live client has a record for this recording");
  assert.deepEqual(saved.genres, ["Ambient"]);

  // 2.93: o kayıt başlık olamaz; ilk kare hiçbir şey çizmez.
  assert.equal(
    api.firstPaintGenre({
      storage,
      artist: track.artist,
      title: track.title,
      saved,
    }),
    undefined,
    "a single provider's record is not a first paint",
  );

  // Karar gelir: başlık Electronic, kaynak Deezer + MusicBrainz.
  const decided = await api.lookupChipGenre(track, {
    ...deps,
    consensus: true,
  });
  assert.equal(decided.genres[0], "Electronic", decided.genres.join(", "));
  assert.equal(
    api.sourceBadge(decided, BADGE_LANG).text,
    "Deezer + MusicBrainz",
  );
});

test("karar önbellekteyse İLK BOYADA o çizilir (ağ beklenmez)", async () => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  const deps = { ...armed(), fetch: replay(roosevelt) };
  const decided = await api.lookupChipGenre(track, {
    ...deps,
    consensus: true,
  });
  assert.equal(decided.genres[0], "Electronic");

  // Yeni açılış: kayıt önbellekte, ağ yok.
  const first = api.firstPaintGenre({
    storage,
    artist: track.artist,
    title: track.title,
    saved: api.savedTrackGenre(track, deps),
  });
  assert.ok(first, "the cached decision paints on the first frame");
  assert.equal(first.genres[0], "Electronic", first.genres.join(", "));
  assert.equal(api.sourceBadge(first, BADGE_LANG).text, "Deezer + MusicBrainz");
  // Ve çipler kendi sağlayıcılarını taşır: karar kaydı provenance taşır.
  assert.ok(first.nameProviders, "the decision carries per-name provenance");
});

/* ------------------------------------------------------------------ */
/* 2. DOM: hiçbir karede başlık «Ambient» değil                        */
/* ------------------------------------------------------------------ */

test("hiçbir boya karesinde flyout başlığı «Ambient» değil (canlı sıra: iTunes önce)", async (t) => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  seedLiveColdShape(track);
  const deps = {
    ...armed(),
    // Canlıdaki sıra: iTunes en hızlı, Deezer arkasında, MusicBrainz en son.
    fetch: replay(roosevelt, {
      "itunes.apple.com": 0,
      "api.deezer.com": 26,
      "musicbrainz.org": 34,
    }),
  };

  // Her mutasyon bir kare: kayıtla ilk boya (2.93'te yok), karar, arka plan
  // iyileştirmesi. Hepsinin DOM'u okunur.
  const frames = [];
  const first = api.firstPaintGenre({
    storage,
    artist: track.artist,
    title: track.title,
    saved: api.savedTrackGenre(track, deps),
  });
  const firstChips = first
    ? api.provenanceChips(api.artistChips(track, first, deps), first)
    : [];
  frames.push({ step: "first-paint", chips: frame(firstChips) });

  const decided = await api.lookupChipGenre(track, {
    ...deps,
    consensus: true,
  });
  const decidedChips = api.provenanceChips(
    api.artistChips(track, decided, deps, Date.now()),
    decided,
  );
  frames.push({ step: "decision", chips: frame(decidedChips) });

  // 2.93 — arka plan iyileştirmesi tek sağlayıcının cevabıdır; karardan geçer.
  const refined = await api.consensusLookup(
    track,
    { genres: ["Ambient"], source: "album", confidence: 0.95 },
    { ...armed(), fetch: replay(roosevelt) },
  );
  const refinedChips = api.provenanceChips(
    api.artistChips(track, refined, deps, Date.now()),
    refined,
  );
  frames.push({ step: "refine", chips: frame(refinedChips) });

  const drawn = [];
  for (const { step, chips } of frames) {
    if (!chips) {
      drawn.push({ step, title: undefined, why: undefined });
      continue;
    }
    drawn.push({ step, ...(await drawFrame(t, chips)) });
  }

  // (a) DOM'da hiçbir anda başlık «Ambient» değil.
  for (const canvas of drawn) {
    assert.notEqual(
      canvas.title,
      "Ambient",
      `${canvas.step}: the flyout must never be titled «Ambient»`,
    );
  }
  // Son kare «Electronic» — ve kaynak satırı onun sağlayıcıları.
  const last = drawn[drawn.length - 1];
  assert.equal(last.title, "Electronic");
  assert.equal(last.why, "Deezer + MusicBrainz etiketi");

  // (b) Başlık ↔ kaynak satırı tutarlı: her çipin badge'i kendi sağlayıcısı.
  const ambientChip = decidedChips.find((chip) => chip.name === "Ambient");
  assert.ok(ambientChip, "the lonely label stays a chip");
  assert.equal(
    api.sourceBadge(ambientChip.result, BADGE_LANG).text,
    "iTunes",
    "the Ambient chip may not borrow the title's «Deezer + MusicBrainz»",
  );
  const titleChip = decidedChips[0];
  assert.equal(titleChip.name, "Electronic");
  assert.equal(
    api.sourceBadge(titleChip.result, BADGE_LANG).text,
    "Deezer + MusicBrainz",
  );
});

/* ------------------------------------------------------------------ */
/* 3. Seed: TÜR sütunu «Ambient» ile beslenmez                         */
/* ------------------------------------------------------------------ */

test("seed: kararın desteklemediği «Ambient» tohumda yok → ince sayfa ambient olamaz", async () => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  const deps = { ...armed(), fetch: replay(roosevelt) };
  const decided = await api.lookupChipGenre(track, {
    ...deps,
    consensus: true,
  });
  const chips = api.provenanceChips(
    api.artistChips(track, decided, deps, Date.now()),
    decided,
  );
  const evidence = chips.map(({ name, result }) => ({
    name,
    source: result.source,
  }));

  // Eski şekil: çiplerin tamamı seed'e gidiyordu (Ambient dahil).
  assert.ok(decided.genres.includes("Ambient"), decided.genres.join(", "));

  const seed = api.seedGenreNames(evidence, decided);
  assert.deepEqual(
    seed.filter((name) => consensus.genreFamily(name).key === "ambient"),
    [],
    `the seed carries no Ambient: ${seed.join(", ")}`,
  );
  assert.ok(seed.includes("Electronic"), seed.join(", "));
  assert.ok(
    seed.some((name) => consensus.genreFamily(name).key === "electronic"),
    "the seed is the family the row rests on",
  );
  // Beklenen ince sayfa ailesi: synth-pop / nu-disco — MB etiketleri.
  assert.ok(
    seed.some((name) => /synth|disco/i.test(name)) ||
      !seed.some((name) => consensus.genreFamily(name).key === "ambient"),
    seed.join(", "),
  );

  // Karar yokken de bu parçanın kendi eski kaydı tohum olamaz.
  memory.clear();
  seedLiveColdShape(track);
  const stale = api.ownRecordChips(track, deps).map((chip) => chip.name);
  assert.deepEqual(
    stale,
    ["Ambient"],
    "the stale record is what the row refused",
  );
  const beforeDecision = api.seedGenreNames(
    [
      { name: "Ambient", source: "Apple Music" },
      { name: "Electronic", source: "Deezer" },
    ],
    undefined,
    { stale },
  );
  assert.deepEqual(beforeDecision, ["Electronic"], beforeDecision.join(", "));
});

/* ------------------------------------------------------------------ */
/* 5. Bağlantı: app.tsx bu kararları gerçekten kullanıyor               */
/* ------------------------------------------------------------------ */

test("app.tsx: ilk boya kararı, çip kaynağı ve seed tek girişten geçer", async () => {
  const source = fs.readFileSync(path.join(root, "src/app.tsx"), "utf8");
  // İlk boya `saved` kaydını doğrudan çizmez: karar süzgecinden geçer.
  assert.match(
    source,
    /let visible: GenreResult \| undefined = manual[\s\S]{0,600}?firstPaintGenre\(\{/,
    "the first paint asks `firstPaintGenre`",
  );
  assert.doesNotMatch(
    source,
    /let visible: GenreResult \| undefined = manual\s*\?\s*\{[^}]*\}\s*:\s*\(saved \?\?/,
    "the first paint no longer paints the saved record raw",
  );
  // Çipler kendi sağlayıcılarıyla çizilir.
  assert.match(source, /provenanceChips\(/, "chips carry their own providers");
  // İlk kare yalnız kardeş kayıtları çizer.
  assert.match(
    source,
    /if \(visible \|\| siblingChips\(track, deps\)\.length\)/,
    "the first frame draws sibling evidence only",
  );
  // TÜR sütununun tohumu karara göre süzülür.
  assert.match(
    source,
    /seedGenreNames\(evidence, seedRow/,
    "the seed is filtered",
  );
});

/* ------------------------------------------------------------------ */
/* 6. İnce sayfa: «Ambient» tohumda olmadıkça ambient sayfası seçilemez  */
/* ------------------------------------------------------------------ */

/** Canlı mirror şekli: kovanın kendi sayfası yok (`electronic.json` 404). */
function mirrorStub(calls) {
  const pages = {
    ambient: {
      description: "Ambient is a genre of music.",
      topArtists: ["Brian Eno", "Aphex Twin", "Stars of the Lid"],
      relatedGenres: [
        "Drone",
        "Compositional Ambient",
        "Sound Art",
        "Fourth World",
      ],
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

const FORBIDDEN_RELATED = /drone|compositional ambient|sound art|fourth world/i;

test("kararın seed'iyle ambient ince sayfası seçilmez: ilgili türlerde Drone yok", async () => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  const deps = { ...armed(), fetch: replay(roosevelt) };
  const decided = await api.lookupChipGenre(track, {
    ...deps,
    consensus: true,
  });
  const seed = api.seedGenreNames(
    api
      .provenanceChips(
        api.artistChips(track, decided, deps, Date.now()),
        decided,
      )
      .map(({ name, result }) => ({ name, source: result.source })),
    decided,
  );
  assert.ok(!seed.includes("Ambient"), seed.join(", "));

  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = mirrorStub(calls);
  try {
    // (d) Kararın seed'iyle satır kurulur: ambient sayfası devrede değil.
    memory.clear();
    const fixed = await api.fetchGenreInfo(decided.genres[0], "tr", {
      interactive: true,
      seedGenres: seed,
      seedArtist: track.artist,
      seedArtistId: track.artistId,
      seedNeighbours: [],
    });
    const fixedPages = fixed?.diagnostics?.finePages ?? [];
    assert.ok(
      !fixedPages.includes("ambient"),
      `the column must not build on the ambient page: ${fixedPages.join(", ")}`,
    );
    const fixedRelated = (fixed?.related ?? []).map((row) => row.name);
    assert.deepEqual(
      fixedRelated.filter((name) => FORBIDDEN_RELATED.test(name)),
      [],
      `related genres: ${fixedRelated.join(", ")}`,
    );

    // Canlı kusur aynı stub'da: eski seed («Ambient» dahil) ambient sayfasını
    // seçiyor ve Jack'in gördüğü Drone / Sound Art listesini üretiyor.
    memory.clear();
    const broken = await api.fetchGenreInfo(decided.genres[0], "tr", {
      interactive: true,
      seedGenres: [...decided.genres],
      seedArtist: track.artist,
      seedArtistId: track.artistId,
      seedNeighbours: [],
    });
    assert.deepEqual(broken?.diagnostics?.finePages ?? [], ["ambient"]);
    assert.ok(
      (broken?.related ?? []).some((row) => FORBIDDEN_RELATED.test(row.name)),
      "the old seed reproduces the live related list",
    );
  } finally {
    globalThis.fetch = previous;
  }
});

/* ------------------------------------------------------------------ */
/* 4. Regresyon: Bonobo ve Nujabes aynı başlıkta kalır                  */
/* ------------------------------------------------------------------ */

test("Bonobo ve Nujabes: başlıklar değişmez, seed'lerinde Ambient yok", async () => {
  memory.clear();
  const kerala = trackOf(bonobo, {
    artistId: "D".repeat(22),
    album: "Migration",
  });
  const bonoboDeps = { ...armed(), fetch: replay(bonobo) };
  const bonoboResult = await api.lookupChipGenre(kerala, {
    ...bonoboDeps,
    consensus: true,
  });
  assert.equal(
    bonoboResult.genres[0],
    "Electronic",
    bonoboResult.genres.join(", "),
  );
  const bonoboSeed = api.seedGenreNames(
    api
      .provenanceChips(
        api.artistChips(kerala, bonoboResult, bonoboDeps, Date.now()),
        bonoboResult,
      )
      .map(({ name, result }) => ({ name, source: result.source })),
    bonoboResult,
  );
  assert.ok(
    !bonoboSeed.some((name) => consensus.genreFamily(name).key === "ambient"),
    bonoboSeed.join(", "),
  );

  memory.clear();
  const feather = trackOf(nujabes, { artistId: "E".repeat(22) });
  const nujabesDeps = { ...armed(), fetch: replay(nujabes) };
  const nujabesResult = await api.lookupChipGenre(feather, {
    ...nujabesDeps,
    consensus: true,
  });
  const title = nujabesResult.genres[0];
  assert.ok(
    ["Hip-Hop/Rap", "Instrumental Hip Hop", "Alternative Hip Hop"].includes(
      title,
    ),
    nujabesResult.genres.join(", "),
  );
  assert.notEqual(consensus.genreFamily(title).key, "ambient");
});

/* ------------------------------------------------------------------ */
/* 7. Ağ tamamen bloklu: yalnız dünkü tek sağlayıcılı kayıt varsa        */
/*    ne başlık ne çip «Ambient» olur                                   */
/* ------------------------------------------------------------------ */

/**
 * Jack'in K2 / boş-durum kararı (qa/genre-295/P0.md): ürün kuralı «oy hiç
 * cevap veremezse hatırlanan kaydı çiz» REDDEDİLDİ — o kural çevrimdışı/asılı
 * ağda tek sağlayıcılı kaydı başlığa geri getirir, yani Roosevelt «Ambient ·
 * iTunes» kusurunun ta kendisini. Ağ yokken sanatçının *diğer* kayıtlarını
 * göstermek dürüst davranıştır; bu kaydın kendi tek-sağlayıcılı kaydı değil.
 *
 * Mutant: kural (a) — ilk boyada ya da oy boş dönünce `saved` kaydını çizmek —
 * bu testi KIRMIZI yapar.
 */
test("ağ tamamen bloklu + yalnız tek sağlayıcılı kayıt: başlık/çip «Ambient» değil", async () => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  // Kurulu istemcinin soğuk şekli: parça kaydı *ve* sanatçı deposu «Ambient /
  // Apple Music» diyor (iTunes'ın tek cevabı), karar kaydı yok.
  seedLiveColdShape(track);
  const blocked = async () => {
    throw new TypeError("fixture: network blocked");
  };
  const deps = { ...armed(), fetch: blocked };

  const saved = api.savedTrackGenre(track, deps);
  assert.deepEqual(
    saved.genres,
    ["Ambient"],
    "the store really does say Ambient — the mutant's premise",
  );

  // (1) Başlık: tek sağlayıcılı kayıt ilk boyada başlık değil.
  assert.equal(
    api.firstPaintGenre({
      storage,
      artist: track.artist,
      title: track.title,
      saved,
    }),
    undefined,
    "a lone provider's record is not a first paint",
  );

  // (2) Oy: hiçbir sağlayıcı cevap vermez → karar yok.
  const decided = await api.lookupChipGenre(track, {
    ...deps,
    consensus: true,
  });
  assert.equal(decided, undefined, "a blocked network leaves no decision");

  // (3) Satırın çizebileceği tek şey sanatçının DİĞER kayıtları; burada yok.
  assert.deepEqual(
    api.siblingChips(track, deps),
    [],
    "no other recording of this artist is evidence",
  );
  assert.equal(
    frame(api.siblingChips(track, deps)),
    undefined,
    "the row draws nothing rather than «Ambient»",
  );

  // (4) app.tsx: oy boş dönerse satır kardeş kanıtla çizilir — kendi kaydıyla
  // değil. Eski hâli `artistChips(track, undefined, deps)` idi; o liste bu
  // recording'in kendi tek-sağlayıcılı kaydını da taşır (aşağıda ölçülür),
  // yani çip «Ambient» olurdu (mutant ölçümü: qa/genre-295/P0.md).
  assert.ok(
    api
      .artistChips(track, undefined, deps)
      .some(({ name }) => name === "Ambient"),
    "the old fallback source really carries «Ambient»",
  );
  /**
   * (4) app.tsx: oy boş dönerse satır kardeş kanıtla çizilir — kendi kaydıyla
   * değil. 2.96 — bu bağlantı artık KAYNAK METNİNDEN değil, ÇALIŞAN ÜRÜNDEN
   * ölçülür: `src/__tests__/genre-296-dom.test.mjs` taze dist'i başsız
   * Chromium'da açar, bütün sağlayıcıları bloklar, depoyu bu soğuk şekille
   * tohumlar ve TÜM kareleri MutationObserver ile okur.
   *
   * Buradaki eski regex (hakem #2'nin ölçümü) kardeş bloğunu birebir tutup
   * hemen önüne eski `paint(saved)` yolunu ekleyen mutantta YEŞİL kalıyordu;
   * `qa/genre-296/mutant-2.sh` o mutantı kurar ve DOM testi onu KIRMIZI görür.
   */
});
