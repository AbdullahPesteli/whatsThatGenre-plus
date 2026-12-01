import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";

const edits = {
  duration: ["30_000", "29_000"],
  switch: ["stop();\n    const session", "const session"],
  close: ["if (!current()) stop();", "if (!current()) return;"],
  state: ['paint("playing");', 'paint("idle");'],
  noTarget: ["if (!uri || !current()) return;", "if (!current()) return;"],
  playlistOwnership: [
    "if (started?.sessionId && data?.sessionId !== started.sessionId)\n      return false;",
    "",
  ],
  ownership: [
    "if (owns(session) && !player.data?.isPaused)",
    "if (!player.data?.isPaused)",
  ],
};
const mutation = process.env.WTG_TASTING_MUTANT;
assert.ok(!mutation || edits[mutation]);
const { outputFiles } = await build({
  entryPoints: ["src/tasting.ts"],
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "tasting-mutant",
      setup(build) {
        if (!mutation) return;
        build.onLoad({ filter: /\/tasting\.ts$/ }, async ({ path }) => {
          const source = await readFile(path, "utf8");
          const [from, to] = edits[mutation];
          assert.equal(source.split(from).length, 2, mutation);
          return {
            contents: source.replace(from, to),
            loader: "ts",
            resolveDir: new URL("../", import.meta.url).pathname,
          };
        });
      },
    },
  ],
});
const { createTasting, artistTastingUri, mountTastingButton } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);
const uri = (n, kind = "track") =>
  `spotify:${kind}:${String(n).padStart(22, "0")}`;
const flush = async () => {
  for (let i = 0; i < 15; i++) await Promise.resolve();
};
function rig(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls = [],
    states = [];
  let open = true;
  const player = {
    data: { item: { uri: uri(99) } },
    playUri(target) {
      calls.push(target);
      this.data = { item: { uri: target }, isPaused: false };
    },
    pause() {
      calls.push("pause");
      this.data.isPaused = true;
    },
  };
  const controller = createTasting(player, () => open);
  const paint = new Map();
  const toggle = (n) => {
    if (!paint.has(n)) paint.set(n, (state) => states.push([n, state]));
    return controller.toggle(uri(n), paint.get(n));
  };
  return {
    calls,
    states,
    player,
    controller,
    toggle,
    detach() {
      open = false;
      controller.check();
    },
  };
}

test("idle → playing → play at exactly 30 seconds", async (t) => {
  const h = rig(t);
  assert.deepEqual(h.calls, []);
  await h.toggle(1);
  assert.deepEqual(h.states, [[1, "playing"]]);
  t.mock.timers.tick(29_999);
  assert.deepEqual(h.calls, [uri(1)]);
  t.mock.timers.tick(1);
  assert.deepEqual(h.calls, [uri(1), "pause"]);
  assert.deepEqual(h.states, [
    [1, "playing"],
    [1, "idle"],
  ]);
});

test("switch stops previous first, second click stops immediately", async (t) => {
  const h = rig(t);
  await h.toggle(1);
  await h.toggle(2);
  assert.deepEqual(h.calls, [uri(1), "pause", uri(2)]);
  assert.deepEqual(h.states, [
    [1, "playing"],
    [1, "idle"],
    [2, "playing"],
  ]);
  await h.toggle(2);
  t.mock.timers.tick(30_000);
  assert.deepEqual(h.calls, [uri(1), "pause", uri(2), "pause"]);
});

test("card detachment pauses promptly and cancels deadline; idle close never pauses", async (t) => {
  const h = rig(t);
  await h.toggle(1);
  h.detach();
  assert.deepEqual(h.calls, [uri(1), "pause"]);
  t.mock.timers.tick(30_000);
  assert.deepEqual(h.states, [
    [1, "playing"],
    [1, "idle"],
  ]);
  h.detach();
  await h.toggle(2);
  assert.deepEqual(h.calls, [uri(1), "pause"]);
});

test("closing does not pause a track started outside the tasting", async (t) => {
  const h = rig(t);
  await h.toggle(1);
  h.player.data = { item: { uri: uri(99) }, isPaused: false };
  h.detach();
  assert.deepEqual(h.calls, [uri(1)]);
});

test("playlist deadline does not pause a manual restart of the same playlist", async (t) => {
  const h = rig(t);
  const list = uri(3, "playlist");
  h.player.playUri = (target) => {
    h.calls.push(target);
    h.player.data = {
      context: { uri: target },
      item: { uri: uri(1) },
      sessionId: "tasting",
      playbackId: "tasting-first",
      isPaused: false,
    };
  };
  await h.controller.toggle(list, () => {});
  h.player.data = {
    ...h.player.data,
    sessionId: "manual-restart",
    playbackId: "manual-track",
  };
  t.mock.timers.tick(30_000);
  assert.deepEqual(h.calls, [list]);
});

test("playlist deadline still pauses after a track advances within the same session", async (t) => {
  const h = rig(t);
  const list = uri(3, "playlist");
  h.player.playUri = (target) => {
    h.calls.push(target);
    h.player.data = {
      context: { uri: target },
      item: { uri: uri(1) },
      sessionId: "tasting",
      playbackId: "first-track",
      isPaused: false,
    };
  };
  await h.controller.toggle(list, () => {});
  h.player.data = {
    ...h.player.data,
    item: { uri: uri(2) },
    playbackId: "next-track",
  };
  h.controller.check();
  t.mock.timers.tick(30_000);
  assert.deepEqual(h.calls, [list, "pause"]);
});

test("failed play is retryable and does not pause unrelated audio", async (t) => {
  const h = rig(t);
  const original = h.player.playUri;
  h.player.playUri = () => {
    throw Error("offline");
  };
  await h.toggle(1);
  assert.deepEqual(h.calls, []);
  h.player.playUri = original;
  await h.toggle(1);
  assert.deepEqual(h.calls, [uri(1)]);
});

test("closing during startup also silences a late confirmed start", async (t) => {
  const h = rig(t);
  const original = h.player.playUri.bind(h.player);
  let finish;
  h.player.playUri = (target) =>
    new Promise((resolve) => {
      finish = () => {
        original(target);
        resolve();
      };
    });
  const starting = h.toggle(1);
  h.detach();
  finish();
  await starting;
  assert.deepEqual(h.calls, [uri(1), "pause"]);
  assert.ok(!h.states.some(([, state]) => state === "playing"));
});

test("six-second play timeout allows retry and cleans up a late start", async (t) => {
  const h = rig(t);
  const original = h.player.playUri.bind(h.player);
  let finish;
  h.player.playUri = (target) =>
    new Promise((resolve) => {
      finish = () => {
        original(target);
        resolve();
      };
    });
  const starting = h.toggle(1);
  t.mock.timers.tick(6000);
  await starting;
  finish();
  await flush();
  assert.deepEqual(h.calls, [uri(1), "pause"]);
  h.player.playUri = original;
  await h.toggle(1);
  assert.deepEqual(h.calls, [uri(1), "pause", uri(1)]);
});

const artist = {
  name: "Fixture Artist",
  spotifyId: uri(3, "artist").split(":").at(-1),
};
const overview = (...tracks) => ({
  data: {
    artistUnion: {
      discography: { topTracks: { items: tracks.map((track) => ({ track })) } },
    },
  },
});
const search = (...tracks) => ({
  data: {
    searchV2: {
      tracksV2: { items: tracks.map((data) => ({ item: { data } })) },
    },
  },
});
const track = (n, name = artist.name) => ({
  uri: uri(n),
  playability: { playable: true },
  artists: {
    items: [
      { uri: uri(name === artist.name ? 3 : 99, "artist"), profile: { name } },
    ],
  },
});

test("overview uses installed definition, returns first playable ranked track", async () => {
  const definition = {};
  const api = {
    Definitions: { queryArtistOverview: definition },
    Request(def, vars) {
      assert.equal(def, definition);
      assert.deepEqual(vars, { uri: uri(3, "artist"), locale: "intl-tr" });
      return Promise.resolve(overview(track(1), track(2)));
    },
  };
  assert.equal(await artistTastingUri(api, artist, "intl-tr"), uri(1));
});

test("fallback ignores unplayable and unrelated results", async () => {
  const api = {
    async Request({ name }, vars) {
      if (name === "queryArtistOverview") throw Error("offline");
      assert.equal(name, "searchTracks");
      assert.deepEqual(vars, {
        searchTerm: artist.name,
        offset: 0,
        limit: 5,
        includeAudiobooks: false,
        includePreReleases: false,
        includeAuthors: false,
        numberOfTopResults: 5,
      });
      return search(
        track(1, "Someone Else"),
        { ...track(2), playability: { playable: false } },
        track(4),
      );
    },
  };
  assert.equal(await artistTastingUri(api, artist, ""), uri(4));
});

test("zero search results leave no button in the DOM", async (t) => {
  const h = rig(t);
  const api = {
    Request: async ({ name }) =>
      name === "queryArtistOverview" ? overview() : search(),
  };
  const children = [];
  const target = { appendChild: (node) => children.push(node) };
  const previous = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      dataset: {},
      setAttribute() {},
      addEventListener() {},
    }),
  };
  try {
    await mountTastingButton(
      target,
      artistTastingUri(api, artist, ""),
      artist.name,
      "tr",
      h.controller,
      () => true,
    );
    assert.equal(children.length, 0);
  } finally {
    globalThis.document = previous;
  }
});
