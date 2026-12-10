// Probe: what the shipped definition path answers for the 30 common genres.
// Writes qa/data-262/tanim-tablosu.md (30 rows, source URL) and the raw JSON.
// Read-only HTTP GETs against the same public endpoints the extension uses.
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const out = resolve(root, "qa/data-262");
mkdirSync(out, { recursive: true });

const memory = new Map();
globalThis.localStorage = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
};

const { outputFiles } = await build({
  entryPoints: [resolve(root, "src/sources/genre-info.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const api = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);

const GENRES = JSON.parse(readFileSync(resolve(out, "genre-list.json"), "utf8"));

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const lookup = async (name) => {
  api.resetGenreInfoStateForTests();
  memory.clear();
  try {
    return await api.fetchGenreInfo(name, "tr", {
      fetcher: (url, init) => fetch(url, init),
    });
  } catch (error) {
    return { description: null, title: null, descSource: null, tried: [], error: String(error) };
  }
};

const rows = [];
for (const name of GENRES) {
  const started = Date.now();
  let info = await lookup(name);
  // A 429 is not an answer: retry the row instead of reporting a gap as "yok".
  let attempt = 1;
  while (
    attempt < 4 &&
    !info.description &&
    (info.tried ?? []).some(({ outcome }) => outcome === "error")
  ) {
    await sleep(20000);
    info = await lookup(name);
    attempt++;
  }
  const titleKeys = info.title ? api.genreNameKeys(info.title) : [];
  const ownKey = api.genreNameKeys(name)[0];
  const exact = titleKeys.length > 0 && titleKeys[0] === ownKey;
  // Musicalyst has no title field: it serves the file for the genre's own slug,
  // so a hit there is the genre's own page by construction.
  const slug = info.descUrl
    ? decodeURIComponent(info.descUrl.split("/").pop() ?? "").replace(/\.json$/, "")
    : null;
  const match = !info.description
    ? "yok"
    : info.descSource === "musicalyst" || info.descSource === "wikidata"
      ? "tamam"
      : exact
        ? "tamam"
        : api.genrePageTitle(info.title ?? "", name)
          ? "yönlendirme"
          : "yok";
  rows.push({
    genre: name,
    title: info.title ?? (info.descSource === "musicalyst" ? slug : null),
    source: info.descSource ?? null,
    descLang: info.descLang ?? null,
    attempt,
    match,
    url: info.descUrl ?? null,
    description: info.description ? info.description.slice(0, 220) : null,
    tried: (info.tried ?? []).map(({ source, outcome }) => `${source}:${outcome}`),
    ms: Date.now() - started,
  });
  process.stderr.write(`${name}: ${match} (${info.descSource ?? "—"})\n`);
}

const cell = (value) => (value === null || value === undefined ? "—" : String(value).replace(/\|/g, "\\|"));
const lines = [
  "# 2.62.0 — tür tanımı tablosu (30 yaygın tür)",
  "",
  "Ölçüm: `qa/data-262/genre-definitions.mjs`, `src/sources/genre-info.ts`in kendisi",
  "üzerinden gerçek Wikipedia/Wikidata/Musicalyst yanıtlarıyla; TR arayüz dili,",
  `tarih ${new Date().toISOString()}. Tanım yalnız türün **kendi** sayfasından gelir.`,
  "",
  "- **tamam** — tanım, türün kendi adını taşıyan sayfadan (yalnız \"… music\" kuyruğu farkı).",
  "  Musicalyst'te başlık alanı yoktur: dosya adı doğrudan türün kendi slug'ıdır.",
  "- **yönlendirme** — sayfa başlığı türün başka bir adı (ör. `Hip-Hop/Rap` → `Hip-hop`); tanım o sayfadan.",
  "  Wikidata satırlarında \"başlık\" öğenin etiketidir; kimlik P31 + etiket eşleşmesiyle doğrulanır.",
  "- **yok** — hiçbir sayfa bu türün sayfası sayılmadı: tanım çizilmez (yanlış tanımdansa yok).",
  "",
  "| tür | kaynak başlığı | eşleşme | kaynak URL |",
  "|---|---|---|---|",
  ...rows.map(
    (row) =>
      `| ${cell(row.genre)} | ${cell(row.title)}${row.source ? ` (${row.source})` : ""} | ${row.match} | ${cell(row.url)} |`,
  ),
  "",
  `Sayım: ${["tamam", "yönlendirme", "yok"].map((k) => `${k} ${rows.filter((r) => r.match === k).length}`).join(", ")} — 30 satır.`,
  `429 sonrası yeniden denenen satır: ${rows.filter((r) => r.attempt > 1).length}.`,
  "",
];

writeFileSync(resolve(out, "tanim-tablosu.md"), lines.join("\n"));
writeFileSync(resolve(out, "tanim-tablosu.json"), `${JSON.stringify(rows, null, 2)}\n`);
console.log(`30 satır yazıldı: ${resolve(out, "tanim-tablosu.md")}`);
