// 2.69.0 — the shelf's definition line: what fetchGenreInfo answers for the
// genre names a chip actually carries, on the interactive path the shelf uses
// (5 s deadline, real network).
//
// Usage: node qa/neighbours-269/definition.mjs [--src <dir>] [--label <name>]
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : args[at + 1];
};
const srcRoot = resolve(arg("src", "src"));
const label = arg("label", "candidate");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const outDir = resolve(root, "qa/neighbours-269");
mkdirSync(outDir, { recursive: true });

const memory = new Map();
globalThis.localStorage = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
  key: (i) => [...memory.keys()][i] ?? null,
  get length() {
    return memory.size;
  },
};

const { outputFiles } = await build({
  entryPoints: [resolve(root, `${srcRoot}/sources/genre-info.ts`)],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  target: "es2022",
});
const info = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);

// The names a Deezer/Spotify chip really carries for these seeds, plus the
// treble of bucket labels that share the same shape.
const NAMES = ["Hip-Hop/Rap", "R&B/Soul", "Lo-Fi", "Trip-Hop", "Jazz"];

const out = [];
for (const name of NAMES) {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const requests = [];
  const started = Date.now();
  const result = await info
    .fetchGenreInfo(name, "tr", {
      interactive: true,
      fetcher: async (url, init) => {
        const res = await fetch(url, init);
        requests.push(`${url} -> ${res.status}`);
        return res;
      },
    })
    .catch((error) => ({ error: String(error) }));
  const row = {
    name,
    ms: Date.now() - started,
    title: result.title ?? null,
    source: result.descSource ?? null,
    descUrl: result.descUrl ?? null,
    description: (result.description ?? "").split("\n")[0].slice(0, 120),
    tried: result.tried ?? [],
    requests,
  };
  out.push(row);
  console.log(
    `${label} | ${name} | ${row.title ?? "—"} | ${row.source ?? "—"} | ${row.description ? "VAR" : "YOK"} | ${row.ms}ms`,
  );
}
writeFileSync(
  resolve(outDir, `definition-${label}.json`),
  JSON.stringify({ when: new Date().toISOString(), label, rows: out }, null, 2),
);
