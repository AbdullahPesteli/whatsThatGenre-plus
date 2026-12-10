// 2.72.0 — 30 türlük listenin TR tanım ölçümü (gerçek ağ, ürün modülü).
// Kullanım: node qa/definition-272/measure.mjs <etiket>   -> qa/definition-272/<etiket>-30.json
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const outDir = resolve(root, "qa/definition-272");
mkdirSync(outDir, { recursive: true });
const label = process.argv[2] ?? "olcum";
const pause = Number(process.argv[4] ?? 1100);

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
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const GENRES = JSON.parse(
  readFileSync(resolve(root, "qa/data-262/genre-list.json"), "utf8"),
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const summaryUrl = (lang, title) =>
  `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
    title.replace(/ /g, "_"),
  )}`;

// The TR page is measured on its own, without the module's budget: does the
// Turkish Wikipedia have this genre's own article at all?
async function trPage(name) {
  const parts = [
    ...new Set(
      [name, ...name.split(/[,\/]/)].map((p) => p.trim()).filter(Boolean),
    ),
  ].filter((p) => !p.includes("/"));
  for (const part of parts) {
    for (const title of [part, `${part} (müzik)`]) {
      const r = await fetch(summaryUrl("tr", title), {
        headers: {
          "Api-User-Agent":
            "WhatsThatGenre/2.3.3 (https://github.com/AbdullahPesteli/whatsThatGenre-plus)",
        },
      });
      if (!r.ok) continue;
      const b = await r.json();
      if (b?.type === "standard" && b?.extract)
        return {
          asked: title,
          page: b.title,
          redirect: b.title !== title,
          desc: b.description ?? null,
          extract: b.extract.slice(0, 120),
        };
    }
    await sleep(300);
  }
  return null;
}

const rows = [];
for (const genre of GENRES) {
  memory.clear();
  api.resetGenreInfoStateForTests();
  const info = await api.fetchGenreInfo(genre, "tr", {
    fetcher: (url, init) => fetch(url, init),
  });
  await sleep(pause);
  const moduleOnly = process.argv[3] === "module-only";
  const page = moduleOnly ? null : await trPage(genre);
  if (!moduleOnly) await sleep(pause);
  const row = {
    genre,
    errored: info.tried.some((t) => t.outcome === "error"),
    trPage: page?.page ?? null,
    trAsked: page?.asked ?? null,
    trRedirect: page?.redirect ?? null,
    trPageStatus: page ? "tamam" : "yok",
    shownLang: info.descLang ?? null,
    definitionLang: info.definitionLang ?? null,
    descSource: info.descSource ?? null,
    title: info.title ?? null,
    descUrl: info.descUrl ?? null,
    fallbackNote: info.fallbackNote,
    description: info.description ? info.description.slice(0, 260) : null,
    tried: info.tried.map((t) => `${t.source}:${t.outcome}:${t.ms}`),
  };
  rows.push(row);
  process.stderr.write(
    `${genre.padEnd(14)} TR=${row.trPage ?? "—"} gösterilen=${
      row.shownLang ?? "—"
    }/${row.definitionLang ?? "—"} ${row.descSource ?? "—"}\n`,
  );
}

const trOk = rows.filter((r) => r.shownLang === "tr").length;
const pageOk = rows.filter((r) => r.trPageStatus === "tamam").length;
const errored = rows.filter((r) => r.errored).map((r) => r.genre);
writeFileSync(
  resolve(outDir, `${label}-30.json`),
  `${JSON.stringify({ label, trOk, pageOk, errored, rows }, null, 2)}\n`,
);
console.log(
  `${label}: TR tanım gösterilen=${trOk}/30, TR sayfası bulunan=${pageOk}/30` +
    (errored.length ? `, HATALI (kota): ${errored.join(", ")}` : ""),
);
