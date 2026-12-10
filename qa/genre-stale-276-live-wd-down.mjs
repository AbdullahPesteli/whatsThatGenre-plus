/**
 * 2.76 — why live shows English while the headless module shows Turkish.
 * Real network, interactive path, but Wikidata answers 503 (its per-IP budget
 * is what the live client actually hits). Everything else is real.
 *
 * Usage: node qa/genre-stale-276-live-wd-down.mjs
 */
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const memory = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, String(v)),
    removeItem: (k) => memory.delete(k),
  },
});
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
const KEY = "wtg:genre:v1:tr:hip-hop/rap";
memory.set(
  KEY,
  JSON.stringify({
    revision: 5,
    until: Date.now() + 30 * 864e5,
    value: {
      lang: "tr",
      descLang: "en",
      fallbackNote: true,
      description:
        "A genre of music that originated in African American and Latino communities in the Bronx in the 1970s.",
      related: [],
      artists: [],
      attribution: [],
    },
  }),
);
api.resetGenreInfoStateForTests();
const started = Date.now();
const info = await api.fetchGenreInfo("Hip-Hop/Rap", "tr", {
  interactive: true,
  fetcher: async (url, init) => {
    if (url.includes("wikidata.org")) return new Response("", { status: 503 });
    return fetch(url, init);
  },
});
const raw = memory.get(KEY);
const record = raw ? JSON.parse(raw) : null;
console.log(
  JSON.stringify(
    {
      ms: Date.now() - started,
      definitionLang: info.definitionLang,
      descSource: info.descSource,
      description: info.description?.slice(0, 80) ?? null,
      recordRevision: record?.revision ?? null,
      recordDefinitionLang: record?.value?.definitionLang ?? null,
      tried: info.tried.map((t) => `${t.source}:${t.outcome}:${t.ms}`),
    },
    null,
    1,
  ),
);
process.exit(0);
