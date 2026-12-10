/**
 * 2.76 — born-red: a pre-2.72 cache record (revision 5, descLang "en") is in
 * localStorage when the panel opens, and the live network cannot reach the
 * Turkish article through Wikidata. What reaches the screen, and what is left
 * in the record?
 *
 * The harness is the product module plus the two lines app.tsx hands to the
 * shelf (`note:` and `describe:`). Nothing is re-implemented from memory: the
 * reader/writer under test is the real bundled `src/sources/genre-info.ts`.
 *
 *   node qa/genre-stale-276.mjs            # candidate (working tree)
 *   node qa/genre-stale-276.mjs --base     # base tree at 740737e (2.72)
 *   node qa/genre-stale-276.mjs --src <dir>
 *
 * Exit code 1 when the candidate is red.
 */
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : fallback;
};
const srcRoot = flag("--base")
  ? option(
      "--src",
      path.join(
        process.env.HOME ?? "",
        ".hermes/profiles/renderer-engineer/cache/scratch/base-740737e",
      ),
    )
  : option("--src", root);
const label = srcRoot === root ? "candidate" : path.basename(srcRoot);
const entry = path.join(srcRoot, "src/sources/genre-info.ts");

const memory = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, String(v)),
    removeItem: (k) => memory.delete(k),
    key: (i) => [...memory.keys()][i] ?? null,
    get length() {
      return memory.size;
    },
  },
});

const { outputFiles } = await build({
  entryPoints: [entry],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const api = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const KEY = "wtg:genre:v1:tr:hip-hop/rap";
const ENGLISH =
  "A genre of music that originated in African American and Latino communities in the Bronx in the 1970s. It is characterized by rhythmic spoken rhymes and beats created by DJing and sampling.";
const TURKISH =
  "Hip hop, rap eşliğinde ritmik bir müzik ve kafiyeli ifadelerle oluşturulan bir müzik tarzıdır. Hip hop kültürünün bir parçasıdır.";

const legacyRecord = () => ({
  revision: 5,
  until: Date.now() + 30 * 864e5,
  value: {
    query: "Hip-Hop/Rap",
    lang: "tr",
    descLang: "en",
    fallbackNote: true,
    title: null,
    description: ENGLISH,
    related: [],
    artists: [],
    attribution: [],
  },
});
const fallbackRecord = () => ({
  revision: 6,
  until: Date.now() + 30 * 864e5,
  value: {
    query: "Hip-Hop/Rap",
    lang: "tr",
    descLang: "en",
    definitionLang: "en",
    fallbackNote: true,
    title: null,
    description: ENGLISH,
    related: [],
    artists: [],
    attribution: [],
  },
});

const response = (data, ok = true) => ({
  ok,
  status: ok ? 200 : 404,
  json: async () => data,
});

/**
 * The live client's network on the day of the report: the EveryNoise mirror has
 * no page for the bucket, Wikidata answers 503 (its budget is per IP), the
 * Turkish article's title is not derivable from "Hip-Hop/Rap", and the English
 * mirror has the paragraph. The Turkish Wikipedia's own search knows the title.
 */
function liveNetwork({ allDown = false } = {}) {
  return async (url) => {
    if (allDown) return response({}, false);
    if (url.includes("lucasoe.github.io")) return response({ pageProps: {} });
    // Wikidata knows no item for the bucket: the live client's shared budget
    // answers an empty search rather than the genre's item.
    if (url.includes("wikidata.org")) return response({ search: [] });
    if (url.includes("musicbrainz.org")) return response({ artists: [] });
    if (url.includes("tr.wikipedia.org/w/api.php"))
      return response({ query: { search: [{ title: "Hip hop müzik" }] } });
    if (url.includes("tr.wikipedia.org/api/rest_v1/page/summary/")) {
      // Only the genre's own article exists; the guessed titles are other pages.
      if (!url.includes("Hip_hop_m"))
        return response({ type: "disambiguation" });
      return response({
        type: "standard",
        title: "Hip hop müzik",
        description: "müzik tarzı",
        extract: TURKISH,
        content_urls: {
          desktop: { page: "https://tr.wikipedia.org/wiki/Hip_hop_müzik" },
        },
      });
    }
    if (url.includes("en.wikipedia.org/api/rest_v1/page/summary/"))
      return response({
        type: "standard",
        title: "Hip hop music",
        description: "music genre",
        extract: ENGLISH,
        content_urls: {
          desktop: { page: "https://en.wikipedia.org/wiki/Hip_hop_music" },
        },
      });
    return response({}, false);
  };
}

/**
 * The panel's two lines, as app.tsx writes them:
 *   note:     seedNoteFor(lang, genre) ?? savedGenreInfo(genre, lang)?.info.description
 *   describe: fetchGenreInfo(genre, lang, { interactive: true })
 * and shelf.ts's describe(): a note already in hand is drawn as-is and
 * `describe` is never called.
 */
async function openPanel({ genre, lang, fetcher }) {
  const { seedNoteFor, savedGenreInfo, fetchGenreInfo } = api;
  const note =
    seedNoteFor(lang, genre) ??
    savedGenreInfo(genre, lang)?.info.description?.split("\n")[0];
  if (note) return { row: note, via: "model.note" };
  const info = await fetchGenreInfo(genre, lang, {
    interactive: true,
    fetcher,
  }).catch(() => undefined);
  return {
    row: info?.description?.split("\n")[0] ?? null,
    via: "describe",
    tried: info?.tried?.map((t) => `${t.source}:${t.outcome}:${t.ms}`) ?? null,
  };
}

const storedRecord = () => {
  const raw = memory.get(KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return "unparseable";
  }
};

const rows = [];
async function scenario(name, { seed, network }) {
  memory.clear();
  api.resetGenreInfoStateForTests();
  if (seed) memory.set(KEY, JSON.stringify(seed));
  const out = await openPanel({
    genre: "Hip-Hop/Rap",
    lang: "tr",
    fetcher: liveNetwork(network),
  });
  const record = storedRecord();
  const rowLang =
    out.row === TURKISH ? "tr" : out.row === ENGLISH ? "en" : "none";
  rows.push({
    scenario: name,
    rowLang,
    via: out.via,
    recordRevision: record?.revision ?? null,
    recordDefinitionLang: record?.value?.definitionLang ?? null,
    tried: out.tried ?? null,
  });
}

await scenario("A: rev5 kayıt + canlı ağ (Wikidata 503)", {
  seed: legacyRecord(),
  network: {},
});
await scenario("B: rev6 EN kaydı + canlı ağ", {
  seed: fallbackRecord(),
  network: {},
});
await scenario("C: rev5 kayıt + ağ tamamen yok", {
  seed: legacyRecord(),
  network: { allDown: true },
});

const verdicts = rows.map((row) => {
  if (row.scenario.startsWith("A:"))
    return (
      row.rowLang === "tr" &&
      row.recordRevision === 6 &&
      row.recordDefinitionLang === "tr"
    );
  if (row.scenario.startsWith("B:"))
    return row.rowLang === "tr" && row.recordDefinitionLang === "tr";
  return row.recordRevision !== 5;
});

for (const [i, row] of rows.entries())
  console.log(`${verdicts[i] ? "YESIL" : "KIRMIZI"} ${JSON.stringify(row)}`);
const red = verdicts.filter((one) => !one).length;
console.log(`${label.toUpperCase()} RED=${red}/${rows.length}`);
if (srcRoot === root) process.exit(red ? 1 : 0);
process.exit(0);
