// 2.81 — what the shipped definition path answers for the 30 common genres.
// Runs the product module itself (esbuild → data: URL) against the same public
// endpoints the extension uses, one fresh localStorage per run, so «önce»
// (the base commit) and «sonra» (the candidate) are measured by the same code
// path.
//
//   node qa/definition-281/tanim-tablo.mjs once   /path/to/base/src
//   node qa/definition-281/tanim-tablo.mjs sonra
//
// Writes qa/definition-281/<label>.json. Read-only HTTP GETs.
import { buildSync } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const label = process.argv[2] ?? "sonra";
const srcRoot = process.argv[3] ? resolve(process.argv[3]) : join(root, "src");
mkdirSync(here, { recursive: true });

const genres = JSON.parse(
  readFileSync(join(root, "qa/data-262/genre-list.json")),
);

const memory = new Map();
globalThis.localStorage = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
};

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

const out = {};
const file = join(here, `${label}.json`);
for (const genre of genres) {
  memory.clear();
  api.resetGenreInfoStateForTests();
  const started = Date.now();
  let info;
  try {
    // The plugin's own call: the panel asks with `interactive: true` (2 s grace,
    // 5 s deadline). Anything else measures a path the reader never sees.
    info = await api.fetchGenreInfo(genre, "tr", { now: Date.now(), interactive: true });
  } catch (error) {
    out[genre] = { error: String(error?.message ?? error) };
    continue;
  }
  out[genre] = {
    description: info.description,
    definitionLang: info.definitionLang,
    descLang: info.descLang,
    descSource: info.descSource,
    title: info.title,
    descUrl: info.descUrl,
    attribution: info.attribution,
    tried: info.tried.map(
      (one) =>
        `${one.source}:${one.outcome}${one.ms > 1500 ? `(${one.ms}ms)` : ""}`,
    ),
    ms: Date.now() - started,
  };
  writeFileSync(file, JSON.stringify(out, null, 2));
  const head = (info.description ?? "").split("\n")[0].slice(0, 64);
  console.log(
    `${genre.padEnd(14)} ${String(info.descSource ?? "-").padEnd(10)} ${String(info.definitionLang).padEnd(3)} ${head}`,
  );
}
writeFileSync(file, JSON.stringify(out, null, 2));
console.log(`\n${file}: ${Object.keys(out).length} genres`);
