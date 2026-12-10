// 2.81 — the definition is a definition. The live Turkish panel showed
// «bir müzik türü · EN» as pop's definition: Wikidata's Turkish short
// description is a tautology, and it was glued to the front of the paragraph.
// These tests read the product module itself; `WTG_SRC` runs the same file
// against another tree (the base commit), so «red on base, green here» is a
// command, not a claim:
//
//   WTG_SRC=/tmp/wtg281-base/src node --test src/__tests__/genre-definition-quality.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const memory = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, v),
    removeItem: (k) => memory.delete(k),
  },
});

const srcRoot = process.env.WTG_SRC
  ? resolve(process.env.WTG_SRC)
  : resolve(fileURLToPath(new URL("..", import.meta.url)));

const { outputFiles } = buildSync({
  entryPoints: [join(srcRoot, "sources/genre-info.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const api = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const response = (data, ok = true) => ({
  ok,
  status: ok ? 200 : 404,
  headers: { get: () => null },
  json: async () => data,
});

const POP_EN =
  "Pop music is a genre of popular music that originated in the late 1950s.";

/**
 * The live shape of the pop lookup: a Wikidata item with the tautological
 * Turkish short description, an English article, and the EveryNoise mirror
 * carrying the same English paragraph.
 */
const popHost =
  (over = {}) =>
  async (url) => {
    if (url.includes("wbsearchentities"))
      return response({ search: [{ id: "Q37073", label: "pop music" }] });
    if (url.includes("wbgetentities"))
      return response({
        entities: {
          Q37073: {
            labels: { en: { value: "pop music" }, tr: { value: "pop müzik" } },
            descriptions: {
              tr: { value: "bir müzik türü" },
              en: { value: "music genre" },
            },
            claims: {
              P31: [{ mainsnak: { datavalue: { value: { id: "Q188451" } } } }],
            },
            sitelinks: over.sitelinks ?? { enwiki: { title: "Pop music" } },
            ...over.entity,
          },
        },
      });
    if (url.includes("en.wikipedia.org"))
      return (
        over.enWiki ??
        response({
          type: "standard",
          title: "Pop music",
          description: "music genre",
          extract: over.enExtract ?? POP_EN,
        })
      );
    if (url.includes("tr.wikipedia.org"))
      return over.trWiki ?? response({}, false);
    if (url.includes("lucasoe.github.io"))
      return response({
        pageProps: {
          genresAdvancedInfo: {
            description:
              over.mirror ??
              "Pop music is a genre that is characterized by catchy melodies.",
          },
        },
      });
    return response({}, false);
  };

test("a class-only short description is not a definition — Turkish and English", () => {
  const tautologies = [
    "bir müzik türü",
    "Bir müzik türü.",
    "müzik türü",
    "müzik tarzı",
    "bir müzik tarzıdır",
    "alt tür",
    "bir müzik alt türü",
    "a music genre",
    "A music genre.",
    "music genre",
    "genre of music",
    "a genre of music",
    "type of music",
    "kind of music",
    "musical style",
    "style of music",
    "subgenre of music",
  ];
  for (const value of tautologies)
    assert.equal(
      api.isGenreClassOnly(value),
      true,
      `"${value}" only names the class`,
    );
  const definitions = [
    "Pop music is a genre that is characterized by catchy melodies.",
    "Türk halk müziği, Anadolu'nun sözlü geleneğinden doğan bir müzik türüdür.",
    "a radio format originating in 1970s New York",
    "bir müzik türü olarak 1950'lerde doğdu",
    "",
  ];
  for (const value of definitions)
    assert.equal(
      api.isGenreClassOnly(value),
      false,
      `"${value}" says something`,
    );
});

test("pop: the Turkish tautology never leads the English paragraph", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  const x = await api.fetchGenreInfo("Pop", "tr", { fetcher: popHost() });
  assert.doesNotMatch(x.description ?? "", /bir müzik türü/i);
  assert.match(x.description ?? "", /^Pop music is a genre/);
  assert.equal(x.definitionLang, "en");
  assert.equal(x.descSource, "wikipedia");
});

test("a mirror line that only names the class draws no row at all", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  const x = await api.fetchGenreInfo("Pop", "tr", {
    fetcher: popHost({
      mirror: "A music genre.",
      enWiki: response({}, false),
    }),
  });
  assert.equal(x.description, null, "a tautology is not a definition");
});

test("Wikidata's short description stays when it is not a tautology", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  const x = await api.fetchGenreInfo("Türk Sanat Müziği", "tr", {
    fetcher: async (url) => {
      if (url.includes("wbsearchentities"))
        return response({
          search: [{ id: "Q1234", label: "türk sanat müziği" }],
        });
      if (url.includes("wbgetentities"))
        return response({
          entities: {
            Q1234: {
              labels: { tr: { value: "türk sanat müziği" } },
              descriptions: {
                tr: { value: "makam dizilerine dayanan klasik Türk müziği" },
              },
              claims: {
                P31: [
                  { mainsnak: { datavalue: { value: { id: "Q188451" } } } },
                ],
              },
              sitelinks: {},
            },
          },
        });
      return response({}, false);
    },
  });
  assert.equal(x.description, "makam dizilerine dayanan klasik Türk müziği");
  assert.equal(x.descSource, "wikidata");
  assert.equal(x.definitionLang, "tr");
});

// The revision is read from the source of truth: 2.79 taught that a hardcoded
// number here goes stale on the next bump (2.84 raised it to 8/7) and turns the
// row into a silent no-draw.
test("the cache revision changes, so every pre-2.81 record is rewritten", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  await api.fetchGenreInfo("Pop", "tr", { fetcher: popHost() });
  await api.fetchGenreInfo("Pop", "en", { fetcher: popHost() });
  const tr = JSON.parse(memory.get("wtg:genre:v1:tr:pop"));
  const en = JSON.parse(memory.get("wtg:genre:v1:en:pop"));
  assert.equal(tr.revision, api.cacheRevision("tr"));
  assert.equal(en.revision, api.cacheRevision("en"));
  assert.ok(
    tr.revision > 7 && en.revision > 6,
    "pre-2.84 records are rewritten",
  );
});

test("the mirror no longer aborts the Turkish article that is still in flight", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  const TR_LEAD =
    "House müzik, adını Chicago'daki The Warehouse kulübünden alan bir elektronik dans müziği türüdür.";
  const x = await api.fetchGenreInfo("House", "tr", {
    interactive: true,
    fetcher: async (url) => {
      if (url.includes("wbsearchentities"))
        return response({ search: [{ id: "Q20502", label: "house music" }] });
      if (url.includes("wbgetentities"))
        return response({
          entities: {
            Q20502: {
              labels: { en: { value: "house music" } },
              claims: {
                P31: [
                  { mainsnak: { datavalue: { value: { id: "Q188451" } } } },
                ],
              },
              sitelinks: { trwiki: { title: "House müzik" } },
            },
          },
        });
      if (url.includes("lucasoe.github.io"))
        return response({
          pageProps: {
            genresAdvancedInfo: {
              description:
                "House is a genre of electronic dance music that originated in Chicago.",
            },
          },
        });
      if (url.includes("tr.wikipedia.org"))
        // Inside the 3 s per-source budget, past the 2 s grace the mirror starts.
        return new Promise((resolve) =>
          setTimeout(
            () =>
              resolve(
                response({
                  type: "standard",
                  title: "House müzik",
                  description: "müzik türü",
                  extract: TR_LEAD,
                }),
              ),
            2400,
          ),
        );
      return response({}, false);
    },
  });
  // The mirror's paragraph starts the 2 s clock in 2.80, which is what killed
  // the Turkish request the live panel was waiting for.
  assert.equal(x.descSource, "wikipedia", "the Turkish article wins");
  assert.equal(x.description, TR_LEAD);
  assert.equal(x.definitionLang, "tr");
});

test("a stored record that carries a tautology is refused and removed", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  await api.fetchGenreInfo("Pop", "tr", { fetcher: popHost() });
  const key = "wtg:genre:v1:tr:pop";
  // The record the live client holds: the short line in front of the paragraph.
  const entry = JSON.parse(memory.get(key));
  entry.value.description = `bir müzik türü\n${POP_EN}`;
  memory.set(key, JSON.stringify(entry));
  assert.equal(api.savedGenreInfo("Pop", "tr"), undefined);
  assert.equal(memory.get(key), undefined, "the record does not survive");
});
