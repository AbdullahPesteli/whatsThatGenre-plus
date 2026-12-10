/**
 * 2.95 — hakem 2.94 P2 maddeleri.
 *
 * Kart: `t_e1fe8c12`. Taban `a4d8758` (2.94). Her testin başında hangi canlı
 * kusuru kapattığı ve tabanda neden KIRMIZI olduğu yazıyor.
 *
 *   #6  Roosevelt – Moving On: «İlgili türler» bölümü YOK. Kök neden: seed'in
 *       tek MB etiketi «synth-pop», `fineGenreCandidates` `broadSuffix` ile
 *       eliyordu → `fineGenres=[]` → mirror'ın `synthpop` sayfası (canlıda 200)
 *       hiç okunmuyordu; kova sayfası da (`electronic.json`) 404.
 *   #2  Kimliksiz iz (yerel dosya, `artistId: ""`): `consensusLookup` doğrudan
 *       `primary` dönüyordu → «Ambient · iTunes» aynen 2.93'teki gibi.
 *   #1  Bir sağlayıcı asılırsa bekleme 8 s'e uzuyordu: döngü `Promise.all`ı
 *       bekliyor, tek varış uyandırmıyordu (qa/genre-294: tek kare 8057 ms).
 *   #4  Uzlaşının MB okumaları `genre-info.ts`nin 1 sn/host kuyruğunu
 *       atlıyordu.
 *   #3/#5  Oturmayan karar her açılışta 5-6 istekle yeniden oylanıyor ve
 *       `provisional` sonuç gözlem gibi yazılıyordu.
 *
 * Fixture'lar yalnız kamu parçalarından: Roosevelt – Moving On (kamuya açık
 * kayıt, `qa/genre-291/fixtures/roosevelt-moving-on.json`) ve mirror'ın
 * 2026-12-10 tarihli kamu sayfaları. Ağa çıkılmaz.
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
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: (key) => memory.delete(key),
  clear: () => memory.clear(),
};
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: storage,
});

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.WTG_SRC
  ? path.resolve(process.env.WTG_SRC)
  : path.resolve(here, "../..");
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
   export { resetLookupState } from "./src/utils.ts";`,
);
const consensus = await loadEntry(
  `export * from "./src/sources/genre-consensus.ts";`,
);
const evidence = await loadEntry(
  `export * from "./src/sources/family-evidence.ts";`,
);

const fixture = JSON.parse(
  fs.readFileSync(
    path.resolve(here, "fixtures/consensus/roosevelt-moving-on.json"),
    "utf8",
  ),
);

const ok = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => null },
  json: async () => body,
});
const gone = (status = 503) => ok({}, status);
const never = () => new Promise(() => {});
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
 * Canlı yanıtlar. `delays` sağlayıcının İLK cevabına uygulanır (canlıda yavaş
 * olan şey bağlantının kendisi). `hang` bir sağlayıcıyı tamamen susturur.
 * `calls` her okumanın zaman damgasını tutar.
 */
function replay({ delays = {}, hang = [], calls = [] } = {}) {
  const delayed = new Set();
  return async (url, init) => {
    const parsed = new URL(url);
    const host = parsed.hostname;
    calls.push({ at: Date.now(), host, path: parsed.pathname });
    if (hang.includes(host)) return never();
    const wait = delayed.has(host) ? 0 : (delays[host] ?? 0);
    delayed.add(host);
    if (wait) await abortable(wait, init?.signal);
    if (host === "itunes.apple.com") return ok(fixture.itunes.json);
    if (host === "api.deezer.com") {
      if (parsed.pathname === "/search") return ok(fixture.deezerSearch.json);
      if (parsed.pathname.startsWith("/track/")) {
        const id = Number(parsed.pathname.split("/").pop());
        const row = (fixture.deezerTracks ?? []).find((t) => t.json?.id === id);
        return row ? ok(row.json) : gone(404);
      }
      if (parsed.pathname.startsWith("/album/")) {
        const id = Number(parsed.pathname.split("/").pop());
        const row = (fixture.deezerAlbums ?? []).find((a) => a.albumId === id);
        return row ? ok(row.json) : gone(404);
      }
      return gone(404);
    }
    if (host === "musicbrainz.org") {
      if (parsed.pathname === "/ws/2/url") return ok({ relations: [] });
      if (parsed.pathname === "/ws/2/artist") return ok({ artists: [] });
      if (parsed.pathname.startsWith("/ws/2/artist/"))
        return ok({ id: "mbid", tags: [{ name: "synth-pop", count: 1 }] });
      return gone(404);
    }
    return gone(404);
  };
}

/** The row's own primary answer — iTunes' «Ambient» (the live defect's shape). */
const AMBIENT = {
  genres: ["Ambient"],
  source: "Apple Music",
  confidence: 0.9,
};

function trackOf(overrides = {}) {
  const deezer = fixture.deezerTracks?.[0]?.json;
  return {
    title: fixture.title,
    artist: fixture.artist,
    album: deezer?.album?.title ?? "Roosevelt",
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

/* ================================================================== */
/* #6 — Roosevelt: «İlgili türler» synth-pop sayfasından gelir         */
/* ================================================================== */

/** Mirror'ın KAMU sayfaları, 2026-12-10. `electronic.json` canlıda 404. */
const ROOSEVELT_NEIGHBOURS = [
  "Miami Horror",
  "Poolside",
  "Satin Jackets",
  "Paco Versailles",
  "The Knocks",
  "Franc Moody",
  "Kraak & Smaak",
  "SG Lewis",
];
const SYNTHPOP_PAGE = {
  topArtists: [
    "Cocteau Twins",
    "Depeche Mode",
    "Tears For Fears",
    "Blondie",
    "New Order",
    "Duran Duran",
    "Pet Shop Boys",
    "Modern Talking",
    "The Cars",
    "a-ha",
  ],
  relatedGenres: [
    "new romantic",
    "new wave pop",
    "new wave",
    "sophisti-pop",
    "dance rock",
  ],
};

function mirrorStub(calls) {
  return async (url) => {
    const parsed = new URL(String(url));
    calls.push(parsed.hostname + parsed.pathname);
    if (parsed.hostname !== "lucasoe.github.io") return gone(404);
    const slug = /\/api\/([\w-]+)\.json$/.exec(parsed.pathname)?.[1];
    if (slug !== "synthpop" && slug !== "nu-disco") return gone(404);
    const page =
      slug === "synthpop"
        ? SYNTHPOP_PAGE
        : {
            topArtists: ["The Knocks", "Roosevelt", "Miami Horror"],
            relatedGenres: ["filter house", "electrofox", "balearic"],
          };
    return ok({
      pageProps: {
        genresAdvancedInfo: { description: `${slug} is a genre of music.` },
        topArtists: page.topArtists.map((name) => ({ name })),
        relatedGenres: page.relatedGenres.map((genre) => ({ genre })),
      },
    });
  };
}

test("#6 Roosevelt: kova sayfası yok, synth-pop ince sayfası okunur — «İlgili türler» dolu, temsilciler değişmez", async () => {
  storage.clear();
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = mirrorStub(calls);
  try {
    const x = await api.fetchGenreInfo("Electronic", "tr", {
      interactive: true,
      // The live seed: the decision's own order — title first, then the
      // artist's MusicBrainz label that names his family.
      seedGenres: ["Electronic", "synth-pop"],
      seedArtist: fixture.artist,
      seedArtistId: "84825fb6-c98c-4b43-a184-c7f70619f355",
      seedNeighbours: ROOSEVELT_NEIGHBOURS,
    });
    // (a) The page was reached: «synth-pop» survives `broadSuffix`.
    assert.ok(
      (x.diagnostics?.fineGenres ?? []).includes("synth-pop"),
      `fineGenres: ${JSON.stringify(x.diagnostics?.fineGenres)}`,
    );
    assert.ok(
      calls.some((call) => call.endsWith("/api/synthpop.json")),
      calls.join(", "),
    );
    // (b) The related genres are the page's own — the synth-pop family.
    const related = x.related.map((entry) => entry.name.toLowerCase());
    const expected = SYNTHPOP_PAGE.relatedGenres.map((name) =>
      name.replace(/\b\w/g, (c) => c.toUpperCase()).toLowerCase(),
    );
    assert.ok(
      related.filter((name) => expected.includes(name)).length >= 3,
      `related: ${related.join(", ")}`,
    );
    // …and never the ambient fine page's list (the old defect's «Drone»).
    for (const forbidden of [
      "drone",
      "ambient",
      "sound art",
      "compositional ambient",
    ])
      assert.ok(
        !related.some((name) => name.includes(forbidden)),
        `«${forbidden}» in related: ${related.join(", ")}`,
      );
    // (c) Representatives are the flyout's family — a page that never names
    // the bucket does not lend its artists to a row that has a family.
    assert.deepEqual(
      x.artists.map((row) => row.name),
      ROOSEVELT_NEIGHBOURS,
      `representatives: ${x.artists.map((row) => row.name).join(", ")}`,
    );
    for (const pageArtist of SYNTHPOP_PAGE.topArtists)
      assert.ok(
        !x.artists.some((row) => row.name === pageArtist),
        `${pageArtist} must not be a representative`,
      );
  } finally {
    globalThis.fetch = previous;
  }
});

test("#6 geniş adlar hâlâ elenir: «pop», «k-pop», «rock» ince aday değil", () => {
  assert.deepEqual(
    evidence.fineGenreCandidates("Pop", ["Pop", "K-Pop", "Pop Rock"]),
    [],
  );
  assert.deepEqual(
    evidence.fineGenreCandidates("Electronic", ["Electronic", "synth-pop"]),
    ["synth-pop"],
  );
});

/* ================================================================== */
/* #2 — kimliksiz iz (yerel dosya) da oylanır                          */
/* ================================================================== */

test('#2 kimliksiz iz (artistId: ""): tek sağlayıcılı «Ambient» başlık olmaz, Deezer oyu sorulur', async () => {
  storage.clear();
  const fetcher = replay({ delays: { "api.deezer.com": 10 } });
  const track = trackOf({ artistId: "" });
  const final = await api.consensusLookup(track, AMBIENT, {
    ...armed(),
    fetch: fetcher,
  });
  assert.ok(final, "the identity-less row must answer");
  assert.notEqual(final.genres[0], "Ambient", final.genres.join(", "));
  assert.equal(final.genres[0], "Electronic", final.genres.join(", "));
  // One provider is never a decision: the row is a safe bucket, drawn, not kept.
  assert.equal(final.provisional, true);
  assert.equal(
    consensus.readConsensusDecision(
      storage,
      track.artist,
      track.title,
      Date.now(),
    ),
    undefined,
    "a single-provider row is not stored as a decision",
  );
});

/* ================================================================== */
/* #1 — her varış döngüyü uyandırır                                    */
/* ================================================================== */

test("#1 Deezer 1 s'de gelir, MB hiç gelmez: güvenli kova varıştan ≤500 ms sonra çizilir (karar ≤3 s)", async () => {
  storage.clear();
  const track = trackOf();
  const painted = [];
  const arrivedAt = Date.now() + 1000;
  const startedAt = Date.now();
  const final = await api.consensusLookup(
    track,
    AMBIENT,
    {
      ...armed(),
      fetch: replay({
        delays: { "api.deezer.com": 1000 },
        hang: ["musicbrainz.org"],
      }),
    },
    {
      onProvisional: (partial) =>
        painted.push({ at: Date.now(), title: partial.genres[0] }),
    },
  );
  const first = painted[0];
  assert.ok(first, "a safe frame must be drawn while a provider hangs");
  assert.equal(first.title, "Electronic");
  // (a) The card's rule: the decision is on screen within 3 s.
  assert.ok(
    first.at - startedAt <= 3000,
    `painted after ${first.at - startedAt} ms`,
  );
  // (b) The live defect: it was drawn only when the 8 s budget expired. The
  // frame must follow the ARRIVAL, not the budget.
  assert.ok(
    first.at - arrivedAt <= 500,
    `painted ${first.at - arrivedAt} ms after Deezer arrived`,
  );
  // The row itself still answers: the safe bucket, and never «Ambient».
  assert.equal(final?.genres?.[0], "Electronic", final?.genres?.join(", "));
  for (const frame of [final, ...painted])
    assert.notEqual(frame?.genres?.[0], "Ambient", "no frame may say Ambient");
});

/* ================================================================== */
/* #4 — MB okumaları 1 sn/host kuyruğundan geçer                       */
/* ================================================================== */

test("#4 uzlaşının MB okumaları arasında ≥1 s var (kuyruk paylaşılır)", async () => {
  storage.clear();
  const calls = [];
  const track = trackOf();
  // The artist identity is resolvable: url relation → MBID, then the detail
  // read carries the tags. Two reads of one host, both inside the vote.
  const fetcher = async (url, init) => {
    const parsed = new URL(url);
    calls.push({ at: Date.now(), path: parsed.pathname });
    if (parsed.hostname === "itunes.apple.com") return ok(fixture.itunes.json);
    if (parsed.hostname === "api.deezer.com") return gone(503);
    if (parsed.hostname === "musicbrainz.org") {
      if (parsed.pathname === "/ws/2/url")
        return ok({
          relations: [
            {
              "target-type": "artist",
              artist: {
                id: "84825fb6-c98c-4b43-a184-c7f70619f355",
                name: "Roosevelt",
              },
            },
          ],
        });
      if (parsed.pathname.startsWith("/ws/2/artist/"))
        return ok({
          id: "84825fb6-c98c-4b43-a184-c7f70619f355",
          tags: [{ name: "synth-pop", count: 1 }],
        });
      return gone(404);
    }
    return gone(404);
  };
  await api.consensusLookup(track, AMBIENT, { ...armed(), fetch: fetcher });
  const mb = calls.filter((call) => call.path.includes("/ws/2/"));
  assert.ok(mb.length >= 2, `MB reads: ${JSON.stringify(calls)}`);
  const gaps = mb.slice(1).map((call, at) => call.at - mb[at].at);
  // The vote asked MusicBrainz at least twice; the shared queue keeps them a
  // second apart (the live defect fired them all inside the same second).
  assert.ok(
    gaps.every((gap) => gap >= 900),
    `MB read gaps: ${gaps.join(", ")}`,
  );
  assert.ok(
    gaps.some((gap) => gap >= 900),
    `at least two MB reads must be queued: ${gaps.join(", ")}`,
  );
});

/* ================================================================== */
/* #3/#5 — oturmayan karar bir kez oylanır, bir saat hatırlanır        */
/* ================================================================== */

test("#3/#5 aynı parça 3 açılışta: ilk açılış oylar, sonraki iki açılış 0 istek", async () => {
  storage.clear();
  const track = trackOf();
  const calls = [];
  const fetcher = replay({
    delays: { "api.deezer.com": 5 },
    hang: ["musicbrainz.org"],
    calls,
  });
  const open = async () => {
    const before = calls.length;
    const result = await api.consensusLookup(track, AMBIENT, {
      ...armed(),
      fetch: fetcher,
    });
    return { result, requests: calls.length - before };
  };
  const first = await open();
  assert.ok(first.requests > 0, "the cold opening votes");
  assert.equal(first.result?.genres?.[0], "Electronic");
  assert.equal(first.result?.provisional, true);
  const second = await open();
  const third = await open();
  assert.equal(second.result?.genres?.[0], "Electronic");
  assert.equal(third.result?.genres?.[0], "Electronic");
  assert.equal(
    second.result?.provisional,
    true,
    "the remembered row is still a safe bucket, never a decision",
  );
  // #5 live shape: each opening used to re-run the vote (5–6 requests each).
  assert.equal(
    second.requests,
    0,
    `second opening requests: ${second.requests}`,
  );
  assert.equal(third.requests, 0, `third opening requests: ${third.requests}`);
  // And it is still not stored as a decision.
  assert.equal(
    consensus.readConsensusDecision(
      storage,
      track.artist,
      track.title,
      Date.now(),
    ),
    undefined,
  );
  assert.ok(
    consensus.readProvisionalDecision(
      storage,
      track.artist,
      track.title,
      Date.now(),
    ),
    "the unsettled row is remembered for the short TTL",
  );
  // One hour, not a week: the memory is a hint, not a decision.
  assert.equal(consensus.CONSENSUS_PROVISIONAL_TTL_MS, 3600e3);
});

test("#3/#5 uçuş-içi tekilleştirme: aynı parça için eşzamanlı iki çağrı tek oy", async () => {
  const fetchOnce = () => {
    const calls = [];
    return {
      calls,
      fetcher: replay({ delays: { "api.deezer.com": 200 }, calls }),
    };
  };
  // One opening alone: what one vote costs.
  storage.clear();
  const single = fetchOnce();
  await api.consensusLookup(trackOf(), AMBIENT, {
    ...armed(),
    fetch: single.fetcher,
  });
  // Two callers at once must not buy the vote twice.
  storage.clear();
  const concurrent = fetchOnce();
  const deps = { ...armed(), fetch: concurrent.fetcher };
  const [a, b] = await Promise.all([
    api.consensusLookup(trackOf(), AMBIENT, deps),
    api.consensusLookup(trackOf(), AMBIENT, deps),
  ]);
  assert.equal(a?.genres?.[0], b?.genres?.[0]);
  assert.ok(
    concurrent.calls.length <= single.calls.length,
    `two callers made ${concurrent.calls.length} reads, one caller ${single.calls.length}`,
  );
});
