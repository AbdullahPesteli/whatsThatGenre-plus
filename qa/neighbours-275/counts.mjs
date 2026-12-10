import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { readFile, writeFile, mkdir } from "node:fs/promises";

// 2.75.0 — 2.69's five-track count, rerun in the live shape: the track's own
// lookup answers nothing and the ONLY genre on screen is the artist/Deezer
// chip. 2.69's headless fixture gave every item a `metadata.genre`, which the
// neighbour path read as evidence; the live client had no such thing and the
// path answered «no-genres» with zero requests while the flyout showed a chip.
//
//   WTG_SRC=<tree>/src node qa/neighbours-275/counts.mjs <label>
//
// Prints one JSON row per track and writes qa/neighbours-275/counts-<label>.json.
const srcRoot = process.env.WTG_SRC
  ? resolve(process.env.WTG_SRC)
  : fileURLToPath(new URL("../../src", import.meta.url));
const workRoot = resolve(srcRoot, "..");
const label = process.argv[2] ?? "candidate";
const outDir = fileURLToPath(new URL(".", import.meta.url));

const recorded = JSON.parse(
  await readFile(
    new URL("../fixtures/deezer-nujabes-recorded.json", import.meta.url),
    "utf8",
  ),
);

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

class El extends EventTarget {
  children = [];
  parentElement = null;
  dataset = {};
  attrs = new Map();
  className = "";
  style = { setProperty() {}, removeProperty() {} };
  classList = { toggle() {}, add() {}, remove() {}, contains: () => false };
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
    if (force) this.attrs.set(name, "");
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

const pad = (n) => String(n).padStart(22, "0");
const TRACKS = [1, 2, 3, 4, 5].map((n) => `spotify:track:${pad(100 + n)}`);
const ARTIST_ID = pad(9);
const ARTIST = `spotify:artist:${ARTIST_ID}`;
const ARTIST_GENRES_KEY = "wtg:artist-genres:v1";

function installHost() {
  const counters = { graphql: 0, fetch: 0, overview: 0 };
  const store = new Map();
  const names = recorded.related.body.data.map((row) => row.name);
  const ids = new Map(names.map((name, at) => [name, pad(700 + at)]));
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
  });
  globalThis.getComputedStyle = () => ({ position: "relative" });
  globalThis.requestAnimationFrame = () => 0;
  globalThis.Spicetify = {
    Player: {
      data: { item: undefined, isPaused: true },
      playUri: async () => {},
      addEventListener() {},
    },
    Locale: { getUrlLocale: () => "tr" },
    showNotification: () => {},
    PopupModal: { display: () => {}, hide: () => {} },
    addToQueue: async () => {},
    // The catalog: each artist's overview answers five top tracks, exactly as
    // 2.69's fixture did — the rows exist, the question is whether they are
    // ever asked for.
    GraphQL: {
      Definitions: {},
      Request: async (definition, vars) => {
        counters.graphql += 1;
        if (definition.name === "searchArtists") {
          const hit = ids.get(vars.searchTerm);
          return {
            data: {
              searchV2: {
                artists: {
                  items: hit
                    ? [
                        {
                          data: {
                            __typename: "Artist",
                            uri: `spotify:artist:${hit}`,
                            profile: { name: vars.searchTerm },
                            stats: { monthlyListeners: 90000 },
                          },
                        },
                      ]
                    : [],
                },
              },
            },
          };
        }
        if (definition.name === "queryArtistOverview") {
          counters.overview += 1;
          const name = String(vars.uri).split(":").at(-1);
          return {
            data: {
              artistUnion: {
                uri: vars.uri,
                profile: { name: `Artist ${name}` },
                relatedContent: { relatedArtists: { items: [] } },
                discography: {
                  topTracks: {
                    items: [1, 2, 3, 4, 5].map((i) => ({
                      track: {
                        uri: `spotify:track:${pad(Number(name.slice(-4)) * 10 + i)}`,
                        name: `Track ${name}.${i}`,
                      },
                    })),
                  },
                  albums: { items: [] },
                },
              },
            },
          };
        }
        return { data: { searchV2: { tracksV2: { items: [] } } } };
      },
    },
  };
  globalThis.fetch = async (address) => {
    counters.fetch += 1;
    const { pathname } = new URL(String(address));
    if (pathname === "/search/artist")
      return Response.json(recorded.search.body);
    if (/^\/artist\/\d+\/related$/.test(pathname))
      return Response.json(recorded.related.body);
    return Response.json({});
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

/** The live shape: no `metadata.genre`, one Deezer chip from a sibling track. */
function item(uri, seedUri) {
  return {
    uri,
    name: "Another Reflection",
    metadata: { title: "Another Reflection" },
    artists: [{ name: "Nujabes", uri: ARTIST }],
    album: { name: "Modal Soul", uri: `spotify:album:${pad(3)}` },
    duration: { milliseconds: 250_000 },
    sibling: seedUri,
  };
}

function seedFor(uri) {
  return {
    track: {
      artistId: ARTIST_ID,
      albumUri: `spotify:album:${pad(3)}`,
      title: "Another Reflection",
      artist: "Nujabes",
      artistNames: ["Nujabes"],
      album: "Modal Soul",
      durationMs: 250_000,
      uri,
    },
    artist: { spotifyId: ARTIST_ID, name: "Nujabes", uri: ARTIST },
    artistIds: new Set([ARTIST_ID]),
    albumUri: `spotify:album:${pad(3)}`,
  };
}

const { setupTrackActions } = await bundle(
  "app.tsx",
  "\nexport { setupTrackActions };",
);

const rows = [];
for (const [index, uri] of TRACKS.entries()) {
  const env = installHost();
  // One chip per track: the artist store holds a Deezer observation for a
  // *sibling* recording. This is the only genre the screen has.
  const sibling = TRACKS[(index + 1) % TRACKS.length];
  env.storage.setItem(
    ARTIST_GENRES_KEY,
    JSON.stringify({
      [ARTIST_ID]: {
        [sibling]: {
          at: Date.now() - 60_000,
          result: {
            genres: ["Hip-Hop/Rap"],
            source: "Deezer",
            confidence: 0.95,
          },
        },
      },
    }),
  );
  const playing = item(uri, sibling);
  globalThis.Spicetify.Player.data.item = playing;
  const container = new El("div");
  container.className = "main-trackInfo-genres";
  globalThis.document.body.appendChild(container);
  const actions = setupTrackActions(
    container,
    playing,
    new AbortController().signal,
    "tr",
    seedFor(uri),
    {
      fetch: (address, init) => globalThis.fetch(address, init),
      storage: env.storage,
    },
  );
  const rowsOut = await actions.shelf().actions.neighbors();
  const debug = globalThis.window.__wtgNeighborDebug ?? {};
  rows.push({
    track: index + 1,
    uri,
    chip: "Hip-Hop/Rap · Deezer",
    hasGenres: debug.hasGenres,
    evidenceCount: debug.evidenceCount,
    lastReason: debug.lastReason,
    requests: { graphql: env.counters.graphql, fetch: env.counters.fetch },
    rows: rowsOut.length,
    firstRow: rowsOut[0]?.name ?? null,
  });
}

const summary = {
  label,
  tracks: rows.length,
  asked: rows.filter((row) => row.requests.graphql > 0).length,
  withGenres: rows.filter((row) => row.hasGenres).length,
  rowsTotal: rows.reduce((sum, row) => sum + row.rows, 0),
  rows,
};
await mkdir(outDir, { recursive: true });
await writeFile(
  resolve(outDir, `counts-${label}.json`),
  JSON.stringify(summary, null, 2) + "\n",
);
console.log(JSON.stringify(summary.summary ?? summary));
