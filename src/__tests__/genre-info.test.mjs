import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import path from "node:path";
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
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const { outputFiles } = await build({
  entryPoints: [path.join(root, "src/sources/genre-info.ts")],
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
  json: async () => data,
});
test("none gives fallback object", async () => {
  api.resetGenreInfoStateForTests();
  const x = await api.fetchGenreInfo("absent-genre", "en", {
    fetcher: async () => response({}, false),
  });
  assert.equal(x.description, null);
});
test("Turkish UI falls back to English with note when no tr sitelink", async () => {
  api.resetGenreInfoStateForTests();
  let sawEn = false;
  const x = await api.fetchGenreInfo("dance-pop-test", "tr", {
    fetcher: async (u) => {
      if (u.includes("wbsearchentities"))
        return response({ search: [{ id: "Q1" }] });
      if (u.includes("wbgetentities"))
        return response({
          entities: {
            Q1: {
              claims: {
                P31: [
                  { mainsnak: { datavalue: { value: { id: "Q188451" } } } },
                ],
              },
              sitelinks: { enwiki: { title: "Dance-pop" } },
            },
          },
        });
      if (u.startsWith("https://en.wikipedia.org")) {
        sawEn = true;
        return response({
          type: "standard",
          extract: "English text",
          content_urls: {
            desktop: { page: "https://en.wikipedia.org/wiki/Dance-pop" },
          },
        });
      }
      return response({}, false);
    },
  });
  assert.equal(sawEn, true);
  assert.equal(x.descLang, "en");
  assert.equal(x.fallbackNote, true);
});
test("thrown source proceeds to later source", async () => {
  api.resetGenreInfoStateForTests();
  let musicalyst = false;
  const x = await api.fetchGenreInfo("jazz-test", "en", {
    fetcher: async (u) => {
      if (u.includes("wbsearchentities")) throw Error("no network");
      if (u.includes("lucasoe.github.io")) {
        musicalyst = true;
        return response({
          pageProps: { genresAdvancedInfo: { description: "Jazz" } },
        });
      }
      return response({}, false);
    },
  });
  assert.equal(musicalyst, true);
  assert.equal(x.description, "Jazz");
});
test("cache serves second lookup without network", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  let calls = 0;
  const fetcher = async (u) => {
    calls++;
    if (u.includes("wbsearchentities")) return response({ search: [] });
    if (u.includes("lucasoe.github.io"))
      return response({
        pageProps: { genresAdvancedInfo: { description: "cached" } },
      });
    return response({}, false);
  };
  const x = await api.fetchGenreInfo("cache-genre-test", "en", { fetcher });
  const before = calls;
  const y = await api.fetchGenreInfo("cache-genre-test", "en", { fetcher });
  assert.equal(x.description, "cached");
  assert.equal(calls, before);
  assert.equal(y.cached, true);
});
test("recorded Synth-pop slug resolves and exposes the nested playlist hint", async () => {
  api.resetGenreInfoStateForTests();
  const playlistId = "2ZIRxkFuqNPMnlY7vL54uK";
  const result = await api.fetchGenreInfo("Synth-pop", "en", {
    fetcher: async (url) => {
      if (url.endsWith("/synthpop.json"))
        return response({
          pageProps: {
            genresAdvancedInfo: {
              description: "Synthpop",
              playlists: [playlistId],
            },
          },
        });
      return response({}, false);
    },
  });
  assert.equal(result.description, "Synthpop");
  assert.equal(result.playlistHint, playlistId);
});

test("four ordinary 404 responses do not open the circuit", async () => {
  api.resetGenreInfoStateForTests();
  let searchCalls = 0;
  const fetcher = async (url) => {
    if (url.includes("wbsearchentities")) {
      searchCalls++;
      return response({}, false);
    }
    if (url.includes("wikipedia.org"))
      return response({ type: "standard", extract: "Music genre." });
    return response({});
  };
  for (const name of [
    "missing one",
    "missing two",
    "missing three",
    "missing four",
  ]) {
    const result = await api.fetchGenreInfo(name, "en", { fetcher });
    assert.equal(
      result.tried.find((x) => x.source === "wikidata-search")?.outcome,
      "miss",
    );
  }
  assert.equal(searchCalls, 4);
});

// The live defect: the iTunes bucket "Hip-Hop/Rap" is an *alias* of Wikidata's
// "urban contemporary" (a radio format). The definition is now taken from the
// genre's own page only; a redirect to another genre draws nothing at all.
const urbanContemporary = {
  labels: { en: { language: "en", value: "urban contemporary" } },
  descriptions: {
    en: { value: "a radio format originating in 1970s New York" },
    tr: { value: "müzik radyo formatı" },
  },
  claims: { P31: [{ mainsnak: { datavalue: { value: { id: "Q188451" } } } }] },
  sitelinks: {
    enwiki: { title: "Urban contemporary" },
    trwiki: { title: "Urban contemporary" },
  },
};
const aliasUrban = (url) => {
  if (url.includes("wbsearchentities"))
    return response({
      search: [
        {
          id: "Q2529400",
          label: "urban contemporary",
          match: { type: "alias", language: "en", text: "hip hop/rap" },
        },
      ],
    });
  if (url.includes("wbgetentities"))
    return response({ entities: { Q2529400: urbanContemporary } });
  if (url.includes("tr.wikipedia.org"))
    return response({
      type: "standard",
      title: "Urban contemporary",
      description: "müzik radyo formatı",
      extract: "Urban contemporary, bir müzik radyo formatıdır. 1970'lerde…",
    });
  if (url.includes("en.wikipedia.org"))
    return response({
      type: "standard",
      title: "Urban contemporary",
      description: "radio format",
      extract: "Urban contemporary is a radio format…",
    });
  return response({}, false);
};

test("Hip-Hop/Rap never borrows another genre's definition through an alias", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  const x = await api.fetchGenreInfo("Hip-Hop/Rap", "tr", {
    fetcher: aliasUrban,
  });
  assert.equal(x.description, null);
  assert.ok(!/urban/i.test(x.title ?? ""));
  assert.ok(!x.attribution.some((line) => line.startsWith("Wikipedia")));
});

test("Hip-Hop/Rap takes hip-hop's own page when the item is the genre itself", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  const fetcher = async (url) => {
    if (url.includes("wbsearchentities"))
      return response({
        search: [
          {
            id: "Q2529400",
            label: "urban contemporary",
            match: { type: "alias", language: "en", text: "hip hop/rap" },
          },
          { id: "Q11401", label: "hip hop" },
        ],
      });
    if (url.includes("wbgetentities"))
      return response({
        entities: {
          Q2529400: urbanContemporary,
          Q11401: {
            labels: { en: { language: "en", value: "hip hop" } },
            descriptions: { en: { value: "music genre" } },
            claims: {
              P31: [{ mainsnak: { datavalue: { value: { id: "Q188451" } } } }],
            },
            sitelinks: { enwiki: { title: "Hip-hop" } },
          },
        },
      });
    if (url.startsWith("https://en.wikipedia.org"))
      return response({
        type: "standard",
        title: "Hip-hop",
        description: "music genre",
        extract: "Hip hop is a music genre formed in the Bronx in the 1970s.",
      });
    return response({}, false);
  };
  const x = await api.fetchGenreInfo("Hip-Hop/Rap", "en", { fetcher });
  assert.equal(x.title, "Hip-hop");
  assert.match(x.description, /Hip hop is a music genre/);
  assert.equal(x.wikidataId, "Q11401");
});

test("genre identity is decided by the whole name, never by an alias or a neighbour", () => {
  assert.deepEqual(api.genreNameKeys("Hip-Hop/Rap").sort(), [
    "hip hop",
    "hip hop rap",
    "rap",
  ]);
  assert.equal(api.sameGenreName("hip hop", "Hip-Hop/Rap"), true);
  assert.equal(api.sameGenreName("urban contemporary", "Hip-Hop/Rap"), false);
  assert.equal(api.sameGenreName("rock", "Rock music"), true);
  assert.equal(api.sameGenreName("rock", "rock and roll"), false);
  // R&B is the sources' own shorthand for rhythm and blues — nothing leaks in
  // from it (a shorthand expands to whole keys, never to single characters).
  assert.deepEqual(api.genreNameKeys("R&B/Soul").sort(), [
    "r and b",
    "r and b soul",
    "rhythm and blues",
    "soul",
  ]);
  assert.equal(api.sameGenreName("Rhythm and blues", "R&B/Soul"), true);
  assert.equal(api.sameGenreName("contemporary R&B", "R&B/Soul"), false);
  assert.equal(api.genrePageTitle("Rock music", "Rock"), true);
  assert.equal(api.genrePageTitle("Hip-hop", "Hip-Hop/Rap"), true);
  assert.equal(api.genrePageTitle("Dance-pop", "dance-pop-test"), true);
  assert.equal(api.genrePageTitle("Urban contemporary", "Hip-Hop/Rap"), false);
  assert.equal(api.genrePageTitle("Urban contemporary", "R&B/Soul"), false);
});

// --- 2.72.0: a Turkish reader must get the Turkish article ------------------
// Turkish Wikipedia keeps the genre at "Hip hop müzik" and the word's other
// meaning at "Hip hop (kültür)" ("Hip-Hop" redirects to the culture). The
// bucket "Hip-Hop/Rap" is never a title, so its own sides have to be asked for.
const trPage = (title, extract, description) => ({
  type: "standard",
  title,
  description,
  extract,
});
const HOP_MUZIK =
  "Hip hop, rap eşliğinde ritmik bir müzik ve kafiyeli ifadelerle oluşturulan bir müzik tarzıdır. Hip hop kültürünün bir parçasıdır.";
const HOP_KULTUR =
  "Hip hop, 1970'li yılların sonunda Amerika'da kötü koşullarda yaşayan siyahilerin eğlenmek için oluşturduğu bir kültür, yaşam tarzı ve sanat akımıdır.";

test("Hip-Hop/Rap reaches the Turkish article through the bucket's own side", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  const asked = [];
  const fetcher = async (url) => {
    if (url.includes("wbsearchentities"))
      return response({ search: [{ id: "Q2529400" }] });
    if (url.includes("wbgetentities"))
      return response({ entities: { Q2529400: urbanContemporary } });
    if (url.includes("tr.wikipedia.org")) {
      // The wiki's own search is a different endpoint from the page summary the
      // candidate order is about; only the summary titles are recorded.
      if (!url.includes("/page/summary/")) return response({}, false);
      const name = decodeURIComponent(
        url.split("/page/summary/")[1] ?? "",
      ).replace(/_/g, " ");
      asked.push(name);
      if (name === "hip-hop müzik" || name === "Hip hop müzik")
        return response(trPage("Hip hop müzik", HOP_MUZIK, "Müzik tarzı"));
      if (name === "Hip-Hop")
        return response(
          trPage("Hip hop (kültür)", HOP_KULTUR, "müzik kültürü"),
        );
      return response({}, false);
    }
    return response({}, false);
  };
  const x = await api.fetchGenreInfo("Hip-Hop/Rap", "tr", { fetcher });
  assert.equal(x.descLang, "tr");
  assert.equal(x.definitionLang, "tr");
  assert.equal(x.fallbackNote, false);
  assert.equal(x.title, "Hip hop müzik");
  assert.match(x.description, /ritmik bir müzik/);
  assert.ok(!/kültür, yaşam tarzı/.test(x.description));
  assert.match(x.descUrl, /tr\.wikipedia\.org\/wiki\/Hip_hop_m%C3%BCzik/);
  // The Turkish "<genre> müzik" spelling is asked for first, so the culture
  // article is never even requested — and if it were, the qualifier rule would
  // still refuse it.
  assert.equal(asked[0], "Hip-Hop müzik");
  assert.ok(asked.includes("hip-hop müzik"), `asked=${asked.join(",")}`);
  assert.ok(!asked.includes("Hip hop (kültür)"));
});

test("a parenthetical qualifier that is not music is another subject", () => {
  assert.equal(api.genrePageTitle("Hip hop (kültür)", "Hip-Hop/Rap"), false);
  assert.equal(api.genrePageTitle("Hip hop (kültür)", "Hip-Hop"), false);
  assert.equal(api.genrePageTitle("Hip hop müzik", "Hip-Hop/Rap"), true);
  assert.equal(api.genrePageTitle("Heavy metal (müzik)", "Metal"), true);
  assert.equal(api.genrePageTitle("Trap (music)", "Trap"), true);
  assert.equal(api.genrePageTitle("Disco (film)", "Disco"), false);
});

test("definitionLang names the language of the paragraph, not of the lead", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  const fetcher = async (url) => {
    if (url.includes("wbsearchentities"))
      return response({ search: [{ id: "Q777" }] });
    if (url.includes("wbgetentities"))
      return response({
        entities: {
          Q777: {
            labels: { en: { language: "en", value: "lead-genre" } },
            descriptions: { tr: { value: "kısa Türkçe tanım" } },
            claims: {
              P31: [{ mainsnak: { datavalue: { value: { id: "Q188451" } } } }],
            },
            sitelinks: {},
          },
        },
      });
    if (url.includes("lucasoe.github.io"))
      return response({
        pageProps: {
          genresAdvancedInfo: {
            description: "An English paragraph about the genre.",
          },
        },
      });
    return response({}, false);
  };
  const x = await api.fetchGenreInfo("lead-genre", "tr", { fetcher });
  assert.equal(x.descLang, "tr");
  assert.equal(x.fallbackNote, true);
  assert.equal(x.definitionLang, "en");
  assert.match(x.description, /^kısa Türkçe tanım\n/);
});

test("definitionLang is en when only the English mirror has a description", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  const x = await api.fetchGenreInfo("mirror-only-genre", "tr", {
    fetcher: async (url) => {
      if (url.includes("wbsearchentities")) return response({ search: [] });
      if (url.includes("lucasoe.github.io"))
        return response({
          pageProps: { genresAdvancedInfo: { description: "Mirror text." } },
        });
      return response({}, false);
    },
  });
  assert.equal(x.description, "Mirror text.");
  assert.equal(x.descLang, "en");
  assert.equal(x.definitionLang, "en");
  assert.equal(x.fallbackNote, true);
});

test("a Turkish entry that fell back to English is refreshed, not served", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  const key = "wtg:genre:v1:tr:refresh-genre";
  memory.set(
    key,
    JSON.stringify({
      revision: 5,
      until: Date.now() + 30 * 864e5,
      value: {
        lang: "tr",
        descLang: "en",
        description: "An English definition that must not be served.",
        artists: [],
        related: [],
        attribution: [],
      },
    }),
  );
  const x = await api.fetchGenreInfo("Refresh-Genre", "tr", {
    fetcher: async (url) => {
      if (url.includes("wbsearchentities")) return response({ search: [] });
      if (url.includes("tr.wikipedia.org"))
        return response(
          trPage("Refresh müzik", "Türkçe taze tanım.", "Müzik tarzı"),
        );
      return response({}, false);
    },
  });
  assert.equal(x.description, "Türkçe taze tanım.");
  assert.equal(x.definitionLang, "tr");
  assert.equal(x.cached, false);
  const stored = JSON.parse(memory.get(key));
  assert.equal(stored.revision, api.cacheRevision("tr"));
  assert.equal(stored.value.definitionLang, "tr");
});

// --- 2.76.0: an old record must not reach the screen, and must not survive ----
// The live client kept `{revision: 5, descLang: "en"}` under the tr key for
// weeks: the reader refused it (correct), but it was never removed or replaced,
// and a current record that had fallen back to English was drawn as the row's
// note — so `describe` was never asked again and the English stayed.
const EN_DEFINITION =
  "A genre of music that originated in African American and Latino communities in the Bronx in the 1970s.";

const seedLegacy = (key, until = Date.now() + 30 * 864e5) =>
  memory.set(
    key,
    JSON.stringify({
      revision: 5,
      until,
      value: {
        query: "Hip-Hop/Rap",
        lang: "tr",
        descLang: "en",
        fallbackNote: true,
        title: null,
        description: EN_DEFINITION,
        related: [],
        artists: [],
        attribution: [],
      },
    }),
  );

test("a pre-2.72 record is refused and removed, never left for another reader", () => {
  memory.clear();
  const key = "wtg:genre:v1:tr:hip-hop/rap";
  seedLegacy(key);
  assert.equal(api.savedGenreInfo("Hip-Hop/Rap", "tr"), undefined);
  // A record that cannot be read is not a record: left in place, the live
  // client re-asked the network on every open and never replaced it.
  assert.equal(memory.get(key), undefined);
});

test("a current record that fell back to English is not this panel's definition", () => {
  memory.clear();
  const key = "wtg:genre:v1:tr:hip-hop/rap";
  memory.set(
    key,
    JSON.stringify({
      revision: api.cacheRevision("tr"),
      until: Date.now() + 30 * 864e5,
      value: {
        query: "Hip-Hop/Rap",
        lang: "tr",
        descLang: "en",
        definitionLang: "en",
        fallbackNote: true,
        title: null,
        description: EN_DEFINITION,
        related: [],
        artists: [],
        attribution: [],
      },
    }),
  );
  // The reader must not hand an English paragraph to a Turkish row as its note:
  // that is what stopped `describe` from ever asking again.
  assert.equal(api.savedGenreInfo("Hip-Hop/Rap", "tr"), undefined);
  // The record itself is a valid fallback, kept for the EN tag; it is the
  // reader's language rule that refuses it, so it stays on disk.
  assert.ok(memory.get(key));
});

test("an English fallback in a Turkish panel is re-asked and the TR answer is written", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  const key = "wtg:genre:v1:tr:hip-hop/rap";
  memory.set(
    key,
    JSON.stringify({
      revision: api.cacheRevision("tr"),
      until: Date.now() + 30 * 864e5,
      value: {
        query: "Hip-Hop/Rap",
        lang: "tr",
        descLang: "en",
        definitionLang: "en",
        fallbackNote: true,
        title: null,
        description: EN_DEFINITION,
        related: [],
        artists: [],
        attribution: [],
      },
    }),
  );
  const x = await api.fetchGenreInfo("Hip-Hop/Rap", "tr", {
    interactive: true,
    fetcher: async (url) => {
      if (url.includes("wbsearchentities")) return response({ search: [] });
      if (url.includes("tr.wikipedia.org/w/api.php"))
        return response({ query: { search: [{ title: "Hip hop müzik" }] } });
      if (url.includes("tr.wikipedia.org"))
        return response(trPage("Hip hop müzik", HOP_MUZIK, "Müzik tarzı"));
      return response({}, false);
    },
  });
  assert.equal(x.definitionLang, "tr");
  assert.match(x.description, /ritmik bir müzik/);
  const stored = JSON.parse(memory.get(key));
  assert.equal(stored.revision, api.cacheRevision("tr"));
  assert.equal(stored.value.definitionLang, "tr");
});

test("the Turkish article is found without Wikidata, through the wiki's own search", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  const urls = [];
  const x = await api.fetchGenreInfo("Hip-Hop/Rap", "tr", {
    interactive: true,
    fetcher: async (url) => {
      urls.push(url);
      // The live client's shared Wikidata budget answers nothing at all.
      if (url.includes("wikidata.org")) return response({ search: [] });
      if (url.includes("lucasoe.github.io")) return response({ pageProps: {} });
      if (url.includes("musicbrainz.org")) return response({ artists: [] });
      if (url.includes("tr.wikipedia.org/w/api.php"))
        return response({ query: { search: [{ title: "Hip hop müzik" }] } });
      if (url.includes("tr.wikipedia.org/api/rest_v1/page/summary/")) {
        if (!url.includes("Hip_hop_m"))
          return response({ type: "disambiguation" });
        return response(trPage("Hip hop müzik", HOP_MUZIK, "Müzik tarzı"));
      }
      return response({}, false);
    },
  });
  assert.equal(x.definitionLang, "tr");
  assert.equal(x.descSource, "wikipedia");
  assert.match(x.description, /ritmik bir müzik/);
  assert.ok(
    urls.some((url) => url.includes("list=search")),
    "the wiki's own search is the route that does not depend on Wikidata",
  );
  assert.ok(
    x.tried.some((t) => t.source === "wikipedia-search" && t.outcome === "hit"),
  );
});

test("a found Turkish definition is written even when the enrichment window closed", async () => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  const key = "wtg:genre:v1:tr:hip-hop/rap";
  seedLegacy(key);
  // The mirror answers, but its enrichment (related rows) never arrives in the
  // 2 s grace: this is the live shape that used to suppress the cache write.
  const x = await api.fetchGenreInfo("Hip-Hop/Rap", "tr", {
    interactive: true,
    fetcher: async (url) => {
      if (url.includes("lucasoe.github.io"))
        return new Promise((resolve) =>
          setTimeout(() => resolve(response({ pageProps: {} })), 2600),
        );
      if (url.includes("wikidata.org")) return response({ search: [] });
      if (url.includes("musicbrainz.org")) return response({ artists: [] });
      if (url.includes("tr.wikipedia.org/w/api.php"))
        return response({ query: { search: [{ title: "Hip hop müzik" }] } });
      if (url.includes("tr.wikipedia.org"))
        return response(trPage("Hip hop müzik", HOP_MUZIK, "Müzik tarzı"));
      return response({}, false);
    },
  });
  assert.equal(x.definitionLang, "tr");
  const stored = JSON.parse(memory.get(key) ?? "null");
  assert.equal(
    stored?.revision,
    api.cacheRevision("tr"),
    "the pre-2.72 record must be replaced",
  );
  assert.equal(stored?.value?.definitionLang, "tr");
});
