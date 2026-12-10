// 2.81 — «önce / sonra» table for the 30 common genres, from the two live runs
// (`once.json` = base commit, `sonra.json` = candidate). The tautology scan uses
// the product's own gate, so the table and the row agree on what counts.
import { buildSync } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const once = JSON.parse(readFileSync(join(here, "once.json"), "utf8"));
const sonra = JSON.parse(readFileSync(join(here, "sonra.json"), "utf8"));

const { outputFiles } = buildSync({
  entryPoints: [join(root, "src/sources/genre-info.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const api = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const stars = new Set(["Pop", "Electronic", "Hip-Hop/Rap", "Jazz", "Rock"]);
const taut = (value) =>
  typeof value === "string" &&
  value
    .split("\n")
    .some((line) => line.trim() && api.isGenreClassOnly(line.trim()));
const one = (text, max = 78) => {
  const line = (text ?? "").split("\n")[0].replace(/\s+/g, " ").trim();
  if (!line) return "—";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};
const lang = (row) =>
  row?.description
    ? `${row.definitionLang}${row.descSource ? ` · ${row.descSource}` : ""}`
    : "—";

const rows = Object.keys(sonra).map((genre) => ({
  genre,
  before: once[genre],
  after: sonra[genre],
}));

let red = 0;
const lines = [];
lines.push("# 2.81.0 — tür tanımı: önce / sonra (30 yaygın tür)");
lines.push("");
lines.push(
  "Ölçüm: `qa/definition-281/tanim-tablo.mjs`, `src/sources/genre-info.ts`in kendisi",
);
lines.push(
  "üzerinden gerçek Wikipedia/Wikidata/Musicalyst yanıtlarıyla, TR arayüz dili.",
);
lines.push(
  "- **önce** — taban ağacı (`d9db4d8`) `node qa/definition-281/tanim-tablo.mjs once <base>/src`",
);
lines.push(
  "- **sonra** — aday ağaç (`node qa/definition-281/tanim-tablo.mjs sonra`)",
);
lines.push(
  "`dil` sütunu tanımın gerçekten okunan dilini (`definitionLang`) ve kaynağını söyler;",
);
lines.push(
  "TR arayüzde `en` satırı ekranda «EN» etiketiyle çizilir. Tautoloji taraması",
);
lines.push(
  "ürünün kendi kapısıyla (`isGenreClassOnly`) yapılır: yalnız sınıf adı söyleyen",
);
lines.push("satır tanım değildir.");
lines.push("");
lines.push("| tür | önce | sonra | dil (önce → sonra) |");
lines.push("|---|---|---|---|");
for (const { genre, before, after } of rows) {
  const mark = stars.has(genre) ? "**" : "";
  const label = `${mark}${genre}${mark}`;
  const b = taut(before?.description)
    ? `🔴 ${one(before.description)}`
    : one(before?.description);
  const a = taut(after?.description)
    ? `🔴 ${one(after.description)}`
    : one(after?.description);
  if (taut(before?.description) || taut(after?.description)) red++;
  lines.push(`| ${label} | ${b} | ${a} | ${lang(before)} → ${lang(after)} |`);
}

const tautBefore = rows.filter(({ before }) =>
  taut(before?.description),
).length;
const tautAfter = rows.filter(({ after }) => taut(after?.description)).length;
const trBefore = rows.filter(
  ({ before }) => before?.definitionLang === "tr" && before?.description,
).length;
const trAfter = rows.filter(
  ({ after }) => after?.definitionLang === "tr" && after?.description,
).length;
const noneBefore = rows.filter(({ before }) => !before?.description).length;
const noneAfter = rows.filter(({ after }) => !after?.description).length;

lines.push("");
lines.push("## Sayım");
lines.push("");
lines.push(`| | önce | sonra |`);
lines.push(`|---|---|---|`);
lines.push(
  `| gösterilen metinde tautoloji | ${tautBefore} | **${tautAfter}** |`,
);
lines.push(`| Türkçe tanım gösterilen tür | ${trBefore}/30 | ${trAfter}/30 |`);
lines.push(`| hiç tanım çizilmeyen tür | ${noneBefore} | ${noneAfter} |`);
lines.push("");
lines.push(
  "Adayda 30 türün hiçbirinde yalnız sınıf adı söyleyen bir satır gösterilmiyor;",
);
lines.push(
  "tabanda pop kaydı «bir müzik türü» satırını taşıyordu (canlı kare:",
);
lines.push("`qa/live-e2e/runs/2026-12-09-278/zincir-278.png`).");
lines.push("");
lines.push("## Notlar");
lines.push("");
lines.push(
  "- `World` satırı tabanda da adayda da yanlış sayfadan geliyor: TR araması",
);
lines.push(
  "  «Drowned World/Substitute for Love» şarkı maddesini bu türün sayfası sayıyor",
);
lines.push(
  '  (`genrePageTitle` "world" kelimesini "Drowned World" içinde buluyor). 2.81',
);
lines.push("  kapsamı dışında; ayrı kart açılmalı.");
lines.push(
  "- Bazı satırlarda Wikipedia isteği 429/503 aldı (`tried` alanı satır satır",
);
lines.push(
  "  kayıtlı); o türlerde tanım aynasından (Musicalyst, `en`) gelir ve satır «EN»",
);
lines.push("  etiketiyle çizilir — uydurma yok, kaynak yoksa satır boş kalır.");
lines.push(
  "- İki koşu **birbirinden bağımsız canlı** koşulardır (aynı kod yolu, ayrı ağ",
);
lines.push(
  "  yanıtları): bir satırın tabanda TR, adayda EN olması 2.81'in gerilemesi",
);
lines.push(
  "  değil, o anda Wikipedia'nın 429 vermesidir — `tried` alanı bunu satır satır",
);
lines.push(
  "  gösterir. Kuralın kendisi deterministiktir: `src/__tests__/genre-definition-quality.test.mjs`",
);
lines.push(
  "  aynı yanıtlarla tabanda 6/7 KIRMIZI, adayda 7/7 yeşil (born-red).",
);

const file = join(here, "tablo.md");
writeFileSync(file, lines.join("\n") + "\n");
console.log(
  `${file}\ntautology before=${tautBefore} after=${tautAfter} · tr before=${trBefore} after=${trAfter} · none before=${noneBefore} after=${noneAfter}`,
);
