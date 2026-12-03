import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const mutant = process.env.WTG_MUTANT;
const mutations = {
  "m1-genre-name": [
    "sources/genre-discovery.ts",
    "  if (label === term) return true;",
    "",
  ],
  "m2-exact-name": [
    "sources/genre-discovery.ts",
    "recommendationName(candidate) === key",
    "recommendationName(candidate).startsWith(key)",
  ],
  "m3-listener-floor": [
    "sources/genre-discovery.ts",
    "count === undefined || count >= 1000 ? row : undefined",
    "row",
  ],
  "m4-uri-kind": [
    "sources/genre-discovery.ts",
    "^spotify:${kind}:([a-zA-Z0-9]{22})$",
    "^spotify:[a-z]+:([a-zA-Z0-9]{22})$",
  ],
  "official-match": [
    "sources/discovery-extras.ts",
    "?.ids.get(key)",
    "?.ids.values().next().value",
  ],
  "official-ttl": [
    "sources/discovery-extras.ts",
    "7 * 86400_000",
    "8 * 86400_000",
  ],
  "curator-owner": [
    "sources/discovery-extras.ts",
    '["spotify", "thesoundsofspotify"].includes(',
    '["unrelated"].includes(',
  ],
  "related-limit": [
    "app.tsx",
    "related.append(...rows.slice(0, initialLimit).map(createRow));",
    "related.append(...rows.map(createRow));",
  ],
  "related-name": [
    "sources/discovery-extras.ts",
    "clean(data.profile?.name) !== clean(artist.name)",
    "!clean(data.profile?.name).startsWith(clean(artist.name))",
  ],
  "related-empty-grid": ["app.tsx", "if (result.related.length)", "if (true)"],
  "related-no-navigation": [
    "app.tsx",
    'infoLink(\n      "",\n      `spotify:artist:${artist.spotifyId}`,\n      `/artist/${artist.spotifyId}`,\n    )',
    'infoLink("", `spotify:artist:${artist.spotifyId}`)',
  ],
  "radio-target": [
    "app.tsx",
    "history.push!(`/playlist/${playlist}`)",
    "history.push!(`/artist/${artist.spotifyId}`)",
  ],
  "radio-error-hidden": [
    "app.tsx",
    'status.textContent = tr("Could not open artist radio", lang);',
    'status.textContent = "";',
  ],
  fallback: [
    "app.tsx",
    "const info = found ?? fallback;",
    "if (!found?.description) return; const info = found ?? fallback;",
  ],
  language: [
    "app.tsx",
    "const lang = currentLang(safeStorage());\n  const oneLiner",
    'const lang = "en";\n  const oneLiner',
  ],
  thrown: ["sources/genre-info.ts", "blocked = true;", "throw error;"],
  literal: ["app.tsx", "desc.textContent =", "desc.innerHTML ="],
  cache: ["sources/genre-info.ts", "if (raw) {", "if (false && raw) {"],
  stale: ["app.tsx", "requestId === genreRequestId &&", ""],
  playlist: [
    "app.tsx",
    "for (const item of search?.playlists?.items ?? []) {",
    'Spicetify.showNotification("Missing playlist", true); for (const item of search?.playlists?.items ?? []) {',
  ],
  timeout: [
    "sources/genre-info.ts",
    "const deadline = AbortSignal.timeout(12000);",
    "const deadline = new AbortController().signal;",
  ],
  variants: [
    "sources/genre-info.ts",
    "const variants = [",
    "return [raw]; const variants = [",
  ],
  initials: [
    "app.tsx",
    "circle.textContent = fallback;",
    "circle.dataset.initial = fallback;",
  ],
};
const { outputFiles } = await build({
  absWorkingDir: root,
  stdin: {
    contents: `export {clickGenreTag, fetchSpotifyPlaylistURI} from './src/app.tsx';
      export {resetGenreInfoStateForTests} from './src/sources/genre-info.ts';`,
    resolveDir: root,
  },
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  loader: { ".scss": "text" },
  plugins: [
    {
      name: "genre-proof",
      setup(build) {
        build.onLoad({ filter: /\.(ts|tsx)$/ }, async ({ path }) => {
          const relative = path.split("/src/").at(-1);
          if (process.env.WTG_BASELINE && relative === "app.tsx") {
            const contents = execFileSync(
              "git",
              ["show", `${process.env.WTG_BASELINE}:src/app.tsx`],
              { cwd: root, encoding: "utf8" },
            );
            return {
              loader: "tsx",
              contents:
                contents + "\nexport {clickGenreTag, fetchSpotifyPlaylistURI};",
            };
          }
          if (mutations[mutant]?.[0] !== relative) return;
          const { readFile } = await import("node:fs/promises");
          const original = await readFile(path, "utf8");
          const [, from, to] = mutations[mutant];
          assert.equal(
            original.split(from).length,
            2,
            `mutation anchor ${mutant}`,
          );
          return {
            loader: relative.endsWith("tsx") ? "tsx" : "ts",
            contents: original.replace(from, to),
          };
        });
      },
    },
  ],
});
const { clickGenreTag, fetchSpotifyPlaylistURI, resetGenreInfoStateForTests } =
  await import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].text).toString("base64")
  );

test.beforeEach(() => resetGenreInfoStateForTests());

// Only the host boundary is stubbed. The DOM double keeps literal text and markup
// operations distinct. The independent Chrome harness exercises the native DOM.
class Node {
  children = [];
  attrs = {};
  events = {};
  dataset = {};
  className = "";
  raw = "";
  classList = {
    add: (...tokens) => {
      this.className = [
        ...new Set([...this.className.split(/\s+/).filter(Boolean), ...tokens]),
      ].join(" ");
    },
  };
  constructor(tag) {
    this.tag = tag;
  }
  set textContent(str) {
    this.children = [String(str)];
  }
  get textContent() {
    return this.children
      .map((x) => (typeof x === "string" ? x : x.textContent))
      .join("");
  }
  set innerHTML(str) {
    this.raw = str;
    this.children = [];
  }
  append(...children) {
    for (const child of children)
      if (child instanceof Node) child.parentNode = this;
    this.children.push(...children);
  }
  appendChild(child) {
    this.append(child);
    return child;
  }
  replaceChildren(...children) {
    this.children = [];
    this.append(...children);
  }
  prepend(child) {
    child.parentNode = this;
    this.children.unshift(child);
  }
  before(sibling) {
    sibling.parentNode = this.parentNode;
    const siblings = this.parentNode.children;
    siblings.splice(siblings.indexOf(this), 0, sibling);
  }
  remove() {
    if (this.parentNode)
      this.parentNode.children = this.parentNode.children.filter(
        (child) => child !== this,
      );
  }
  setAttribute(k, v) {
    this.attrs[k] = v;
  }
  removeAttribute(k) {
    delete this.attrs[k];
  }
  addEventListener(k, fn) {
    this.events[k] = fn;
  }
  contains(node) {
    return [...this.walk()].includes(node);
  }
  matches(selector) {
    return this.closest(selector) === this;
  }
  closest(selector) {
    if (selector !== "button.wtg-info-related-artist[data-artist-id]") return;
    for (let node = this; node; node = node.parentNode) {
      if (
        node.tag === "button" &&
        node.className === "wtg-info-related-artist" &&
        node.dataset.artistId
      )
        return node;
    }
  }
  async click(target = this) {
    const path = [];
    for (let node = this; node; node = node.parentNode) path.push(node);
    let stopped = false;
    const event = {
      target,
      composedPath: () => path.slice(),
      preventDefault() {},
      stopPropagation: () => (stopped = true),
    };
    for (const node of path) {
      await node.events.click?.(event);
      if (stopped) break;
    }
  }
  focus() {
    document.activeElement = this;
  }
  scrollIntoView(options) {
    this.scrollOptions = options;
  }
  querySelector(selector) {
    return [...this.walk()].find(
      (node) => node.className === selector.slice(1),
    );
  }
  *walk() {
    yield this;
    for (const child of this.children)
      if (child instanceof Node) yield* child.walk();
  }
}
const ok = (data) => new Response(JSON.stringify(data));
const miss = () => new Response(null, { status: 404 });
let serial = 0;
function setup({
  lang = "en",
  fetch = async () => miss(),
  cosmos = async () => ({ artists: { items: [] }, playlists: { items: [] } }),
  graphql,
  platform,
  official = () => ok([]),
} = {}) {
  const calls = [],
    alerts = [],
    modals = [],
    store = new Map();
  let hides = 0;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
      removeItem: (key) => store.delete(key),
    },
  });
  globalThis.document = {
    createElement: (tag) => new Node(tag),
    createElementNS: (namespaceURI, tag) =>
      Object.assign(new Node(tag), { namespaceURI }),
  };
  globalThis.window = { localStorage: globalThis.localStorage };
  globalThis.Spicetify = {
    Locale: { getLocale: () => lang },
    PopupModal: { display: (modal) => modals.push(modal), hide: () => hides++ },
    CosmosAsync: { get: cosmos },
    GraphQL: graphql,
    Platform: platform,
    showNotification: (...args) => alerts.push(args),
  };
  globalThis.fetch = async (url, opts) => {
    if (url.startsWith("https://raw.githubusercontent.com/hoeci/sort-play/"))
      return official(url, opts);
    calls.push(new URL(url));
    return fetch(url, opts);
  };
  const latest = () => modals.at(-1).content;
  return {
    store,
    calls,
    alerts,
    modals,
    latest,
    nodes: () => [...latest().walk()],
    hides: () => hides,
    name: `Demo-${++serial}`,
  };
}
const wiki = (u) => /\.wikipedia\.org/.test(u);
const musicalyst = (u) => u.includes("lucasoe.github.io");
const song = (description, extra = {}) =>
  ok({ pageProps: { genresAdvancedInfo: { description }, ...extra } });
const entity = {
  claims: { P31: [{ mainsnak: { datavalue: { value: { id: "Q188451" } } } }] },
  sitelinks: { trwiki: { title: "Tür" }, enwiki: { title: "Genre" } },
};
const wdFixture = (u) =>
  u.includes("wbsearchentities")
    ? ok({ search: [{ id: "Q1" }] })
    : u.includes("wbgetentities")
      ? ok({ entities: { Q1: entity } })
      : undefined;

test("fallback: missing sources settle open popup and keep localized links", async () => {
  const h = setup({ lang: "tr-TR" });
  await clickGenreTag(h.name);
  assert.equal(h.latest().attrs["aria-busy"], undefined);
  assert.equal(
    h.nodes().some((n) => n.className === "wtg-info-description"),
    false,
  );
  const hosts = h
    .nodes()
    .filter((n) => n.tag === "a")
    .map((n) => new URL(n.href).hostname);
  assert.deepEqual(
    new Set(hosts),
    new Set(["tr.wikipedia.org", "www.discogs.com", "open.spotify.com"]),
  );
});
test("language: TR wiki is preferred and missing TR is explicitly marked EN", async () => {
  let trExists = true;
  for (const [word, note] of [
    ["Türkçe açıklama", false],
    ["English summary", true],
  ]) {
    const h = setup({
      lang: "tr-TR",
      fetch: async (u) =>
        wdFixture(u) ??
        (u.includes("tr.wikipedia") && trExists
          ? ok({ type: "standard", extract: "Türkçe açıklama" })
          : u.includes("en.wikipedia")
            ? ok({ type: "standard", extract: "English summary" })
            : miss()),
    });
    await clickGenreTag(h.name);
    assert.ok(h.latest().textContent.includes(word), h.latest().textContent);
    assert.equal(h.latest().textContent.includes("İngilizce kaynak"), note);
    assert.equal(
      h.calls.some((x) => x.hostname === "en.wikipedia.org"),
      note,
    );
    trExists = false;
  }
});
test("thrown: a provider failure still reaches another source", async () => {
  const h = setup({
    fetch: async (u) => {
      if (wiki(u)) throw Error("offline");
      return musicalyst(u) ? song("Provider fallback") : miss();
    },
  });
  await clickGenreTag(h.name);
  assert.ok(h.latest().textContent.includes("Provider fallback"));
});
test("literal: provider description remains literal text, not DOM markup", async () => {
  const marker = '<img onerror="void 0">';
  const h = setup({
    fetch: async (u) =>
      musicalyst(u)
        ? song(marker)
        : u.includes("wbsearchentities")
          ? ok({ search: [] })
          : ok({}),
  });
  await clickGenreTag(h.name);
  assert.ok(h.latest().textContent.includes(marker));
  assert.equal(
    h.nodes().some((x) => x.raw.includes(marker) || x.tag === "img"),
    false,
  );
});
test("cache: reopening uses saved entry without any open-source request", async () => {
  const h = setup({
    fetch: async (u) =>
      musicalyst(u)
        ? song("Cached description")
        : u.includes("wbsearchentities")
          ? ok({ search: [] })
          : ok({ type: "standard", extract: "Music genre." }),
  });
  await clickGenreTag(h.name);
  assert.ok(h.calls.length > 0);
  assert.ok([...h.store.keys()].some((k) => k.startsWith("wtg:genre:v1:")));
  const before = h.calls.length;
  await clickGenreTag(h.name);
  assert.equal(h.calls.length, before);
});
test("stale: the old response never replaces or edits any newer content", async () => {
  let release;
  const held = new Promise((r) => (release = r));
  const h = setup({
    fetch: async (u) => {
      if (musicalyst(u))
        return u.includes("slow") ? held : song("Fresh selection");
      return ok({ type: "standard", extract: "No match" });
    },
  });
  const old = clickGenreTag("slow");
  const oldNode = h.latest();
  const newer = clickGenreTag("fresh");
  release(song("Outdated selection"));
  await Promise.all([old, newer]);
  assert.equal(h.modals.length, 2);
  assert.ok(!oldNode.textContent.includes("Outdated selection"));
  assert.ok(h.latest().textContent.includes("Fresh selection"));
});
test("playlist: no matches returns undefined and is quiet", async () => {
  const h = setup();
  assert.equal(await fetchSpotifyPlaylistURI("none"), undefined);
  assert.deepEqual(h.alerts, []);
});
test("timeout: hanging sources end with the fallback within the total budget", async (t) => {
  t.mock.method(AbortSignal, "timeout", (ms) => {
    const signal = new AbortController();
    if (ms === 12000) setTimeout(() => signal.abort(), 50);
    return signal.signal;
  });
  const h = setup({ fetch: async () => new Promise(() => {}) });
  const limit = AbortSignal.abort();
  let timer;
  try {
    await Promise.race([
      clickGenreTag(h.name),
      new Promise(
        (_, reject) => (timer = setTimeout(() => reject(limit.reason), 400)),
      ),
    ]);
  } finally {
    clearTimeout(timer);
  }
  assert.equal(
    h.nodes().some((n) => n.className === "wtg-info-description"),
    false,
  );
});
test("variants: normalized Musicalyst probes stop at first reply and stay bounded", async () => {
  const h = setup({
    fetch: async (u) =>
      u.endsWith("dance-pop.json")
        ? song("Normalized mirror result")
        : wiki(u)
          ? ok({ type: "standard", extract: "Not relevant" })
          : miss(),
  });
  await clickGenreTag("Dance Pop");
  const probes = h.calls.filter((x) => x.hostname === "lucasoe.github.io");
  assert.equal(probes.length, 1);
  assert.equal(probes[0].pathname.split("/").at(-1), "dance-pop.json");
  assert.ok(h.latest().textContent.includes("Normalized mirror result"));
});
test("B: headings are immediate; only exact Spotify matches for curated artists appear in curator order", async () => {
  const queries = [];
  const h = relevanceHost({
    topArtists: [
      { name: "Disclosure", id: pid(900) },
      { name: "FÍSHER!" },
      { name: "Missing", id: pid(901) },
    ],
    artists: (term) => {
      queries.push(term);
      return {
        Disclosure: [
          artistFixture(11, "Disclosure Tribute"),
          {
            ...artistFixture(12, "Disclosure"),
            uri: `spotify:album:${pid(12)}`,
          },
          artistFixture(13, "Disclosure"),
        ],
        "FÍSHER!": [artistFixture(14, "Fisher")],
        Missing: [artistFixture(15, "Missing Remixes")],
        House: [artistFixture(16, "Uncurated Artist")],
      }[term];
    },
  });
  const pending = clickGenreTag("House");
  assert.ok(h.latest().textContent.includes("Top Artists"));
  assert.ok(h.latest().textContent.includes("Community playlists"));
  assert.deepEqual(queries, []);
  await pending;
  assert.deepEqual(artistLinks(h), [
    ["Disclosure", `spotify:artist:${pid(13)}`],
    ["Fisher", `spotify:artist:${pid(14)}`],
  ]);
  assert.deepEqual(queries.sort(), ["Disclosure", "FÍSHER!", "Missing"]);
  assert.ok(!h.latest().textContent.includes("Community playlists"));
});

test("initials: Spotify artist lookup uses a genre query and a missing photo gets an initial", async () => {
  const id = "1234567890123456789012";
  const queries = [];
  const h = setup({
    fetch: async () => ok({}),
    graphql: {
      Request: async ({ name }, variables) => {
        if (name !== "searchArtists") return {};
        queries.push(variables);
        return {
          data: {
            searchV2: {
              artists: {
                items: [
                  {
                    data: {
                      __typename: "Artist",
                      uri: `spotify:artist:${id}`,
                      profile: { name: "Édith" },
                    },
                  },
                ],
              },
            },
          },
        };
      },
    },
  });
  await clickGenreTag(h.name);
  const a = h
    .nodes()
    .find((x) => x.className === "wtg-info-artist" && x.tag === "button");
  assert.equal(a?.dataset.artistUri, `spotify:artist:${id}`);
  assert.ok(a.textContent.startsWith("ÉÉdith"));
  assert.deepEqual(
    queries.map(({ searchTerm, limit }) => [searchTerm, limit]),
    [[h.name, 8]],
  );
  await a.events.click();
  assert.equal(h.hides(), 0);
  assert.ok(
    h.nodes().some((n) => n.className === "wtg-info-artist-panel" && !n.hidden),
  );
});

const pid = (n) => String(n).padStart(22, "0");
const searchResponse = (kind, rows) => ({
  data: { searchV2: { [kind]: { items: rows.map((data) => ({ data })) } } },
});
const playlist = (n, name, username = "test-community") => ({
  __typename: "Playlist",
  uri: `spotify:playlist:${pid(n)}`,
  name,
  ownerV2: { data: { __typename: "User", username } },
});
const host = (routes) => ({ History: { push: (path) => routes.push(path) } });

test("official exact match opens its playlist; unknown/invalid IDs yield playlist search", async () => {
  const routes = [];
  const h = setup({
    platform: host(routes),
    official: (url, opts) => {
      assert.ok(url.endsWith("/assets/genre_playlist_ids.json"));
      assert.equal(opts.credentials, "omit");
      return ok([
        { genre: "warm house", uri: pid(300) },
        { genre: "house", uri: pid(301) },
        { genre: "vapor", uri: "bad" },
      ]);
    },
  });
  await clickGenreTag(" HOUSE ");
  const direct = h
    .nodes()
    .find(
      (n) => n.textContent === "♫Genre’s official playlist" && n.tag === "a",
    );
  assert.equal(direct?.href, `https://open.spotify.com/playlist/${pid(301)}`);
  direct.events.click();
  assert.deepEqual(routes, [`/playlist/${pid(301)}`]);
  await clickGenreTag("vapor");
  assert.equal(
    h.nodes().some((n) => n.tag === "a" && n.href.includes("/playlist/")),
    false,
  );
  assert.ok(
    h
      .nodes()
      .some(
        (n) => n.href === "https://open.spotify.com/search/vapor/playlists",
      ),
  );
});

test("official map expires after seven days and concurrent cards share one request", async (t) => {
  let calls = 0;
  let now = Date.now() + 7 * 86400_000;
  t.mock.method(Date, "now", () => now);
  const h = setup({
    official: () => ok([{ genre: "house", uri: pid(++calls) }]),
  });
  await Promise.all([clickGenreTag("techno"), clickGenreTag("house")]);
  assert.equal(calls, 1);
  now += 7 * 86400_000 - 1;
  await clickGenreTag("house");
  assert.equal(calls, 1);
  assert.ok(h.nodes().some((n) => n.href?.endsWith(`/playlist/${pid(1)}`)));
  now++;
  await clickGenreTag("house");
  assert.equal(calls, 2);
  assert.ok(h.nodes().some((n) => n.href?.endsWith(`/playlist/${pid(2)}`)));
});

test("curator uses name plus Spotify ownership and precedes community; duplicates are omitted", async () => {
  const spoof = playlist(401, "The Sound of House", "unrelated");
  const official = playlist(402, "The Sound of House", "thesoundsofspotify");
  const queries = [];
  const routes = [];
  const h = setup({
    platform: host(routes),
    graphql: {
      Request: async ({ name }, vars) => {
        if (name !== "searchPlaylists") return {};
        queries.push(vars.searchTerm);
        return searchResponse(
          "playlists",
          vars.searchTerm === "The Sound of House"
            ? [
                spoof,
                playlist(403, "Other playlist", "spotify"),
                official,
                playlist(404, "The Sound of House", "spotify"),
              ]
            : [official, playlist(405, "House at night")],
        );
      },
    },
  });
  await clickGenreTag("House");
  const rows = h.nodes().filter((n) => n.className === "wtg-info-playlist");
  assert.deepEqual(queries.sort(), ["House", "The Sound of House"]);
  assert.deepEqual(
    rows.map((n) => n.attrs["aria-label"]),
    ["The Sound of House", "House at night"],
  );
  assert.match(rows[0].textContent, /Spotify curator/);
  const grid = h.nodes().find((n) => n.className === "wtg-info-playlists");
  assert.deepEqual(
    grid.children.map((tile) => tile.children[0]),
    rows,
  );
  assert.ok(
    h.latest().textContent.indexOf("Community playlists") <
      h.latest().textContent.indexOf("Spotify curator"),
  );
  rows[0].events.click();
  assert.deepEqual(routes, [`/playlist/${pid(402)}`]);
});

const artistFixture = (n, name) => ({
  __typename: "Artist",
  uri: `spotify:artist:${pid(n)}`,
  profile: { name },
});
const artistLinks = (h) =>
  h
    .nodes()
    .filter((n) => n.className === "wtg-info-artist")
    .map((n) => [n.attrs["aria-label"], n.dataset.artistUri ?? n.href]);

function relevanceHost({
  topArtists = [],
  relatedGenres = [],
  artists = () => [],
  playlists = () => [],
  stats = () => undefined,
}) {
  return setup({
    fetch: async (url) =>
      musicalyst(url)
        ? song("Fixture genre", { topArtists, relatedGenres })
        : (wdFixture(url) ?? (wiki(url) ? miss() : ok({}))),
    graphql: {
      Request: async ({ name }, vars) => {
        if (name === "searchArtists")
          return searchResponse("artists", artists(vars.searchTerm) ?? []);
        if (name === "searchPlaylists")
          return searchResponse("playlists", playlists(vars.searchTerm));
        if (name === "queryArtistOverview")
          return {
            data: {
              artistUnion: { stats: { monthlyListeners: stats(vars.uri) } },
            },
          };
        return {};
      },
    },
  });
}

test("A: Breakbeat junk produces an empty artist state and no radio button", async () => {
  const h = relevanceHost({
    artists: () => [
      { ...artistFixture(1, "Breakbeat"), stats: { monthlyListeners: 7 } },
      artistFixture(2, "Breakbeat Mix"),
      artistFixture(3, "Breakbeat Remix"),
    ],
  });
  await clickGenreTag("Breakbeat");
  assert.deepEqual(artistLinks(h), []);
  assert.match(
    h.latest().textContent,
    /Top ArtistsNo artists found for this genreTry again/,
  );
  assert.ok(!h.nodes().some((n) => n.className === "wtg-info-radio"));
});

test("fallback independently rejects normalized genre matches and version labels even above the listener threshold", async () => {
  const names = [
    "DÉEP—HOUSE!",
    "Deep House Remix",
    "Deep House Edit",
    "Deep House Mix",
    "Deep House Remaster",
    "Deep House Album",
    "Deep House Playlist",
    "Deep House Radio",
    "Deep House Records",
  ];
  const h = relevanceHost({
    artists: () =>
      names.map((name, n) => ({
        ...artistFixture(n + 1, name),
        monthlyListeners: 1000,
      })),
  });
  await clickGenreTag("Deep House");
  assert.deepEqual(artistLinks(h), []);
});

test("C: Deep House accepts 1000 and larger counts; drops low or zero but not unknown", async () => {
  const h = relevanceHost({
    artists: () => [
      { ...artistFixture(21, "Low Artist"), monthlyListeners: 999 },
      { ...artistFixture(22, "At the Boundary"), monthlyListeners: 1000 },
      { ...artistFixture(23, "Zero Artist"), stats: { monthlyListeners: 0 } },
      artistFixture(24, "Kerri Chandler"),
      artistFixture(25, "Unknown Artist"),
      artistFixture(26, "Overview Low"),
    ],
    stats: (uri) => ({ [pid(24)]: 7190, [pid(26)]: 9 })[uri.split(":").at(-1)],
  });
  await clickGenreTag("Deep House");
  assert.deepEqual(
    artistLinks(h).map(([name]) => name),
    ["At the Boundary", "Kerri Chandler", "Unknown Artist"],
  );
});

test("D: an album URI cannot be rendered as a playlist; a filtered primary search uses the near genre", async () => {
  const queries = [];
  const h = relevanceHost({
    relatedGenres: [{ genre: "Deep House" }],
    playlists: (term) => {
      queries.push(term);
      if (term === "House")
        return [
          {
            ...playlist(31, "House Classics"),
            uri: `spotify:album:${pid(31)}`,
          },
          playlist(32, "HÓUSE!"),
          playlist(33, "The House Remix Collection"),
        ];
      if (term === "Deep House")
        return [playlist(34, "Deep House Mix"), playlist(35, "Deep Classics")];
      return [];
    },
  });
  await clickGenreTag("House");
  assert.deepEqual(
    h
      .nodes()
      .filter((n) => n.className === "wtg-info-playlist")
      .map((n) => n.attrs["aria-label"]),
    ["Deep Classics"],
  );
  assert.deepEqual(queries.sort(), [
    "Deep House",
    "House",
    "The Sound of House",
  ]);
});

test("a nonempty curator list with no exact URI match shows empty without genre search", async () => {
  const queries = [];
  const h = relevanceHost({
    topArtists: [{ name: "Missing" }],
    artists: (term) => {
      queries.push(term);
      return [artistFixture(40, "Missing Tribute")];
    },
  });
  await clickGenreTag("House");
  assert.deepEqual(queries, ["Missing"]);
  assert.deepEqual(artistLinks(h), []);
  assert.match(
    h.latest().textContent,
    /Top ArtistsNo artists found for this genreTry again/,
  );
});

function artistHost({ related, platform, photoSearch = () => [], lang }) {
  return setup({
    lang,
    platform,
    fetch: async (url) => (musicalyst(url) ? song("Fixture genre") : ok({})),
    graphql: {
      Definitions: { queryArtistOverview: { name: "queryArtistOverview" } },
      Request: async ({ name }, vars) => {
        if (name === "searchArtists")
          return searchResponse(
            "artists",
            vars.searchTerm === "House"
              ? [
                  {
                    ...artistFixture(500, "Seed Artist"),
                    stats: { monthlyListeners: 1000 },
                  },
                ]
              : photoSearch(vars.searchTerm),
          );
        if (name === "queryArtistOverview") return related(vars);
        return {};
      },
    },
  });
}
const relatedResponse = (items) => ({
  data: { artistUnion: { relatedContent: { relatedArtists: { items } } } },
});

test("artist click opens six valid, distinct related artists; related selection updates the same panel without navigation", async () => {
  const routes = [];
  const h = artistHost({
    platform: host(routes),
    related: (vars) => {
      assert.equal(vars.locale, "");
      if (vars.uri !== `spotify:artist:${pid(500)}`) return relatedResponse([]);
      return relatedResponse([
        {},
        artistFixture(500, "Seed"),
        artistFixture(501, "Related 1"),
        ...Array.from({ length: 8 }, (_, i) =>
          artistFixture(501 + i, `Related ${i + 1}`),
        ),
      ]);
    },
  });
  await clickGenreTag("House");
  const seed = h.nodes().find((n) => n.attrs["aria-label"] === "Seed Artist");
  await seed.events.click({ preventDefault() {} });
  assert.deepEqual(routes, []);
  const links = h
    .nodes()
    .filter((n) => n.className === "wtg-info-related-artist");
  assert.deepEqual(
    links.map((n) => [n.attrs["aria-label"], n.title]),
    Array.from({ length: 6 }, (_, i) => {
      const action = `Open Related ${i + 1} panel`;
      return [action, action];
    }),
  );
  assert.deepEqual(
    links.map((n) => n.children[1].textContent),
    Array.from({ length: 6 }, (_, i) => `Related ${i + 1}`),
  );
  assert.ok(links.every((n) => n.tag === "button"));
  const panel = h.nodes().find((n) => n.className === "wtg-info-artist-panel");
  await links[0].children[1].click();
  assert.deepEqual(routes, []);
  assert.equal(
    h.nodes().filter((n) => n.className === "wtg-info-artist-panel").length,
    1,
  );
  assert.equal(
    h.nodes().find((n) => n.className === "wtg-info-artist-panel") === panel,
    true,
  );
  assert.match(document.activeElement.textContent, /^Related 1/);
});

test("related panel keeps the profile below results and reveals every remaining artist", async () => {
  const routes = [];
  const h = artistHost({
    platform: host(routes),
    related: () =>
      relatedResponse(
        Array.from({ length: 8 }, (_, i) =>
          artistFixture(501 + i, `Artist ${i + 1}`),
        ),
      ),
  });
  await clickGenreTag("House");
  await h
    .nodes()
    .find((n) => n.attrs["aria-label"] === "Seed Artist")
    .events.click();
  const panel = h.nodes().find((n) => n.className === "wtg-info-artist-panel");
  const rows = () =>
    [...panel.walk()].filter((n) => n.className === "wtg-info-related-artist");
  assert.equal(rows().length, 6);
  const more = [...panel.walk()].find(
    (n) => n.className === "wtg-info-related-more",
  );
  assert.equal(more?.tag, "button");
  assert.equal(more.textContent, "+2 more");
  const grid = [...panel.walk()].find(
    (n) => n.className === "wtg-info-artist-related-list",
  );
  assert.ok(grid.id);
  assert.equal(more.attrs["aria-controls"], grid.id);
  assert.equal(more.attrs["aria-expanded"], "false");
  more.events.click();
  assert.equal(more.textContent, "Show less");
  assert.equal(more.attrs["aria-expanded"], "true");
  assert.equal(document.activeElement === rows()[6], true);
  assert.deepEqual(rows()[6].scrollOptions, { block: "nearest" });
  assert.deepEqual(
    rows().map((n) => n.dataset.artistUri),
    Array.from({ length: 8 }, (_, i) => `spotify:artist:${pid(501 + i)}`),
  );
  assert.ok(rows().every((n) => n.tag === "button" && n.tabIndex !== -1));
  more.events.click();
  assert.equal(rows().length, 6);
  assert.equal(more.textContent, "+2 more");
  assert.equal(more.attrs["aria-expanded"], "false");
  assert.equal(document.activeElement === more, true);
  more.events.click();
  assert.equal(rows().length, 8);
  assert.equal(document.activeElement === rows()[6], true);
  const profile = panel.querySelector(".wtg-info-related-profile");
  assert.equal(profile.className, "wtg-info-related-profile");
  assert.equal(profile.textContent, "Open profile");
  profile.events.click();
  assert.deepEqual(routes, [`/artist/${pid(500)}`]);
});

test("overview photo is bound to the related row URI, with initials visible until image load", async () => {
  const img = (n, name, image) => ({
    ...artistFixture(n, name),
    visuals: {
      avatarImage: { sources: [{ url: `https://i.scdn.co/image/${image}` }] },
    },
  });
  const h = artistHost({
    platform: host([]),
    related: () =>
      relatedResponse([
        img(501, "Syd Barrett", "correct"),
        img(501, "Syd Barrett Tribute", "wrong"),
        artistFixture(502, "Kaleidoscope"),
      ]),
    photoSearch: (term) =>
      term === "Syd Barrett"
        ? [
            img(501, "Syd Barrett Tribute", "wrong"),
            img(503, "Syd Barrett", "other"),
            img(501, "Syd Barrett", "correct"),
          ]
        : [img(502, "Kaleidoscope Tribute", "wrong")],
  });
  await clickGenreTag("House");
  await h
    .nodes()
    .find((n) => n.attrs["aria-label"] === "Seed Artist")
    .events.click();
  await new Promise(setImmediate);
  const rows = h
    .nodes()
    .filter((n) => n.className === "wtg-info-related-artist");
  const avatars = rows.map((n) => n.children[0]);
  assert.deepEqual(
    avatars.map((n) => n.textContent),
    ["SY", "KA"],
  );
  assert.equal(avatars[0].children[1]?.src, "https://i.scdn.co/image/correct");
  assert.equal(avatars[1].children.length, 1);
  assert.equal(avatars[0].children[1].hidden, true);
  avatars[0].children[1].events.error();
  assert.equal(avatars[0].textContent, "SY");
  assert.equal(avatars[0].children.length, 1);
});

test("empty related panel omits the section but keeps profile navigation", async () => {
  const routes = [];
  const h = artistHost({
    platform: host(routes),
    lang: "tr",
    related: () => relatedResponse([]),
  });
  await clickGenreTag("House");
  await h
    .nodes()
    .find((n) => n.attrs["aria-label"] === "Seed Artist")
    .events.click();
  const panel = h.nodes().find((n) => n.className === "wtg-info-artist-panel");
  assert.match(panel.textContent, /Seed Artist.*aylık dinleyici.*Profili aç/s);
  assert.ok(
    ![...panel.walk()].some(
      (n) => n.className === "wtg-info-artist-related-list",
    ),
  );
  assert.doesNotMatch(panel.textContent, /Benzer sanatçılar|En iyi parçalar/);
  panel.querySelector(".wtg-info-related-profile").events.click();
  assert.deepEqual(routes, [`/artist/${pid(500)}`]);
});

function radioHost(reply) {
  const requests = [];
  const routes = [];
  const request = Object.fromEntries(
    [
      "withHost",
      "withPath",
      "withEndpointIdentifier",
      "withQueryParameters",
      "withoutMarket",
    ].map((key) => [
      key,
      (...args) => {
        requests.push([key, ...args]);
        return request;
      },
    ]),
  );
  request.send = reply;
  const h = artistHost({
    related: async () => relatedResponse([]),
    platform: { ...host(routes), RequestBuilder: { build: () => request } },
  });
  return { ...h, requests, routes };
}

test("radio uses the artist seed and opens only the returned playlist", async () => {
  const h = radioHost(async () => ({
    status: 200,
    body: { mediaItems: [{ uri: `spotify:playlist:${pid(601)}` }] },
  }));
  await clickGenreTag("House");
  const radio = h.nodes().find((n) => n.className === "wtg-info-radio");
  assert.equal(radio?.tag, "button");
  await radio.events.click();
  assert.ok(
    h.requests.some(
      ([method, arg]) =>
        method === "withHost" &&
        arg === "https://spclient.wg.spotify.com/inspiredby-mix/v2",
    ),
  );
  assert.ok(
    h.requests.some(
      ([method, arg]) =>
        method === "withPath" &&
        arg === `/seed_to_playlist/spotify:artist:${pid(500)}`,
    ),
  );
  assert.ok(
    h.requests.some(
      ([method, arg]) =>
        method === "withQueryParameters" && arg["response-format"] === "json",
    ),
  );
  assert.deepEqual(h.routes, [`/playlist/${pid(601)}`]);
});

test("radio rejection is visible, retryable and never navigates", async () => {
  let calls = 0;
  const h = radioHost(async () => {
    calls++;
    throw Error("radio unavailable");
  });
  await clickGenreTag("House");
  const radio = h.nodes().find((n) => n.className === "wtg-info-radio");
  assert.ok(radio);
  await Promise.all([radio.events.click(), radio.events.click()]);
  assert.equal(calls, 1);
  assert.deepEqual(h.routes, []);
  assert.match(h.latest().textContent, /Could not open artist radio/);
  await radio.events.click();
  assert.equal(calls, 2);
});
