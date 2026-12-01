import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const mutant = process.env.WTG_MUTANT;
const mutations = {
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
    "sources/discovery-extras.ts",
    "rows.length === 6",
    "rows.length === 7",
  ],
  "radio-target": [
    "app.tsx",
    "history.push!(`/playlist/${playlist}`)",
    "history.push!(`/artist/${id}`)",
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
  entryPoints: ["src/app.tsx"],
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
const { clickGenreTag, fetchSpotifyPlaylistURI } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

// Only the host boundary is stubbed. The DOM double keeps literal text and markup
// operations distinct. The independent Chrome harness exercises the native DOM.
class Node {
  children = [];
  attrs = {};
  events = {};
  dataset = {};
  className = "";
  raw = "";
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
  globalThis.document = { createElement: (tag) => new Node(tag) };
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
  assert.ok(h.latest().textContent.includes("Bu tür için açıklama bulunamadı"));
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
  assert.ok(h.latest().textContent.includes("no description available"));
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
test("live discovery starts with headings and prefers GraphQL to source artists", async () => {
  let release;
  const h = setup({
    fetch: async (url) =>
      musicalyst(url)
        ? song("House music", { topArtists: [{ name: "Mirror Artist" }] })
        : ok({}),
    graphql: {
      Request: ({ name }) =>
        name === "searchArtists"
          ? new Promise((resolve) => {
              release = resolve;
            })
          : Promise.resolve({}),
    },
  });
  const pending = clickGenreTag("house");
  assert.ok(h.latest().textContent.includes("Top Artists"));
  assert.ok(h.latest().textContent.includes("Community playlists"));
  release({
    data: {
      searchV2: {
        artists: {
          items: [
            {
              data: {
                __typename: "Artist",
                profile: { name: "Live Artist" },
                uri: "spotify:artist:1234567890123456789012",
              },
            },
          ],
        },
      },
    },
  });
  await pending;
  assert.ok(h.latest().textContent.includes("Live Artist"));
  assert.ok(!h.latest().textContent.includes("Mirror Artist"));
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
    .find((x) => x.className.includes("wtg-info-artist") && x.tag === "a");
  assert.equal(a?.href, `spotify:artist:${id}`);
  assert.ok(a.textContent.startsWith("ÉÉdith"));
  assert.deepEqual(
    queries.map(({ searchTerm, limit }) => [searchTerm, limit]),
    [[h.name, 8]],
  );
  a.events.click();
  assert.equal(h.hides(), 1);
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
  assert.ok(
    h.latest().textContent.indexOf("Spotify curator") <
      h.latest().textContent.indexOf("Community playlists"),
  );
  rows[0].events.click();
  assert.deepEqual(routes, [`/playlist/${pid(402)}`]);
});

const artistFixture = (n, name) => ({
  __typename: "Artist",
  uri: `spotify:artist:${pid(n)}`,
  profile: { name },
});
function artistHost({ related, platform }) {
  return setup({
    platform,
    fetch: async (url) => (musicalyst(url) ? song("Fixture genre") : ok({})),
    graphql: {
      Definitions: { queryArtistRelated: { name: "queryArtistRelated" } },
      Request: async ({ name }, vars) => {
        if (name === "searchArtists")
          return searchResponse("artists", [artistFixture(500, "Seed Artist")]);
        if (name === "queryArtistRelated") return related(vars);
        return {};
      },
    },
  });
}
const relatedResponse = (items) => ({
  data: { artistUnion: { relatedContent: { relatedArtists: { items } } } },
});

test("artist click opens six valid, distinct related artists; each navigates to its profile", async () => {
  const routes = [];
  const h = artistHost({
    platform: host(routes),
    related: (vars) => {
      assert.deepEqual(vars, { uri: `spotify:artist:${pid(500)}` });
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
    links.map((n) => n.textContent),
    Array.from({ length: 6 }, (_, i) => `Related ${i + 1}`),
  );
  links.forEach((n) => n.events.click());
  assert.deepEqual(
    routes,
    Array.from({ length: 6 }, (_, i) => `/artist/${pid(501 + i)}`),
  );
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
