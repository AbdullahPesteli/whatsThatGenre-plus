/**
 * 2.91 — «Roosevelt = Ambient» : başlık türü sağlayıcı uzlaşısıdır, yarış değil.
 *
 * Canlı kusur (Jack, 2.90.0 `7854c35`): TÜR satırı aynı parça için açılıştan
 * açılışa «Electronic · Deezer etiketi», «Downtempo · MusicBrainz etiketi»,
 * «Ambient · iTunes etiketi» diyordu. iTunes Search gerçekten
 * `Roosevelt | Moving On | Ambient` döndürüyor — aynı kaydın *ilk* kaydı için;
 * aynı aramada aynı kaydın «Electronic» kaydı da var
 * (`qa/genre-291/fixtures/roosevelt-moving-on.json`, 2026-12-10 canlı yakalama).
 *
 * Bu dosya iki şeyi kanıtlar:
 *
 *   1. Soğuk önbellekten aynı parça 6 farklı gecikme permütasyonuyla çözülünce
 *      başlık AYNI. Tabanda (7854c35) başlık «Ambient»tir: test KIRMIZI.
 *   2. Tek sağlayıcının tek başına verdiği etiket başlık olamaz; çipler arasında
 *      kalır. «Deezer + MusicBrainz» iki sağlayıcıdır, «iTunes» tek.
 *
 * Fixture'lar uydurulmuş şema değil: `qa/genre-291/yakala.mjs` ile canlı
 * uçlardan (iTunes Search, Deezer /search + /track + /album, MusicBrainz
 * artist araması + gövdesi) alınmış ham yanıtlar; alan adları birebir aynı.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const memory = new Map();
const storage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: (key) => memory.delete(key),
};
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: storage,
});

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.WTG_SRC
  ? path.resolve(process.env.WTG_SRC)
  : path.resolve(here, "../..");
const load = async (entry) => {
  const { outputFiles } = await build({
    entryPoints: [path.join(root, entry)],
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
/** The chip path plus the cache helpers it writes through (the row's own API). */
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
   export { savedTrackGenre, rememberTrackGenre, resetLookupState, sourceLabel } from "./src/utils.ts";`,
);
const consensus = await load("src/sources/genre-consensus.ts");

// Fixtures live in this repository, not in the tree under test: a born-red run
// loads 7854c35's `src/` with today's captured answers.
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
 * The captured answers, served by entry point. `delays` changes *when* each
 * provider answers — the variable the defect was a function of. Nothing about
 * the answers themselves changes between permutations.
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
      // Identity by Spotify URL is the 2.88 path; these captures were made by
      // name, so the relation is empty and the exact-name gate is what answers.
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

/** A Spotify-shaped playing track for a captured record. */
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

/** The ladder and the consensus pass must not share a process-local budget. */
const armed = () => {
  api.resetLookupState?.();
  return { storage, now: () => Date.now() };
};

const NAMES = (chips) => chips.map(({ name }) => name);

const roosevelt = fixture("roosevelt-moving-on");
const bonobo = fixture("bonobo-kerala");
const nujabes = fixture("nujabes-feather");

/* ------------------------------------------------------------------ */
/* The rule itself: a vote of providers, not a race                    */
/* ------------------------------------------------------------------ */

const ROOSEVELT_VOTES = [
  { provider: "Apple Music", scope: "track", genres: ["Ambient"] },
  { provider: "Deezer", scope: "track", genres: ["Electronic"] },
  { provider: "MusicBrainz", scope: "artist", genres: ["synth-pop"] },
];

test("Roosevelt: tek sağlayıcının «Ambient»ı başlık olamaz — iki sağlayıcı «Electronic» der", () => {
  const decision = consensus.consensusGenre(ROOSEVELT_VOTES);
  assert.equal(decision.title, "Electronic");
  assert.deepEqual(decision.sources, ["Deezer", "MusicBrainz"]);
  assert.equal(decision.support, 2);
  // The lonely label stays a chip: it is evidence, just not the title.
  assert.ok(decision.order.includes("Ambient"), decision.order.join(", "));
  assert.deepEqual(decision.order[0], "Electronic");
  assert.deepEqual(decision.minority, ["Ambient"]);
});

test("sağlayıcı yanıt sırası sonucu değiştirmez: 6 permütasyonda aynı başlık", () => {
  const titles = new Set();
  const sources = new Set();
  for (const permutation of [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ]) {
    const votes = permutation.map((at) => ROOSEVELT_VOTES[at]);
    const decision = consensus.consensusGenre(votes);
    titles.add(decision.title);
    sources.add(decision.sources.join(" + "));
  }
  assert.deepEqual([...titles], ["Electronic"]);
  assert.deepEqual([...sources], ["Deezer + MusicBrainz"]);
});

test("Ambient bir kayıt Ambient kalır: kural her Ambient'ı silmez", () => {
  const decision = consensus.consensusGenre([
    { provider: "Apple Music", scope: "track", genres: ["Ambient"] },
    { provider: "Deezer", scope: "track", genres: ["Ambient"] },
    { provider: "MusicBrainz", scope: "artist", genres: ["ambient", "drone"] },
  ]);
  assert.equal(decision.title, "Ambient");
  assert.equal(decision.support, 3);
});

test("Nujabes «Hip-Hop/Rap», Bonobo «Electronic» — 2.90'ın başlıkları gerekçesiyle duruyor", () => {
  const nujabesDecision = consensus.consensusGenre([
    { provider: "Deezer", scope: "track", genres: ["Hip-Hop/Rap"] },
    {
      provider: "MusicBrainz",
      scope: "artist",
      genres: ["instrumental hip hop", "alternative hip hop"],
    },
  ]);
  assert.equal(nujabesDecision.title, "Hip-Hop/Rap");
  // The artist's fine tags are one family, not a rival title.
  assert.equal(nujabesDecision.support, 2);

  const bonoboDecision = consensus.consensusGenre([
    { provider: "Apple Music", scope: "track", genres: ["Electronic"] },
    { provider: "Deezer", scope: "track", genres: ["Electronic"] },
    {
      provider: "MusicBrainz",
      scope: "artist",
      genres: ["downtempo", "trip hop", "acid jazz"],
    },
  ]);
  assert.equal(bonoboDecision.title, "Electronic");
  assert.deepEqual(bonoboDecision.sources, [
    "Apple Music",
    "Deezer",
    "MusicBrainz",
  ]);
});

test("tek sağlayıcılı bir satır komşu kanıtla çoğunluğu ezemez; eşitlikte sanatçı kanıtı öne geçer", () => {
  // Two families, one provider each: the artist-level evidence decides, and the
  // result does not depend on which provider is listed first.
  const votes = [
    { provider: "Apple Music", scope: "track", genres: ["Ambient"] },
    { provider: "MusicBrainz", scope: "artist", genres: ["synth-pop"] },
  ];
  for (const order of [
    [0, 1],
    [1, 0],
  ]) {
    const decision = consensus.consensusGenre(order.map((at) => votes[at]));
    assert.equal(decision.title, "synth-pop");
    assert.deepEqual(decision.sources, ["MusicBrainz"]);
    assert.equal(decision.support, 1);
  }
});

/* ------------------------------------------------------------------ */
/* The row, end to end — the born-red case                             */
/* ------------------------------------------------------------------ */

test("CANLI ŞEKİL: Roosevelt – Moving On soğuk önbellekten çözülür, başlık Ambient DEĞİL", async () => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  const deps = { ...armed(), fetch: replay(roosevelt) };
  const result = await api.lookupChipGenre(track, { ...deps, consensus: true });
  assert.ok(result, "the row must answer at all");
  // Born-red on 7854c35: the ladder's first hit is iTunes' «Ambient», and it
  // became the title. Every assertion below is red there.
  assert.equal(result.genres[0], "Electronic", result.genres.join(", "));
  assert.equal(api.sourceLabel(result.source), "Deezer");
  assert.deepEqual(result.corroboratedBy, ["MusicBrainz"]);
  // The chips still carry the lonely label — evidence is kept, not deleted.
  const chips = api.artistChips(track, result, deps);
  assert.equal(chips[0].name, "Electronic");
  assert.ok(NAMES(chips).includes("Ambient"), NAMES(chips).join(", "));
});

test("CANLI ŞEKİL: gecikme permütasyonu başlığı değiştirmez (6 koşu, tek başlık)", async () => {
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  const titles = new Set();
  const orders = new Set();
  for (const delays of [
    {},
    { "itunes.apple.com": 30 },
    { "api.deezer.com": 30 },
    { "musicbrainz.org": 30 },
    { "itunes.apple.com": 30, "api.deezer.com": 15 },
    { "musicbrainz.org": 40, "itunes.apple.com": 20 },
  ]) {
    memory.clear();
    const deps = { ...armed(), fetch: replay(roosevelt, delays) };
    const result = await api.lookupChipGenre(track, {
      ...deps,
      consensus: true,
    });
    titles.add(result.genres[0]);
    orders.add(result.genres.join("|"));
  }
  assert.deepEqual([...titles], ["Electronic"]);
  assert.equal(orders.size, 1, `farklı sıralar: ${[...orders].join(" / ")}`);
});

test("ikinci açılış ağ olmadan aynı başlığı verir (dolu localStorage)", async () => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  const deps = { ...armed(), fetch: replay(roosevelt) };
  const first = await api.lookupChipGenre(track, { ...deps, consensus: true });
  assert.equal(first.genres[0], "Electronic");
  // The screen draws the chips once the answer lands — that is what writes the
  // artist's own memory (the same call the flyout makes).
  api.artistChips(track, first, deps, Date.now());
  // Cut the network: everything the second opening shows must already be local.
  const offline = {
    ...deps,
    fetch: async () => gone(503),
    isOnline: () => false,
  };
  const saved = api.savedTrackGenre(track, offline);
  assert.ok(saved, "the decision must be in the track cache");
  assert.equal(saved.genres[0], "Electronic");
  const chips = api.artistChips(track, undefined, offline);
  assert.equal(chips[0].name, "Electronic", NAMES(chips).join(", "));
});

test("dolu localStorage: eski revizyonun «Ambient» kaydı okunmaz (2.90 dersi)", async () => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  // A record of another revision, plus an artist store that only ever saw
  // iTunes' answer: exactly the shape the 2.90 defect read for 30 days.
  memory.set(
    `wtg:genre-consensus:v1:roosevelt|moving on`,
    JSON.stringify({
      revision: (consensus.CONSENSUS_REVISION ?? 1) - 1,
      at: Date.now(),
      until: Date.now() + 864e5,
      decision: {
        title: "Ambient",
        bucket: "ambient",
        support: 1,
        sources: ["Apple Music"],
        order: ["Ambient"],
        minority: [],
      },
    }),
  );
  memory.set(
    "wtg:genre-cache:v1",
    JSON.stringify({
      "roosevelt|moving on": {
        genres: ["Ambient"],
        source: "Apple Music",
        confidence: 0.95,
        cachedAt: Date.now(),
      },
    }),
  );
  memory.set(
    "wtg:artist-genres:v1",
    JSON.stringify({
      ["A".repeat(22)]: {
        ["spotify:track:" + "B".repeat(22)]: {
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
  const deps = { ...armed(), fetch: replay(roosevelt) };
  const result = await api.lookupChipGenre(track, { ...deps, consensus: true });
  assert.equal(result.genres[0], "Electronic", result.genres.join(", "));
  const chips = api.artistChips(track, result, deps);
  assert.equal(chips[0].name, "Electronic", NAMES(chips).join(", "));
});

test("sanatçı etiketi 503 dönerse karar düşmez: kayıt daha güçlü kanıtla durur", async () => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  const deps = { ...armed(), fetch: replay(roosevelt) };
  const first = await api.lookupChipGenre(track, { ...deps, consensus: true });
  assert.equal(first.genres[0], "Electronic");
  // Same day, MusicBrainz down: the row must not fall back to iTunes' label.
  const flaky = {
    ...deps,
    fetch: async (url) => {
      const parsed = new URL(url);
      if (parsed.hostname === "musicbrainz.org") return gone(503);
      return replay(roosevelt)(url);
    },
  };
  const second = await api.lookupChipGenre(track, {
    ...flaky,
    consensus: true,
  });
  assert.equal(second.genres[0], "Electronic", second.genres.join(", "));
});

test("Bonobo – Kerala ve Nujabes – Feather: 2.90'ın başlıkları korunur", async () => {
  memory.clear();
  const kerala = trackOf(bonobo, {
    artistId: "D".repeat(22),
    album: "Migration",
  });
  const bonoboResult = await api.lookupChipGenre(kerala, {
    ...armed(),
    fetch: replay(bonobo),
    consensus: true,
  });
  assert.equal(
    bonoboResult.genres[0],
    "Electronic",
    bonoboResult.genres.join(", "),
  );

  memory.clear();
  const feather = trackOf(nujabes, { artistId: "E".repeat(22) });
  const nujabesResult = await api.lookupChipGenre(feather, {
    ...armed(),
    fetch: replay(nujabes),
    consensus: true,
  });
  // Only Deezer and the artist's own tags answer here; both are Hip-Hop/Rap.
  const title = nujabesResult.genres[0];
  assert.ok(
    ["Hip-Hop/Rap", "Instrumental Hip Hop", "Alternative Hip Hop"].includes(
      title,
    ),
    nujabesResult.genres.join(", "),
  );
  assert.notEqual(consensus.genreFamily(title).key, "ambient");
});

test("elle girilen tür uzlaşıyla ezilmez", async () => {
  memory.clear();
  const track = trackOf(roosevelt, { album: "Roosevelt" });
  const manual = {
    genres: ["Nu-Disco"],
    source: "manual",
    confidence: 1,
  };
  api.rememberTrackGenre(track, manual, { storage });
  const saved = api.savedTrackGenre(track, { storage });
  assert.deepEqual(saved.genres, ["Nu-Disco"]);
});
