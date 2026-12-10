// Born-red evidence: the same two checks run against the BASE tree (43114f7)
// and against the working tree. Fails loudly if the base somehow passes.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = "43114f7";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const out = resolve(root, "qa/data-262");
const scratch = resolve(root, ".scratch/born-red");
mkdirSync(out, { recursive: true });
mkdirSync(scratch, { recursive: true });

const memory = new Map();
globalThis.localStorage = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
};

const response = (data, ok = true) => ({
  ok,
  status: ok ? 200 : 404,
  headers: { get: () => null },
  json: async () => data,
});

/** Extract one file from the base commit and make its imports resolvable there. */
function baseSource(path) {
  const raw = execFileSync("git", ["show", `${BASE}:${path}`], {
    cwd: root,
    encoding: "utf8",
  });
  // .scratch/born-red/<file> -> repo: "../../src/..." resolves to the current tree
  return raw
    .replace(/from "\.\.\//g, 'from "../../src/')
    .replace(/from "\.\//g, 'from "../../src/sources/');
}

async function bundleCurrent(entry) {
  const { outputFiles } = await build({
    entryPoints: [resolve(root, entry)],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
  );
}

async function bundleBase(entry) {
  const target = resolve(scratch, entry.split("/").pop());
  writeFileSync(target, baseSource(entry));
  const { outputFiles } = await build({
    entryPoints: [target],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
  );
}

const urbanItem = {
  labels: { en: { language: "en", value: "urban contemporary" } },
  descriptions: { tr: { value: "müzik radyo formatı" } },
  claims: { P31: [{ mainsnak: { datavalue: { value: { id: "Q188451" } } } }] },
  sitelinks: {
    enwiki: { title: "Urban contemporary" },
    trwiki: { title: "Urban contemporary" },
  },
};
const liveFetcher = async (url) => {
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
    return response({ entities: { Q2529400: urbanItem } });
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

async function hipHopVerdict(label, api) {
  api.resetGenreInfoStateForTests();
  memory.clear();
  const info = await api.fetchGenreInfo("Hip-Hop/Rap", "tr", {
    fetcher: liveFetcher,
  });
  const urban = /urban contemporary/i.test(info.description ?? "") ||
    /urban contemporary/i.test(info.title ?? "");
  const verdict = urban ? "KIRMIZI (urban contemporary döndü)" : "YEŞİL (tanım yok)";
  console.log(`${label}: ${verdict} — title=${info.title} description=${(info.description ?? "null").slice(0, 60)}`);
  return urban;
}

const baseGenreInfo = await bundleBase("src/sources/genre-info.ts");
const currentGenreInfo = await bundleCurrent("src/sources/genre-info.ts");

const baseRed = await hipHopVerdict(`taban ${BASE} — Hip-Hop/Rap`, baseGenreInfo);
const candidateWrong = await hipHopVerdict("aday (çalışma ağacı) — Hip-Hop/Rap", currentGenreInfo);

// Manual-skip race: the base has no operation-id guard to test at all.
const baseSignals = Boolean(
  execFileSync("git", ["ls-tree", "--name-only", BASE, "src/sources/shelf-signals.ts"], {
    cwd: root,
    encoding: "utf8",
  }).trim(),
);
const signals = await bundleCurrent("src/sources/shelf-signals.ts");
signals.resetShelfSignalsForTests();
const intent = signals.beginPlay("spotify:track:AAAAAAAAAAAAAAAAAAAAAA", 1000);
const manual = signals.resolvePlay(intent, "spotify:track:BBBBBBBBBBBBBBBBBBBBBB", 1200);
const own = signals.resolvePlay(signals.beginPlay("spotify:track:AAAAAAAAAAAAAAAAAAAAAA", 1000), "spotify:track:AAAAAAAAAAAAAAAAAAAAAA", 1200);
console.log(
  `taban ${BASE} — elle skip: ${baseSignals ? "modül var" : "KIRMIZI (shelf-signals yok, test koşamaz)"}`,
);
console.log(`aday — elle skip: ${manual.verdict === "manual" ? "YEŞİL" : "KIRMIZI"} (manual=${manual.verdict}, own=${own.verdict})`);

if (!baseRed || candidateWrong || baseSignals || manual.verdict !== "manual" || own.verdict !== "own") {
  console.error("Born-red kanıtı tutmadı");
  process.exit(1);
}

// Base 30-genre answers, so the report can show before/after honestly.
const GENRES = JSON.parse(readFileSync(resolve(out, "genre-list.json"), "utf8"));
const rows = [];
for (const name of GENRES) {
  baseGenreInfo.resetGenreInfoStateForTests();
  memory.clear();
  const info = await baseGenreInfo.fetchGenreInfo(name, "tr", {
    fetcher: (url, init) => fetch(url, init),
  });
  rows.push({
    genre: name,
    title: info.title ?? null,
    source: info.descSource ?? null,
    description: info.description ? info.description.slice(0, 220) : null,
    url: info.descUrl ?? null,
  });
  process.stderr.write(`taban ${name}: ${info.title ?? "—"} (${info.descSource ?? "—"})\n`);
}
writeFileSync(resolve(out, "taban-30.json"), `${JSON.stringify(rows, null, 2)}\n`);
console.log(`taban 30 tür yanıtı: ${resolve(out, "taban-30.json")}`);
