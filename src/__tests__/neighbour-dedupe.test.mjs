import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";

// 2.80.0 — one question, one flight.
//
// Judge report (HAKEM.md line 10): every `neighborTracks()` and every
// «Buradan devam et» (`reference`, `force: true`) started its own
// `readTrackFamily`, and «Yeniden dene» was unconstrained. Live (Jack, 2.75)
// one opening produced `steps` = 9× `overview` (345–966 ms) + 1× `family` —
// nine independent requests for the same seed.
//
// Born red on `WTG_SRC` (base commit) and green here:
//
//   git archive b26a1f5 src | tar -x -C /tmp/wtg280 && \
//   cp package.json /tmp/wtg280/ && ln -s $PWD/node_modules /tmp/wtg280/node_modules
//   WTG_SRC=/tmp/wtg280/src node --test src/__tests__/neighbour-dedupe.test.mjs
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
  hidden = false;
  lang = "";
  title = "";
  type = "";
  tabIndex = 0;
  style = { setProperty() {}, removeProperty() {} };
  classList = {
    toggle: () => {},
    add: () => {},
    remove: () => {},
    contains: () => false,
  };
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
    this.textContent = String(html).replace(/<[^>]*>/g, "");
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
  insertBefore(el, before) {
    el.remove();
    const at = before ? this.children.indexOf(before) : -1;
    if (at < 0) this.children.push(el);
    else this.children.splice(at, 0, el);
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
  toggleAttribute(name, force) {
    if (force === undefined) {
      if (this.attrs.has(name)) this.attrs.delete(name);
      else this.attrs.set(name, "");
    } else if (force) this.attrs.set(name, "");
    else this.attrs.delete(name);
    return this.attrs.has(name);
  }
  hasChildNodes() {
    return this.children.length > 0 || this.#text.length > 0;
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

const ID = (n) => String(n).padStart(22, "0");
const TRACK = `spotify:track:${ID(1)}`;
const ARTIST = `spotify:artist:${ID(9)}`;
const PEER_A = `spotify:artist:${ID(11)}`;
const PEER_B = `spotify:artist:${ID(12)}`;

/**
 * The host: a GraphQL layer that really answers (seed artist → two related
 * artists, each with top tracks) and a Deezer layer whose latency is the knob.
 * Every count below is a count of requests that really went out.
 */
function host({ overviewMs = 5, fetchMs = 20 } = {}) {
  const counters = { overview: 0, request: 0 };
  const signals = [];
  const store = new Map();
  const body = new El("body");
  globalThis.document = Object.assign(new El("document"), {
    body,
    activeElement: null,
    createElement: (tag) => new El(tag),
    addEventListener() {},
    removeEventListener() {},
    querySelector: () => null,
    querySelectorAll: () => [],
  });
  globalThis.window = Object.assign(new El("window"), {
    innerWidth: 1280,
    innerHeight: 900,
    addEventListener() {},
    removeEventListener() {},
    localStorage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
  });
  globalThis.getComputedStyle = () => ({ position: "relative" });
  globalThis.requestAnimationFrame = () => 0;

  const trackOf = (name, at) => ({
    uri: `spotify:track:${ID(500 + at)}`,
    name: `${name} ${at}`,
    playability: { playable: true },
    albumOfTrack: {
      uri: `spotify:album:${ID(300 + at)}`,
      name: `Album ${name}`,
      coverArt: { sources: [{ url: `https://i.scdn.co/image/c${at}` }] },
    },
    duration: { totalMilliseconds: 200_000 + at },
    artists: { items: [{ uri: PEER_A, profile: { name } }] },
  });
  const artistUnion = (uri, name, related = []) => ({
    __typename: "Artist",
    uri,
    profile: { name },
    visuals: {
      avatarImage: { sources: [{ url: `https://i.scdn.co/image/${name}` }] },
    },
    relatedContent: {
      relatedArtists: {
        items: related.map(([peerUri, peerName]) => ({
          __typename: "Artist",
          uri: peerUri,
          profile: { name: peerName },
          visuals: {
            avatarImage: {
              sources: [{ url: `https://i.scdn.co/image/${peerName}` }],
            },
          },
        })),
      },
    },
    discography: {
      topTracks: {
        items: [1, 2].map((at) => ({ track: trackOf(name, at) })),
      },
      albums: { items: [] },
    },
  });

  globalThis.Spicetify = {
    Player: {
      data: { item: item(), isPaused: true },
      playUri: async () => {},
      addEventListener() {},
    },
    Locale: { getUrlLocale: () => "tr" },
    showNotification: () => {},
    PopupModal: { display: () => {}, hide: () => {} },
    addToQueue: async () => {},
    GraphQL: {
      Definitions: {},
      Request: async (definition, vars) => {
        counters.request += 1;
        if (definition?.name !== "queryArtistOverview") return { data: {} };
        counters.overview += 1;
        await sleep(overviewMs);
        const uri = String(vars?.uri ?? "");
        if (uri === ARTIST)
          return {
            data: {
              artistUnion: artistUnion(ARTIST, "Nujabes", [
                [PEER_A, "Uyama Hiroto"],
                [PEER_B, "Flamingo Pier"],
              ]),
            },
          };
        const name = uri === PEER_A ? "Uyama Hiroto" : "Flamingo Pier";
        return { data: { artistUnion: artistUnion(uri, name) } };
      },
    },
  };
  globalThis.fetch = (url, init) =>
    new Promise((done, fail) => {
      const signal = init?.signal;
      if (signal) {
        signals.push(signal);
        signal.addEventListener("abort", () => fail(Error("aborted")), {
          once: true,
        });
      }
      const timer = setTimeout(() => {
        const body = String(url).includes("deezer")
          ? { data: [] }
          : { entities: {}, related: { artists: [] } };
        done({ ok: true, status: 200, json: async () => body });
      }, fetchMs);
      // Node must not be kept alive by a question nobody is waiting for.
      timer.unref?.();
    });
  return {
    counters,
    signals,
    storage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
  };
}

function item() {
  return {
    uri: TRACK,
    name: "Another Reflection",
    metadata: { title: "Another Reflection" },
    artists: [{ name: "Nujabes", uri: ARTIST }],
    album: { name: "Modal Soul", uri: `spotify:album:${ID(3)}` },
    duration: { milliseconds: 250_000 },
  };
}

function seedFor() {
  return {
    track: {
      artistId: ID(9),
      albumUri: `spotify:album:${ID(3)}`,
      title: "Another Reflection",
      artist: "Nujabes",
      artistNames: ["Nujabes"],
      album: "Modal Soul",
      durationMs: 250_000,
      uri: TRACK,
    },
    artist: { spotifyId: ID(9), name: "Nujabes", uri: ARTIST },
    artistIds: new Set([ID(9)]),
    albumUri: `spotify:album:${ID(3)}`,
  };
}

const { setupTrackActions } = await bundle(
  "app.tsx",
  "\nexport { setupTrackActions };",
);

const debug = () => globalThis.window.__wtgNeighborDebug;
const familySteps = () =>
  debug().steps.filter((step) => step.name === "family").length;
// The debug surface is module-wide, so every count below is a delta.
const snapshot = (env) => ({
  overview: env.counters.overview,
  family: familySteps(),
});
// One family answer asks the seed artist plus the two related artists.
const PER_FAMILY = 3;

/** One track's actions, with the screen's chip already as evidence. */
function setUp(env) {
  const container = new El("div");
  container.className = "main-trackInfo-genres";
  document.body.appendChild(container);
  const lifetime = new AbortController();
  const actions = setupTrackActions(
    container,
    item(),
    lifetime.signal,
    "tr",
    seedFor(),
    { fetch: (url, init) => globalThis.fetch(url, init), storage: env.storage },
  );
  actions.setGenres([{ name: "Hip-Hop/Rap", source: "Deezer" }]);
  return { actions, lifetime, container };
}

test("2.80: five asks for one seed are one request", async () => {
  const env = host();
  const { actions } = setUp(env);
  const neighbors = actions.shelf().actions.neighbors;
  // The live shape: the shelf, the deep ring and the first paint all ask at
  // once, before any answer exists.
  const before = snapshot(env);
  const answers = await Promise.all([
    neighbors(),
    neighbors(),
    neighbors(),
    neighbors(),
    neighbors(),
  ]);
  for (const rows of answers)
    assert.ok(rows.length >= 1, "every asker is answered");
  assert.equal(
    env.counters.overview - before.overview,
    PER_FAMILY,
    `the same seed asks the catalog once, not five times (asked ${env.counters.overview - before.overview}×)`,
  );
  assert.equal(
    familySteps() - before.family,
    1,
    "one flight, one family answer",
  );
  assert.equal(
    debug().calls,
    5,
    "`calls` still counts every ask (Jack's probe)",
  );
});

test("2.80: a retry while the question is in the air joins it", async () => {
  const env = host({ overviewMs: 40 });
  const { actions } = setUp(env);
  const neighbors = actions.shelf().actions.neighbors;
  const before = snapshot(env);
  const first = neighbors();
  await sleep(5);
  // «Yeniden dene» while the first question is still pending.
  const retry = neighbors(true);
  const [rows, retried] = await Promise.all([first, retry]);
  assert.ok(rows.length >= 1);
  assert.deepEqual(
    retried,
    rows,
    "the retry is answered by the flight it joined",
  );
  assert.equal(
    env.counters.overview - before.overview,
    PER_FAMILY,
    `force while in flight opens no second request (opened ${env.counters.overview - before.overview}×)`,
  );
});

test("2.80: a settled retry is not repeated inside the same second", async () => {
  const env = host();
  const { actions } = setUp(env);
  const neighbors = actions.shelf().actions.neighbors;
  const before = snapshot(env);
  await neighbors();
  assert.equal(env.counters.overview - before.overview, PER_FAMILY);
  // A real retry: the flight is gone, so `force` opens a new question.
  const rows = await neighbors(true);
  assert.equal(
    env.counters.overview - before.overview,
    PER_FAMILY * 2,
    "a settled retry really asks again",
  );
  // The same click arriving twice: still within the debounce window.
  const again = await neighbors(true);
  assert.equal(
    env.counters.overview - before.overview,
    PER_FAMILY * 2,
    `a second retry inside 1 s opens no request (opened ${env.counters.overview - before.overview}×)`,
  );
  assert.deepEqual(again, rows, "the debounced retry serves the answer it has");
  assert.equal(debug().lastReason, "retry-debounced");
});

test("2.80: a new seed aborts the flight it replaces", async () => {
  const env = host({ fetchMs: 400 });
  const { actions } = setUp(env);
  const reference = actions.shelf().actions.columns.reference;
  const trackA = {
    uri: `spotify:track:${ID(21)}`,
    name: "A",
    artist: "Nujabes",
  };
  const trackB = {
    uri: `spotify:track:${ID(22)}`,
    name: "B",
    artist: "Nujabes",
  };
  const first = reference(trackA);
  await sleep(40); // the Deezer request is out, still pending
  assert.ok(env.signals.length >= 1, "the first question really went out");
  assert.equal(env.signals[0].aborted, false);
  // The same column now asks about a different seed.
  const second = reference(trackB);
  assert.equal(
    env.signals[0].aborted,
    true,
    "the replaced flight is aborted at the request layer",
  );
  const [rowsA, rowsB] = await Promise.all([first, second]);
  assert.deepEqual(rowsA, [], "the abandoned seed answers nothing");
  assert.deepEqual(
    rowsB,
    [],
    "the catalog has nothing for the new seed either",
  );
});

test("2.80: the same reference seed twice is one flight", async () => {
  const env = host({ fetchMs: 60 });
  const { actions } = setUp(env);
  const reference = actions.shelf().actions.columns.reference;
  const track = {
    uri: `spotify:track:${ID(31)}`,
    name: "C",
    artist: "Nujabes",
  };
  const before = snapshot(env);
  await Promise.all([reference(track), reference(track), reference(track)]);
  assert.equal(
    familySteps() - before.family,
    1,
    "one reference seed asked three times is one family answer",
  );
  assert.equal(
    env.counters.overview - before.overview,
    0,
    "a reference seed with no artist overview asks none at all",
  );
});
