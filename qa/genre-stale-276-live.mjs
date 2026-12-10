/**
 * 2.76 — the live shape of the bug, measured on the real network.
 *
 * Jack's screen showed an English definition while the record under
 * `wtg:genre:v1:tr:hip-hop/rap` was still revision 5. The 2.72 measurement
 * (qa/definition-272/measure.mjs) only ever exercised the NON-interactive path,
 * so the interactive path — 5 s deadline, 2 s enrichment grace, and the write
 * gate after it — was never measured. This probe injects the same stale record
 * and calls the interactive path exactly like the panel does.
 *
 * Usage: node qa/genre-stale-276-live.mjs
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
    key: (i) => [...memory.keys()][i] ?? null,
    get length() {
      return memory.size;
    },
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
const STALE = {
  revision: 5,
  until: Date.now() + 30 * 864e5,
  value: {
    query: "Hip-Hop/Rap",
    lang: "tr",
    descLang: "en",
    fallbackNote: true,
    title: null,
    description:
      "A genre of music that originated in African American and Latino communities in the Bronx in the 1970s.",
    related: [],
    artists: [],
    attribution: [],
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
const RUNS = Number(process.argv[2] ?? 3);

for (let i = 0; i < RUNS; i++) {
  memory.clear();
  memory.set(KEY, JSON.stringify(STALE));
  api.resetGenreInfoStateForTests();
  const started = Date.now();
  const info = await api.fetchGenreInfo("Hip-Hop/Rap", "tr", {
    interactive: true,
    fetcher: (url, init) => fetch(url, init),
  });
  const ms = Date.now() - started;
  const raw = memory.get(KEY);
  const record = raw ? JSON.parse(raw) : null;
  rows.push({
    run: i + 1,
    ms,
    descriptionLang: info.definitionLang ?? null,
    descLang: info.descLang ?? null,
    descSource: info.descSource ?? null,
    description: info.description ? info.description.slice(0, 90) : null,
    recordRevision: record?.revision ?? null,
    recordDefinitionLang: record?.value?.definitionLang ?? null,
    tried: info.tried.map((t) => `${t.source}:${t.outcome}:${t.ms}`).join(" "),
  });
  await sleep(1200);
}

for (const row of rows) console.log(JSON.stringify(row, null, 1));
process.exit(0);
