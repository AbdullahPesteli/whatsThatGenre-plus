import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";

const root =
  process.env.WTG_LADDER_SRC ?? new URL("../", import.meta.url).pathname;
const { outputFiles } = await build({
  entryPoints: [`${root}/utils.ts`],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const api = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);
const fixture = JSON.parse(
  await readFile(
    new URL("../../qa/cases/thank-you.json", import.meta.url),
    "utf8",
  ),
);
const empty = () => Response.json({ results: [], recordings: [] });
/**
 * 2.97 — the gate books a *padded* gap (published second + timer-wake reserve);
 * the contract these tests check is «one start per second, in queue order», so
 * the step comes from the gate itself instead of a hardcoded 1000.
 */
const STEP = api.MB_SLOT_GAP_MS;

test("panel MusicBrainz recording queues on the same counter as the bar", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
  api.resetLookupState();
  const calls = [];
  const deps = {
    fetch: async (url) => {
      calls.push([url, Date.now()]);
      return Response.json({ id: url });
    },
  };
  const bar = new AbortController();
  const panel = new AbortController();
  const url = "https://musicbrainz.org/ws/2/recording?fmt=json";
  const barRequest = () =>
    api.fetchJson(url, { ...deps, signal: bar.signal }, {}, "MusicBrainz");
  const panelRequest = (signal) =>
    api.fetchFamilyMusicBrainz(url, { ...deps, signal });
  // 2.96 — one counter for the whole extension: the panel read is NOT a second
  // queue that may start in the same millisecond as the bar's (hakem #1: base
  // started a `queuedJson` + `fetchJson` pair 0 ms apart).
  await barRequest();
  const queuedBar = barRequest();
  const firstPanel = panelRequest(panel.signal);
  await Promise.resolve();
  assert.deepEqual(calls, [[url, 1000]]);
  t.mock.timers.tick(STEP);
  assert.equal((await queuedBar).kind, "ok");
  assert.deepEqual(
    calls.map(([, at]) => at),
    [1000, 1000 + STEP],
  );
  t.mock.timers.tick(STEP);
  assert.deepEqual(await firstPanel, { id: url });
  assert.deepEqual(
    calls.map(([, at]) => at),
    [1000, 1000 + STEP, 1000 + 2 * STEP],
  );

  // A queued slot the caller abandons is never sent, and it does not let the
  // next caller jump the queue.
  const queuedPanel = panelRequest(panel.signal);
  const livePanel = panelRequest(new AbortController().signal);
  panel.abort();
  assert.equal(await queuedPanel, undefined);
  assert.equal(calls.length, 3);
  t.mock.timers.tick(STEP);
  assert.equal(calls.length, 3);
  t.mock.timers.tick(STEP);
  assert.deepEqual(await livePanel, { id: url });
  assert.deepEqual(
    calls.map(([, at]) => at),
    [1000, 1000 + STEP, 1000 + 2 * STEP, 1000 + 4 * STEP],
  );
});

test("one MusicBrainz minute budget, shared by the panel and the bar", () => {
  api.resetLookupState();
  for (let index = 0; index < 60; index++) {
    const context = index % 2 ? "panel" : undefined;
    assert.equal(api.reserveSlot("MusicBrainz", 1000, context), index * STEP);
  }
  // The 61st grant inside the same minute waits for the window to slide —
  // whichever entry point asks, the counter is the same one. (2.97: the wait is
  // `60 × the booked gap` here, because the padded plan runs past the sliding
  // minute window; the second extra grant adds one more whole gap.)
  assert.equal(api.reserveSlot("MusicBrainz", 1000), 60 * STEP);
  assert.equal(api.reserveSlot("MusicBrainz", 1000, "panel"), 61 * STEP);
  api.resetLookupState();
  assert.equal(api.reserveSlot("MusicBrainz", 1000), 0);
  assert.equal(api.reserveSlot("MusicBrainz", 1000, "panel"), STEP);
});

test("cancelling an in-flight bar request does not cancel the panel's same URL", async () => {
  api.resetLookupState();
  const url = "https://musicbrainz.org/ws/2/recording?fmt=json";
  const bar = new AbortController();
  const panel = new AbortController();
  const calls = [];
  const fetch = async (address, { signal }) => {
    calls.push([address, signal]);
    if (signal === bar.signal) return new Promise(() => {});
    return Response.json({ id: address });
  };
  const pending = api.fetchJson(
    url,
    { fetch, signal: bar.signal },
    {},
    "MusicBrainz",
  );
  // 2.97 — the gate now awaits one extra microtask (slot, re-check, start), so
  // let the bar's fetch really go out before the panel asks for its slot.
  await new Promise(setImmediate);
  const neighbor = api.fetchFamilyMusicBrainz(url, {
    fetch,
    signal: panel.signal,
  });
  bar.abort();
  assert.equal((await pending).kind, "network");
  assert.deepEqual(await neighbor, { id: url });
  assert.deepEqual(
    calls.map(([address, signal]) => [address, signal.aborted]),
    [
      [url, true],
      [url, false],
    ],
  );
});

test("Thank You: verified iTunes Dance, stop at the first hit and cache its source", async () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const calls = [];
  const result = await api.refreshTrackGenre(fixture.input, {
    storage,
    fetch: async (address) => {
      const url = new URL(address);
      calls.push(url);
      return url.hostname === "itunes.apple.com" &&
        url.searchParams.get("entity") === "song" &&
        url.searchParams.get("term") === fixture.lookupTerm
        ? Response.json(fixture.songResponse)
        : empty();
    },
  });
  assert.equal(result?.genres[0] ?? "Tür bulunamadı", fixture.expected.genre);
  assert.equal(api.sourceBadge(result).text, fixture.expected.badge);
  assert.equal(
    api.savedTrackGenre(fixture.input, { storage }).source,
    result.source,
  );
  assert.equal(calls.length, 1);
});

const vectors = [
  [
    "Thank You (Not So Bad)",
    "Dimitri Vegas & Like Mike, Tiësto, Dido, W&W",
    [
      "Thank You (Not So Bad) Dimitri Vegas",
      "Thank You (Not So Bad) Dimitri Vegas Like Mike",
      "Thank You Dimitri Vegas",
      "Thank You",
    ],
  ],
  [
    "Song [Live] - Single",
    "A, B",
    ["Song [Live] - Single A", "Song [Live] - Single A B", "Song A", "Song"],
  ],
  ["Song", "A and B", ["Song A", "Song A B", "Song"]],
  ["Song", "A x B", ["Song A", "Song A B", "Song"]],
  ["Song", "W&W", ["Song W&W", "Song"]],
  ["Song", "Lead&Guest", ["Song Lead", "Song Lead Guest", "Song"]],
  [
    "  Song   (Edit)  ",
    "  An   Artist  ",
    ["Song (Edit) An Artist", "Song An Artist", "Song"],
  ],
  ["Şımarık", "Tarkan", ["Şımarık Tarkan", "Şımarık"]],
  ["曲 (演奏)", "坂本龍一", ["曲 (演奏) 坂本龍一", "曲 坂本龍一", "曲"]],
  ["Song — EP", "A, A & B", ["Song — EP A", "Song — EP A B", "Song A", "Song"]],
  ["(Untitled)", "A", ["(Untitled) A", "(Untitled)"]],
  ["Song [Mix (Edit)]", "", ["Song"]],
];
for (const [title, artist, expected] of vectors) {
  test(`variant order: ${title} / ${artist}`, () => {
    assert.deepEqual(
      api.genreSearchVariants(title, artist).map(({ term }) => term),
      expected,
    );
  });
}

const track = {
  title: "Blue Hour [Remastered]",
  artist: "Lead, Guest",
  album: "Late Nights",
  durationMs: 180000,
};
const song = {
  trackName: track.title,
  artistName: "Lead & Guest",
  collectionName: track.album,
  trackTimeMillis: track.durationMs,
  primaryGenreName: "Jazz",
};

test("title-only search does not accept other artists, derivatives or a different edit", async () => {
  const wrong = [
    { ...song, artistName: "Lead Tribute Band" },
    { ...song, artistName: "Leading" },
    { ...song, trackName: "Blue Hour (Dance Remix)" },
    { ...song, trackTimeMillis: 200000 },
  ];
  const search = async (results) => {
    api.resetLookupState();
    return api.refreshTrackGenre(track, {
      fetch: async (address) => {
        const u = new URL(address);
        if (u.hostname !== "itunes.apple.com")
          return new Response(null, { status: 403 });
        return u.searchParams.get("term") === "Blue Hour" &&
          u.searchParams.get("entity") === "song"
          ? Response.json({ results })
          : empty();
      },
    });
  };
  assert.equal(await search(wrong), undefined);
  assert.deepEqual(
    (await search([{ ...song, trackName: "Blue Hour" }]))?.genres,
    ["Jazz"],
  );
});

test("album: only the matching credit and release ID may supply the genre; album precedes artist", async () => {
  api.resetLookupState();
  const stages = [];
  const result = await api.refreshTrackGenre(track, {
    fetch: async (address) => {
      const u = new URL(address);
      const entity = u.searchParams.get("entity");
      stages.push(
        u.hostname === "itunes.apple.com" ? (entity ?? u.pathname) : u.hostname,
      );
      if (entity === "album")
        return Response.json({
          results: [
            {
              artistName: "Other",
              collectionName: "Late Nights",
              collectionId: 21,
            },
            {
              artistName: "Lead",
              collectionName: "Late Nights - Single",
              collectionId: 42,
            },
          ],
        });
      if (u.pathname === "/lookup") {
        assert.equal(u.searchParams.get("id"), "42");
        return Response.json({
          results: [
            {
              wrapperType: "collection",
              collectionId: 999,
              primaryGenreName: "Rock",
            },
            {
              wrapperType: "collection",
              collectionId: 42,
              primaryGenreName: "Jazz",
            },
          ],
        });
      }
      return empty();
    },
  });
  assert.deepEqual(result?.genres, ["Jazz"]);
  assert.equal(api.sourceBadge(result).text, "Albüm");
  assert.ok(stages.lastIndexOf("song") < stages.indexOf("musicbrainz.org"));
  assert.ok(
    stages.indexOf("musicbrainz.org") < stages.indexOf("api.discogs.com"),
  );
  assert.ok(stages.indexOf("api.discogs.com") < stages.indexOf("album"));
  assert.equal(stages.at(-1), "/lookup");
  assert.ok(!stages.includes("musicArtist"));
});

test("artist: weighted union deduplicates and limits to three, with a distinct source", async () => {
  api.resetLookupState();
  const queried = [];
  const genres = new Map([
    ["Lead", "Jazz"],
    ["Guest", "Rock"],
    ["Third", "rock"],
    ["Fourth", "Folk"],
    ["Fifth", "Pop"],
  ]);
  const result = await api.refreshTrackGenre(
    { ...track, artistNames: [...genres.keys()] },
    {
      fetch: async (address) => {
        const u = new URL(address);
        if (u.searchParams.get("entity") !== "musicArtist") return empty();
        const name = u.searchParams.get("term");
        queried.push(name);
        return Response.json({
          results: [
            { artistName: `${name} Tribute Band`, primaryGenreName: "Metal" },
            { artistName: name, primaryGenreName: genres.get(name) },
          ],
        });
      },
    },
  );
  assert.deepEqual(queried, [...genres.keys()]);
  assert.deepEqual(result?.genres, ["Jazz", "Rock", "Folk"]);
  assert.equal(api.sourceBadge(result).text, "~Sanatçı");
});

test("track change aborts in-flight I/O and starts no later rungs", async () => {
  api.resetLookupState();
  const controller = new AbortController();
  let start;
  const started = new Promise((resolve) => {
    start = resolve;
  });
  const calls = [];
  const pending = api.refreshTrackGenre(track, {
    signal: controller.signal,
    fetch: (address, { signal }) => {
      calls.push(new URL(address).hostname);
      start(signal);
      return new Promise(() => {});
    },
  });
  const signal = await started;
  controller.abort();
  assert.equal(await pending, undefined);
  assert.equal(signal.aborted, true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, ["itunes.apple.com"]);
});
test("an iTunes 403 sends the track to Deezer without retrying refused song requests", async () => {
  api.resetLookupState();
  const calls = [];
  const result = await api.refreshTrackGenre(track, {
    fetch: async (address) => {
      const url = new URL(address);
      calls.push(url.hostname);
      if (url.hostname === "itunes.apple.com")
        return new Response(null, { status: 403 });
      return Response.json({
        data: [
          {
            title: track.title,
            artist: { name: "Lead" },
            genres: [{ name: "Jazz" }],
          },
        ],
      });
    },
  });
  assert.equal(result?.source, "Deezer");
  assert.deepEqual(calls, ["itunes.apple.com", "api.deezer.com"]);
});
test("a verified recording with voted genres supplies a chip even without releases", async () => {
  api.resetLookupState();
  const result = await api.refreshTrackGenre(track, {
    fetch: async (address) => {
      const url = new URL(address);
      if (!url.pathname.endsWith("/recording")) return empty();
      return Response.json({
        recordings: [
          {
            id: "r",
            title: track.title,
            score: 100,
            length: track.durationMs,
            "artist-credit": [{ name: "Lead" }],
            genres: [
              { name: "Modal Jazz", count: 3 },
              { name: "Noise", count: 1 },
            ],
          },
        ],
      });
    },
  });
  assert.equal(result?.source, "MusicBrainz");
  assert.deepEqual(result.genres, ["Modal Jazz"]);
});
test("a confirmed narrow recording upgrades an already displayed broad Deezer result", async () => {
  api.resetLookupState();
  const broad = { genres: ["Jazz"], source: "deezer-album", confidence: 0.95 };
  const refined = await api.refineTrackGenre(track, broad, {
    fetch: async (address) => {
      const url = new URL(address);
      assert.equal(url.hostname, "musicbrainz.org");
      return Response.json({
        recordings: [
          {
            id: "r",
            title: track.title,
            score: 100,
            length: track.durationMs,
            "artist-credit": [{ name: "Lead" }],
            genres: [{ name: "Modal Jazz", count: 3 }],
          },
        ],
      });
    },
  });
  assert.deepEqual(refined, {
    genres: ["Modal Jazz"],
    source: "MusicBrainz",
    confidence: 0.95,
  });
});
test("independent providers corroborate the same chip without inventing agreement", async () => {
  api.resetLookupState();
  const broad = { genres: ["Jazz"], source: "deezer-album", confidence: 0.95 };
  const deps = {
    fetch: async () =>
      Response.json({
        recordings: [
          {
            id: "r",
            title: track.title,
            score: 100,
            length: track.durationMs,
            "artist-credit": [{ name: "Lead" }],
            genres: [{ name: "Jazz", count: 3 }],
          },
        ],
      }),
  };
  const result = await api.refineTrackGenre(track, broad, deps);
  assert.deepEqual(result?.genres, ["Jazz"]);
  assert.deepEqual(result?.corroboratedBy, ["MusicBrainz"]);
  assert.match(api.sourceBadge(result).title, /MusicBrainz/);
});

test("MusicBrainz recording retries one 503 with a short Retry-After", async () => {
  api.resetLookupState();
  const attempts = [];
  const result = await api.refreshTrackGenre(track, {
    fetch: async (address) => {
      const url = new URL(address);
      if (!url.pathname.endsWith("/recording")) return empty();
      attempts.push(address);
      if (attempts.length === 1)
        return new Response(null, {
          status: 503,
          headers: { "Retry-After": "1" },
        });
      return Response.json({
        recordings: [
          {
            id: "r",
            title: track.title,
            score: 100,
            length: track.durationMs,
            "artist-credit": [{ name: "Lead" }],
            genres: [{ name: "Modal Jazz", count: 3 }],
          },
        ],
      });
    },
  });
  assert.deepEqual(attempts, [attempts[0], attempts[0]]);
  assert.deepEqual(result?.genres, ["Modal Jazz"]);
});

test("MusicBrainz does not retry a recording before a long Retry-After", async () => {
  api.resetLookupState();
  let attempts = 0;
  await api.refreshTrackGenre(track, {
    fetch: async (address) => {
      const url = new URL(address);
      if (!url.pathname.endsWith("/recording")) return empty();
      attempts++;
      return new Response(null, {
        status: 503,
        headers: { "Retry-After": "60" },
      });
    },
  });
  assert.equal(attempts, 1);
});

for (const status of [429, 503]) {
  test(`MusicBrainz ${status}: the retry queues behind the panel's slot (one counter)`, async (t) => {
    t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
    api.resetLookupState();
    const calls = [];
    const barUrl = "https://musicbrainz.org/ws/2/recording?fmt=json";
    const panelUrl = "https://musicbrainz.org/ws/2/artist?fmt=json";
    const deps = {
      signal: new AbortController().signal,
      fetch: async (url) => {
        calls.push([url, Date.now()]);
        return calls.length === 1
          ? new Response(null, { status, headers: { "Retry-After": "1" } })
          : Response.json({ id: url });
      },
    };
    const bar = api.fetchJson(barUrl, deps, {}, "MusicBrainz", true);
    await new Promise(setImmediate);
    const firstPanel = api.fetchFamilyMusicBrainz(panelUrl, deps);
    await Promise.resolve();
    // 2.96 — the panel may not start beside the bar; its slot is the next one.
    assert.deepEqual(calls, [[barUrl, 1000]]);
    // 2.97 — the plan carries the timer-wake reserve; the retry's own 1 s
    // `Retry-After` pause lands before the panel's slot, so the retry still
    // queues behind it instead of jumping ahead.
    t.mock.timers.tick(1000);
    t.mock.timers.tick(STEP - 1000);
    assert.deepEqual(await firstPanel, { id: panelUrl });
    assert.deepEqual(calls, [
      [barUrl, 1000],
      [panelUrl, 1000 + STEP],
    ]);
    t.mock.timers.tick(STEP);
    assert.deepEqual(await bar, { kind: "ok", json: { id: barUrl } });
    // Bar, panel, then the 429/503 retry: every start is a second apart.
    assert.deepEqual(calls, [
      [barUrl, 1000],
      [panelUrl, 1000 + STEP],
      [barUrl, 1000 + 2 * STEP],
    ]);
  });
}

test("MusicBrainz declines a 2-second Retry-After even when the caller can wait", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
  api.resetLookupState();
  let attempts = 0;
  const signal = new AbortController().signal;
  const result = api.fetchJson(
    "https://musicbrainz.org/ws/2/recording?fmt=json",
    {
      signal,
      fetch: async () => {
        attempts++;
        return new Response(null, {
          status: 503,
          headers: { "Retry-After": "2" },
        });
      },
    },
    {},
    "MusicBrainz",
    true,
  );
  // Let fetch and its continuation schedule any retry before advancing time.
  await new Promise(setImmediate);
  t.mock.timers.tick(2000);
  assert.deepEqual(await result, {
    kind: "http",
    status: 503,
    stopVariants: true,
  });
  assert.equal(attempts, 1);
});

test("slow verified MusicBrainz recordings survive beyond the old stage deadline", async () => {
  api.resetLookupState();
  const result = await api.refreshTrackGenre(track, {
    fetch: async (address, { signal }) => {
      const url = new URL(address);
      if (!url.pathname.endsWith("/recording")) return empty();
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 1650);
        signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            reject(signal.reason);
          },
          { once: true },
        );
      });
      return Response.json({
        recordings: [
          {
            id: "r",
            title: track.title,
            score: 100,
            length: track.durationMs,
            "artist-credit": [{ name: "Lead" }],
            genres: [{ name: "Modal Jazz", count: 3 }],
          },
        ],
      });
    },
  });
  assert.equal(result?.source, "MusicBrainz");
});
