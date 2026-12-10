/**
 * 2.90 — SÜTUNUN GERÇEK GİRİŞ NOKTASI (`genreColumnRow`), metin değil yürütme.
 *
 * Kart `t_2b112b4a`; hakem `t_c4148fcc` P2 #3: `genre-seed-wiring.test.mjs`
 * app.tsx gövdesini regex'le okuyordu, yani canlı çağıranın DAVRANIŞINI değil
 * metin şeklini doğruluyordu. Burada `src/app.tsx` paketlenir, ürünün kendi
 * sütun girişi (`genreColumnRow`) stub'lanmış Spicetify + fixture'lı `fetch` ile
 * YÜRÜTÜLÜR: canlıdaki Bonobo şekli (dolu, zehirli 2.88 kaydıyla) → satırda
 * «Various Artists» yok, `window.__wtgGenreDebug.at(-1).decision` dolu.
 *
 * Taban (cecb75f): o ağaçta `genreColumnRow` yoktur ve sütun çağrısı seed'li
 * kaydı eski önbellekten okur → test KIRMIZI.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = process.env.WTG_SRC
  ? path.resolve(process.env.WTG_SRC)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/* --- yalnız host primitifleri stub'lanır; karar ürünün kendi kodu ---------- */
const memory = new Map();
const localStorage = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => memory.set(k, v),
  removeItem: (k) => memory.delete(k),
  clear: () => memory.clear(),
  key: (at) => [...memory.keys()][at] ?? null,
  get length() {
    return memory.size;
  },
};
class Node {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.style = { setProperty() {}, removeProperty() {} };
    this.dataset = {};
    this.classList = {
      add() {},
      remove() {},
      toggle() {},
      contains: () => false,
    };
    this.attributes = new Map();
    this._text = "";
  }
  get textContent() {
    return this._text;
  }
  set textContent(value) {
    this._text = String(value);
  }
  set innerHTML(value) {
    this._text = String(value).replace(/<[^>]*>/g, "");
  }
  appendChild(child) {
    this.children.push(child);
    return child;
  }
  append(...children) {
    this.children.push(...children);
  }
  replaceChildren(...children) {
    this.children = children;
  }
  remove() {}
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }
  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }
  addEventListener() {}
  removeEventListener() {}
  querySelector() {
    return null;
  }
  querySelectorAll() {
    return [];
  }
  closest() {
    return null;
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
  }
  matches() {
    return false;
  }
}
const documentStub = Object.assign(new Node("document"), {
  head: new Node("head"),
  body: new Node("body"),
  documentElement: new Node("html"),
  createElement: (tag) => new Node(tag),
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener() {},
  removeEventListener() {},
});
globalThis.document = documentStub;
globalThis.window = Object.assign(new Node("window"), {
  document: documentStub,
  localStorage,
  innerWidth: 1000,
  innerHeight: 720,
  addEventListener() {},
});
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: localStorage,
});
globalThis.getComputedStyle = () => ({
  position: "relative",
  overflow: "visible",
});
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
globalThis.Spicetify = {
  Locale: { getLocale: () => "tr" },
  React: {},
  ReactDOM: {},
  Player: { data: { item: undefined }, addEventListener() {} },
  Platform: {},
  CosmosAsync: { get: async () => ({}) },
  PopupModal: { display() {} },
};

const VARIOUS = [
  "Various Artists",
  "U2",
  "David Bowie",
  "Depeche Mode",
  "The Smashing Pumpkins",
];
const BONOBO_MBID = "9c9b4b1e-1b1f-4b4b-9e2b-0d6a0e6c1a11";

const ok = (data) => ({ ok: true, status: 200, json: async () => data });
const gone = () => ({ ok: false, status: 404, json: async () => ({}) });
const calls = [];
const pages = {
  downtempo: {
    description: "Downtempo is a genre of electronic music.",
    topArtists: ["Nightmares on Wax", "Bonobo", "Tycho", "Four Tet"],
    relatedGenres: ["trip hop", "electronica", "indietronica", "jazztronica"],
  },
};
globalThis.fetch = async (address) => {
  const url = String(address);
  calls.push(url);
  const u = new URL(url);
  if (u.hostname === "lucasoe.github.io") {
    const slug = /\/api\/([\w-]+)\.json$/.exec(u.pathname)?.[1];
    const page = slug ? pages[slug] : undefined;
    if (!page) return gone();
    return ok({
      pageProps: {
        genresAdvancedInfo: { description: page.description },
        topArtists: page.topArtists.map((name) => ({ name })),
        relatedGenres: page.relatedGenres.map((genre) => ({ genre })),
      },
    });
  }
  if (u.hostname === "musicbrainz.org") {
    if (u.pathname === "/ws/2/url")
      return ok({
        relations: [
          {
            "target-type": "artist",
            artist: { id: BONOBO_MBID, name: "Bonobo" },
          },
        ],
      });
    if (/^\/ws\/2\/artist\/[0-9a-f-]{36}$/.test(u.pathname))
      return ok({
        id: BONOBO_MBID,
        name: "Bonobo",
        genres: ["downtempo", "trip hop", "nu jazz", "acid jazz"].map(
          (name) => ({
            name,
            count: 3,
          }),
        ),
        tags: ["downtempo", "trip hop", "nu jazz", "acid jazz"].map((name) => ({
          name,
          count: 3,
        })),
      });
    if (u.pathname === "/ws/2/artist")
      return ok({
        artists: VARIOUS.map((name, at) => ({
          id: `000000${at}${at}-1111-4222-8333-944455556666`,
          name,
          type: at === 0 ? "Other" : "Group",
          score: 100 - at,
          tags: [{ name: "electronic", count: 9 }],
        })),
      });
    return ok({});
  }
  return gone();
};

/** Canlıdaki 2.88 kaydı: sütunun okuyacağı anahtar, dolu. */
memory.set(
  "wtg:genre:v1:tr:electronic:downtempo|trip hop|nu jazz|acid jazz",
  JSON.stringify({
    revision: 10,
    until: Date.parse("2027-01-09T03:25:12Z"),
    value: {
      query: "Electronic",
      lang: "tr",
      definitionLang: "tr",
      description: "Electronic music.",
      artists: VARIOUS.map((name) => ({ name })),
      related: [{ name: "Müzik" }],
      attribution: [],
      artistSource: "musicbrainz",
    },
  }),
);

const { outputFiles } = await build({
  absWorkingDir: root,
  entryPoints: ["src/app.tsx"],
  plugins: [
    {
      name: "expose-column-entry",
      setup(builder) {
        builder.onLoad(
          { filter: /\/src\/app\.tsx$/ },
          async ({ path: file }) => ({
            loader: "tsx",
            contents: await readFile(file, "utf8"),
          }),
        );
      },
    },
  ],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  loader: { ".scss": "text" },
});
const app = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

test("sütunun gerçek girişi: canlı Bonobo şekli derleme sanatçısı göstermez", async () => {
  assert.equal(
    typeof app.genreColumnRow,
    "function",
    "the column has one entry point (`genreColumnRow`)",
  );
  globalThis.__wtgGenreDebug = [];
  const row = await app.genreColumnRow({
    genre: "Electronic",
    lang: "tr",
    seedGenres: ["Electronic"],
    seedArtist: "Bonobo",
    seedArtistId: "0cmWgDlu9CwTgxPhf403hb",
    seedNeighbours: [
      { name: "Four Tet", genres: ["electronic", "downtempo"] },
      { name: "Nightmares on Wax", genres: ["downtempo", "trip hop"] },
      { name: "Tycho", genres: ["downtempo"] },
    ],
  });
  assert.ok(row, "the column gets a row");
  const shown = row.artists.map((artist) => artist.name);
  for (const forbidden of VARIOUS)
    assert.ok(!shown.includes(forbidden), `${forbidden} must not be drawn`);
  assert.ok(!shown.includes("Various Artists"), "the compilation list is gone");
  assert.ok(
    shown.length > 0 && shown.length <= 5,
    "the column draws at most five",
  );
  assert.ok(
    !row.related.some((entry) => /^müzik$|^music$/i.test(entry.name)),
    "«Müzik» is not a related genre",
  );
  assert.ok(row.related.length <= 6);
  const debug = globalThis.__wtgGenreDebug.at(-1);
  assert.equal(debug.genre, "Electronic");
  assert.deepEqual(debug.seedGenres, ["Electronic"]);
  assert.equal(debug.seedArtist, "Bonobo");
  assert.ok(debug.decision, "the decision is filled on the column's call");
  assert.equal(typeof debug.decision.broad, "boolean");
  assert.ok(Array.isArray(debug.decision.fineGenres));
  assert.ok(
    debug.decision.fineGenres.length > 0,
    "the seed's fine genres are proven",
  );
  assert.ok(debug.decision.pool);
  assert.ok(
    calls.length > 0,
    "the row asked the network (the old record was refused)",
  );
});

test("sütunun tek giriş noktası: app.tsx'te sütun çağrısı yalnız genreColumnRow", async () => {
  const source = await readFile(path.join(root, "src/app.tsx"), "utf8");
  // `columnsSource().genre` gövdesi tek satır: giriş noktasını çağırır.
  const provider =
    /genre: async \(name: string\) =>\s*\n?\s*genreColumnRow\(\{/.test(source);
  assert.ok(provider, "columnsSource().genre delegates to genreColumnRow");
  // Sütun yolu artık ikinci bir `fetchGenreInfo` çağrısı taşımıyor: yalnız
  // açıklama yolları (kart/shelf) doğrudan çağırır ve onlar seed taşımaz.
  const callers = [...source.matchAll(/fetchGenreInfo\(/g)].length;
  assert.equal(
    callers,
    3,
    "fetchGenreInfo is called by genreColumnRow + the two description paths (with no seed)",
  );
});
