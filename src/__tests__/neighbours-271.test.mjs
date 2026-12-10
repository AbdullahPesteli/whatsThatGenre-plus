import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";

// 2.71.0 — «canlıda 0 komşu, 0 istek».
//
// 2.70 fixed the budgets and the live panel still wrote «no neighbours», while
// the whole 15 s window saw no request at all. A lookup that never asks is not
// a slow lookup: something *above* the catalog refused it. The two refusals
// that can survive a screenshot are the sticky `empty` verdict in the host and
// the shelf's own `fresh` verdict, which made a second opening a no-op.
//
// `WTG_SRC` runs this file against another tree (the base commit), so «red
// before, green after» is one command instead of a claim:
//
//   git archive 5073a57 src | tar -x -C /tmp/base
//   WTG_SRC=/tmp/base/src node --test src/__tests__/neighbours-271.test.mjs
const srcRoot = process.env.WTG_SRC
  ? resolve(process.env.WTG_SRC)
  : fileURLToPath(new URL("..", import.meta.url));
const workRoot = resolve(srcRoot, "..");

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function bundle(entry, inject = "") {
  const { outputFiles } = await build({
    absWorkingDir: workRoot,
    entryPoints: [resolve(srcRoot, entry)],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    target: "es2022",
    loader: { ".scss": "text" },
    plugins: inject
      ? [
          {
            name: "expose-entry",
            setup(builder) {
              builder.onLoad(
                {
                  filter: new RegExp(
                    entry.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$",
                  ),
                },
                async ({ path }) => ({
                  contents: (await readFile(path, "utf8")) + inject,
                  loader: entry.endsWith(".tsx") ? "tsx" : "ts",
                }),
              );
            },
          },
        ]
      : [],
  });
  return import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].contents).toString("base64")
  );
}

// ── host/DOM primitives: only what the production path actually touches ──────
class El extends EventTarget {
  children = [];
  parentElement = null;
  dataset = {};
  attrs = new Map();
  className = "";
  style = { setProperty() {}, removeProperty() {} };
  classList = { toggle() {} };
  #text = "";
  constructor(tag) {
    super();
    this.tagName = tag;
  }
  get textContent() {
    return this.#text + this.children.map((el) => el.textContent).join("");
  }
  set textContent(text) {
    this.children = [];
    this.#text = String(text);
  }
  set innerHTML(html) {
    this.textContent = html.replace(/<[^>]*>/g, "");
  }
  append(...items) {
    for (const item of items)
      if (item instanceof El) this.appendChild(item);
      else this.#text += String(item);
  }
  appendChild(el) {
    el.remove();
    this.children.push(el);
    el.parentElement = this;
    return el;
  }
  remove() {
    const parent = this.parentElement;
    if (!parent) return;
    parent.children.splice(parent.children.indexOf(this), 1);
    this.parentElement = null;
  }
  replaceChildren(...items) {
    for (const child of [...this.children]) child.remove();
    this.#text = "";
    this.append(...items);
  }
  setAttribute(name, value) {
    this.attrs.set(name, String(value));
  }
  getAttribute(name) {
    return this.attrs.get(name) ?? null;
  }
  removeAttribute(name) {
    this.attrs.delete(name);
  }
  hasAttribute(name) {
    return this.attrs.has(name);
  }
  matches(selector) {
    return selector.startsWith(".")
      ? this.className.split(/\s+/).includes(selector.slice(1))
      : selector === this.tagName;
  }
  closest(selector) {
    return this.matches(selector)
      ? this
      : (this.parentElement?.closest(selector) ?? null);
  }
  *descendants() {
    for (const child of this.children) {
      yield child;
      yield* child.descendants();
    }
  }
  querySelectorAll(selector) {
    return [...this.descendants()].filter((el) => el.matches(selector));
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  contains(el) {
    return el === this || [...this.descendants()].includes(el);
  }
  get childElementCount() {
    return this.children.length;
  }
  get isConnected() {
    return globalThis.document?.body?.contains(this) ?? false;
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
  }
  focus() {
    if (globalThis.document) globalThis.document.activeElement = this;
  }
  click() {
    this.dispatchEvent(new Event("click", { cancelable: true }));
  }
}

const TRACK = `spotify:track:${"a".repeat(22)}`;
const ARTIST = `spotify:artist:${"b".repeat(22)}`;

/** A Spicetify host whose GraphQL answers «nothing related», with a counter. */
function host() {
  const counters = { graphql: 0, fetch: 0 };
  const store = new Map();
  const body = new El("body");
  globalThis.document = Object.assign(new El("document"), {
    body,
    activeElement: null,
    createElement: (tag) => new El(tag),
  });
  globalThis.window = Object.assign(new El("window"), {
    innerWidth: 1280,
    innerHeight: 900,
  });
  globalThis.getComputedStyle = () => ({ position: "relative" });
  globalThis.requestAnimationFrame = () => 0;
  const player = {
    data: { item: { uri: TRACK }, isPaused: true },
    playUri: async () => {},
  };
  globalThis.Spicetify = {
    Player: player,
    Locale: { getUrlLocale: () => "tr" },
    showNotification: () => {},
    PopupModal: { display: () => {} },
    addToQueue: async () => {},
    GraphQL: {
      Definitions: {},
      Request: async (definition, vars) => {
        counters.graphql += 1;
        const id = /spotify:artist:([A-Za-z0-9]{22})/.exec(
          String(vars?.uri ?? ""),
        )?.[1];
        return {
          data: {
            artistUnion: {
              __typename: "Artist",
              ...(id ? { uri: `spotify:artist:${id}` } : {}),
              profile: { name: "Nujabes" },
              discography: {
                topTracks: { items: [] },
                albums: { items: [] },
              },
              relatedContent: { relatedArtists: { items: [] } },
            },
          },
        };
      },
    },
  };
  globalThis.fetch = async () => {
    counters.fetch += 1;
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return {
    counters,
    storage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
    container: (() => {
      const node = new El("div");
      node.className = "main-trackInfo-genres";
      body.appendChild(node);
      return node;
    })(),
  };
}

function seedFor() {
  return {
    track: {
      artistId: ARTIST.slice(15),
      albumUri: `spotify:album:${"c".repeat(22)}`,
      title: "Another Reflection",
      artist: "Nujabes",
      artistNames: ["Nujabes"],
      album: "Modal Soul",
      durationMs: 250_000,
      uri: TRACK,
    },
    artist: { spotifyId: ARTIST.slice(15), name: "Nujabes", uri: ARTIST },
    artistIds: new Set([ARTIST.slice(15)]),
    albumUri: `spotify:album:${"c".repeat(22)}`,
  };
}

/** The playing item; the host genre is the evidence the ask is gated on. */
function item() {
  return {
    uri: TRACK,
    name: "Another Reflection",
    metadata: { genre: "Hip-Hop/Rap", title: "Another Reflection" },
    artists: [{ name: "Nujabes", uri: ARTIST }],
    album: { name: "Modal Soul", uri: `spotify:album:${"c".repeat(22)}` },
    duration: { milliseconds: 250_000 },
  };
}

const { setupTrackActions } = await bundle(
  "app.tsx",
  "\nexport { setupTrackActions };",
);

/**
 * One track's neighbor path with no catalog answer: the first ask comes back
 * empty, which is exactly the live shape (definition present, no rows).
 */
async function neighborPath() {
  const env = host();
  const lifetime = new AbortController();
  const actions = setupTrackActions(
    env.container,
    item(),
    lifetime.signal,
    "tr",
    seedFor(),
    {
      fetch: (url, init) => globalThis.fetch(url, init),
      storage: env.storage,
    },
  );
  const neighbors = actions.shelf().actions.neighbors;
  assert.equal(typeof neighbors, "function", "the host exposes the lookup");
  return { ...env, actions, neighbors };
}

test("2.71 neigbours: the answer is empty, and the path is measurable", async () => {
  const env = await neighborPath();
  const first = await env.neighbors();
  assert.deepEqual(first, [], "no catalog rows for a bare artist");
  assert.equal(env.counters.graphql > 0, true, "the first ask asked");

  const debug = globalThis.window.__wtgNeighborDebug;
  assert.ok(debug, "window.__wtgNeighborDebug is published without a flag");
  // The published object is per bundle and lives across tests: only its shape
  // and its *last* question are asserted here.
  for (const key of [
    "calls",
    "lastReason",
    "steps",
    "canDeep",
    "empty",
    "hasGenres",
    "validTrack",
    "title",
    "evidenceCount",
    "lastResultTracks",
  ])
    assert.equal(key in debug, true, `debug carries ${key}`);
  assert.equal(typeof debug.calls, "number");
  assert.equal(debug.calls >= 1, true);
  assert.equal(debug.lastReason, "empty");
  assert.equal(debug.title, "Another Reflection");
  assert.equal(debug.validTrack, true);
  assert.equal(debug.hasGenres, true);
  assert.equal(debug.evidenceCount, 1);
  assert.equal(debug.lastResultTracks, 0);
  assert.ok(Array.isArray(debug.steps), "steps is the timeline");
  assert.equal(
    debug.steps.some((step) => step.name === "family"),
    true,
    "readTrackFamily publishes its own final row count",
  );
  for (const step of debug.steps) {
    for (const key of ["name", "ms", "rows"]) assert.equal(key in step, true);
  }
});

test("2.71 neighbours: an empty answer does not silence the next opening", async () => {
  const env = await neighborPath();
  assert.deepEqual(await env.neighbors(), [], "first opening: nothing");
  const afterFirst = env.counters.graphql;

  // The flyout was closed and opened again — the same track, the same genres.
  // This is the live gesture: read the panel, reopen, «Yeniden dene».
  const second = await env.neighbors();
  assert.deepEqual(second, [], "the catalog still has no rows");
  assert.equal(
    env.counters.graphql > afterFirst,
    true,
    "the second opening asked the catalog again (a sticky empty verdict would not)",
  );
  assert.equal(
    globalThis.window.__wtgNeighborDebug.lastReason,
    "empty",
    "and the panel can say why it is empty",
  );
});

test("2.71 neighbours: a retry is a new question even after an empty answer", async () => {
  const env = await neighborPath();
  await env.neighbors();
  const afterFirst = env.counters.graphql;
  const callsBefore = globalThis.window.__wtgNeighborDebug.calls;
  await env.neighbors(true); // the flyout's «Yeniden dene»
  assert.equal(
    env.counters.graphql > afterFirst,
    true,
    "retry skips the empty verdict and asks again",
  );
  assert.equal(
    globalThis.window.__wtgNeighborDebug.calls,
    callsBefore + 1,
    "the retry is one recorded ask",
  );
});

test("2.71 neighbours: a stale container is named, not silently empty", async () => {
  const env = await neighborPath();
  env.container.remove(); // Spotify redrew its shell: this closure is stale
  const before = globalThis.window.__wtgNeighborDebug.calls;
  assert.deepEqual(await env.neighbors(), []);
  const debug = globalThis.window.__wtgNeighborDebug;
  assert.equal(debug.calls, before + 1, "the ask is still recorded");
  assert.equal(
    debug.lastReason,
    "stale",
    "and the reason is the stale seed, not «no neighbours»",
  );
});

// ── the shelf's own verdict: a reopening must ask, a dead lookup must end ────
const { shelfDom, flush, shelfModel } = await import("./shelf-harness.mjs");
const { createShelf } = await bundle("shelf.ts");

function shelfWith(t, extra, options) {
  const dom = shelfDom(t);
  const shelf = createShelf(() => dom.storage, options);
  shelf.show(true);
  shelf.setModel(shelfModel(TRACK, ["Hip-Hop/Rap"], extra));
  return { dom, shelf, toggle: () => shelf.root.find("wtg-shelf-toggle") };
}

test("2.71 shelf: reopening a flyout that has no rows asks the host again", async (t) => {
  let calls = 0;
  const f = shelfWith(t, {
    neighbors: async () => {
      calls += 1;
      return [];
    },
  });
  f.toggle().click();
  await flush();
  assert.equal(calls, 1, "the first opening asks once");
  f.toggle().click(); // close
  await flush();
  f.toggle().click(); // open again — the live gesture that showed 0 rows
  await flush();
  assert.equal(
    calls,
    2,
    "the second opening asks again instead of reusing «none»",
  );
});

test("2.71 shelf: a lookup that never lands stops claiming to load", async (t) => {
  let calls = 0;
  const f = shelfWith(
    t,
    {
      neighbors: () => {
        calls += 1;
        return new Promise(() => {}); // a promise that never settles
      },
    },
    { stallMs: 20 },
  );
  f.toggle().click();
  await flush();
  assert.ok(
    f.shelf.root.querySelector(".wtg-shelf-skel"),
    "the panel waits on a skeleton while the answer is due",
  );
  await sleep(80);
  assert.equal(
    f.shelf.root.querySelector(".wtg-shelf-skel"),
    null,
    "the skeleton is gone: a dead lookup is not a lookup in progress",
  );
  const retry = f.shelf.root.querySelector(".wtg-shelf-retry");
  assert.ok(retry, "the missing line offers its retry");
  retry.click();
  await flush();
  assert.equal(calls, 2, "and the retry really asks");
});
