// 2.72.0 — taban (HEAD) ile aday (çalışma ağacı) aynı oturumda, aynı hızda:
// 30 türün TR tanımı. Kota etkisi iki tarafı eşit vursun diye tür tür dönüşümlü.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const outDir = resolve(root, "qa/definition-272");
const scratch = resolve(root, ".scratch/definition-272");
mkdirSync(outDir, { recursive: true });
mkdirSync(scratch, { recursive: true });
const BASE = execFileSync("git", ["rev-parse", "HEAD"], {
  cwd: root,
  encoding: "utf8",
}).trim();
const only = process.argv.slice(2).flatMap((a) => a.split(",")).filter(Boolean);
const GENRES = (
  only.length
    ? JSON.parse(
        readFileSync(resolve(root, "qa/data-262/genre-list.json"), "utf8"),
      ).filter((g) => only.includes(g))
    : JSON.parse(
        readFileSync(resolve(root, "qa/data-262/genre-list.json"), "utf8"),
      )
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const memory = new Map();
globalThis.localStorage = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
};

async function load(entry) {
  const { outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  return import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].text).toString("base64")
  );
}

const raw = execFileSync(
  "git",
  ["show", `${BASE}:src/sources/genre-info.ts`],
  { cwd: root, encoding: "utf8" },
);
// .scratch/definition-272/<file> -> ../../src/... resolves into the repo.
const basePath = resolve(scratch, "genre-info.ts");
writeFileSync(
  basePath,
  raw
    .replace(/from "\.\.\//g, 'from "../../src/')
    .replace(/from "\.\//g, 'from "../../src/sources/'),
);
const base = await load(basePath);
const candidate = await load(resolve(root, "src/sources/genre-info.ts"));

const run = async (api, genre) => {
  memory.clear();
  api.resetGenreInfoStateForTests();
  const info = await api.fetchGenreInfo(genre, "tr", {
    fetcher: (url, init) => fetch(url, init),
  });
  return {
    shownLang: info.descLang ?? null,
    definitionLang: info.definitionLang ?? null,
    source: info.descSource ?? null,
    title: info.title ?? null,
    url: info.descUrl ?? null,
    description: info.description ? info.description.slice(0, 200) : null,
    // Only the route that produces the definition: a MusicBrainz hiccup does not
    // change what the reader is shown.
    errored: info.tried.some(
      (t) => t.outcome === "error" && /^(?:wikidata|wikipedia)/.test(t.source),
    ),
    tried: info.tried.map((t) => `${t.source}:${t.outcome}:${t.ms}`),
  };
};

// The shared Wikidata search endpoint answers 429/"too busy" in bursts; a row
// that saw one is re-asked rather than reported as a product answer.
const runClean = async (api, genre) => {
  let last;
  for (let attempt = 0; attempt < 4; attempt++) {
    last = await run(api, genre);
    if (!last.errored) return last;
    await sleep(6000);
  }
  return last;
};

const rows = [];
let order = 0;
for (const genre of GENRES) {
  const first = order++ % 2 === 0;
  const a = await runClean(first ? candidate : base, genre);
  await sleep(1200);
  const b = await runClean(first ? base : candidate, genre);
  await sleep(1200);
  const before = first ? b : a;
  const after = first ? a : b;
  rows.push({ genre, before, after });
  process.stderr.write(
    `${genre.padEnd(14)} önce=${(before.shownLang ?? "—").padEnd(2)}/${
      before.source ?? "—"
    }  sonra=${(after.shownLang ?? "—").padEnd(2)}/${
      after.source ?? "—"
    }${after.errored ? " (hata)" : ""}\n`,
  );
}

const count = (key) => rows.filter((r) => r[key].shownLang === "tr").length;
const summary = {
  base: BASE,
  beforeTr: count("before"),
  afterTr: count("after"),
  beforeErrored: rows.filter((r) => r.before.errored).map((r) => r.genre),
  afterErrored: rows.filter((r) => r.after.errored).map((r) => r.genre),
};
writeFileSync(
  resolve(outDir, only.length ? "kiyas-tek.json" : "kiyas-30.json"),
  `${JSON.stringify({ summary, rows }, null, 2)}\n`,
);
console.log(
  `taban ${BASE.slice(0, 7)}: TR tanım ${summary.beforeTr}/30 → aday: ${summary.afterTr}/30`,
);
console.log(
  `hatalı satır — taban: ${summary.beforeErrored.join(",") || "yok"} | aday: ${
    summary.afterErrored.join(",") || "yok"
  }`,
);
