import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { withLiveLoop } from "./_keepalive.mjs";
import { readFile } from "node:fs/promises";

// 2.75.0 — the genre chip on screen never reached the neighbour path.
//
// Live measurement (Jack, 2.71 installed, CDP, Nujabes – «Another Reflection»):
//
//   __wtgNeighborDebug = { calls: 1, lastReason: "no-genres", hasGenres: false,
//     evidenceCount: 0, lastResultTracks: 0, steps: [] }
//
// while the flyout showed the chip «Hip-Hop/Rap · DEEZER». The neighbour path
// was gated on `evidence`, and `paint()` fed that array from the *track's own*
// lookup result only: `result?.genres`. With no track answer the array stayed
// empty even though the screen had a chip — the artist/Deezer path never became
// evidence. The 2.69/2.70/2.71 headless tests all seeded a track genre in the
// item metadata (`item.metadata.genre`), so they never saw the shape.
//
// Born red on `WTG_SRC` (base commit) and green here:
//
//   git archive <base> src | tar -x -C /tmp/wtg275 && \
//   cp package.json /tmp/wtg275/ && ln -s $PWD/node_modules /tmp/wtg275/node_modules
//   WTG_SRC=/tmp/wtg275/src node --test src/__tests__/neighbours-275.test.mjs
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
const SIBLING = `spotify:track:${ID(2)}`;
const ARTIST = `spotify:artist:${ID(9)}`;
const ARTIST_GENRES_KEY = "wtg:artist-genres:v1";

/**
 * The live shape: the artist already carries a Deezer genre from a *different*
 * recording, and this track's own lookup has nothing. No host metadata genre —
 * that is exactly what made the headless tests blind.
 */
function host() {
  const counters = { graphql: 0, fetch: 0 };
  const store = new Map([
    [
      ARTIST_GENRES_KEY,
      JSON.stringify({
        [ID(9)]: {
          [SIBLING]: {
            at: Date.now() - 60_000,
            result: {
              genres: ["Hip-Hop/Rap"],
              source: "Deezer",
              confidence: 0.95,
            },
          },
        },
      }),
    ],
  ]);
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
      // The catalog answers «nothing related» — the live shape of an empty
      // answer; what matters is whether the question was asked at all.
      Request: async () => {
        counters.graphql += 1;
        return {
          data: {
            artistUnion: {
              __typename: "Artist",
              profile: { name: "Nujabes" },
              discography: { topTracks: { items: [] }, albums: { items: [] } },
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
  };
}

/** The playing item — no `metadata.genre`, no `artists[].genres`. */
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

function seedFor(artistId = ID(9)) {
  return {
    track: {
      artistId,
      albumUri: `spotify:album:${ID(3)}`,
      title: "Another Reflection",
      artist: "Nujabes",
      artistNames: ["Nujabes"],
      album: "Modal Soul",
      durationMs: 250_000,
      uri: TRACK,
    },
    artist: { spotifyId: artistId, name: "Nujabes", uri: ARTIST },
    artistIds: new Set([artistId]),
    albumUri: `spotify:album:${ID(3)}`,
  };
}

const { setupTrackActions, injectGenres, mountShelf } = await bundle(
  "app.tsx",
  "\nexport { setupTrackActions, injectGenres, mountShelf };",
);

const debug = () => globalThis.window.__wtgNeighborDebug;

/** The screen's own chip row, exactly as the flyout draws it. */
function screenChips(container) {
  return container
    .querySelectorAll(".genre-tag")
    .map((tag) => tag.getAttribute("genre"))
    .filter(Boolean);
}

test("2.75: the chip on screen is evidence — the ask is not «no genres»", async () => {
  const env = host();
  const shelf = mountShelf();
  const container = shelf.row;
  document.body.appendChild(container);
  // The full screen path: paint() sees no track answer and a Deezer chip.
  await injectGenres(container);

  const chips = screenChips(container);
  assert.ok(
    chips.includes("Hip-Hop/Rap"),
    `the flyout shows the artist/Deezer chip (got ${JSON.stringify(chips)})`,
  );
  assert.equal(
    debug().hasGenres,
    true,
    "a screen with a genre chip is never «no genres»",
  );
  assert.ok(debug().evidenceCount >= 1, "the chip is part of the evidence");

  // Open the flyout: the neighbour lookup runs.
  shelf.select("Hip-Hop/Rap");
  await sleep(50);
  assert.ok(env.counters.graphql > 0, "the neighbour provider was asked");
  assert.notEqual(
    debug().lastReason,
    "no-genres",
    "the panel can no longer claim there were no genres",
  );
});

test("2.75: a chip that arrives after the ask still gets its question", async () => {
  const env = host();
  const container = new El("div");
  container.className = "main-trackInfo-genres";
  document.body.appendChild(container);
  // No sibling observation for this artist: at setup there is no chip at all.
  const lateItem = {
    ...item(),
    artists: [{ name: "Nobody", uri: `spotify:artist:${ID(77)}` }],
  };
  const lifetime = new AbortController();
  const actions = setupTrackActions(
    container,
    lateItem,
    lifetime.signal,
    "tr",
    seedFor(ID(77)),
    { fetch: (url, init) => globalThis.fetch(url, init), storage: env.storage },
  );
  // The first question goes out before any genre is known…
  const pending = actions.shelf().actions.neighbors();
  await sleep(120);
  // …and the genre lands late (the chips path calls setGenres with it).
  actions.setGenres([{ name: "Hip-Hop/Rap", source: "Deezer" }]);
  const rows = await pending;
  assert.deepEqual(rows, [], "the catalog still has nothing to show");
  assert.ok(
    env.counters.graphql > 0,
    "the pending question waited for the late chip instead of dying",
  );
  assert.equal(debug().hasGenres, true);
  assert.notEqual(debug().lastReason, "no-genres");
});

test("2.75: no chip and no genre still answers honestly", async () => {
  const env = host();
  // A different artist: no sibling observation, so there is no chip at all.
  globalThis.Spicetify.Player.data.item = {
    ...item(),
    artists: [{ name: "Nobody", uri: `spotify:artist:${ID(77)}` }],
  };
  const container = new El("div");
  container.className = "main-trackInfo-genres";
  document.body.appendChild(container);
  const actions = setupTrackActions(
    container,
    globalThis.Spicetify.Player.data.item,
    new AbortController().signal,
    "tr",
    seedFor(ID(77)),
    { fetch: (url, init) => globalThis.fetch(url, init), storage: env.storage },
  );
  // No chip will ever arrive for this artist, so the answer is the product's
  // own bounded wait (4000 ms, armed with an unref'd timer). Keep the process
  // alive for it: under `node --test` on Node 22 the loop would otherwise drain
  // and the runner would cancel the test before the deadline fires. Assertions
  // and the budget itself are untouched.
  const rows = await withLiveLoop(actions.shelf().actions.neighbors());
  assert.deepEqual(rows, []);
  assert.equal(debug().hasGenres, false);
  assert.equal(debug().lastReason, "no-genres", "and it says so");
  assert.equal(
    env.counters.graphql,
    0,
    "with no genre there is nothing to ask",
  );
});
