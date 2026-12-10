// TR Vikipedi'de tür sayfası hangi başlık biçiminde var? (varyant taraması)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const outDir = resolve(root, "qa/definition-272");
mkdirSync(outDir, { recursive: true });
const GENRES = JSON.parse(
  readFileSync(resolve(root, "qa/data-262/genre-list.json"), "utf8"),
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const variants = (name) => {
  const parts = [
    ...new Set(
      [name, ...name.split(/[,\/]/)].map((p) => p.trim()).filter(Boolean),
    ),
  ].filter((p) => !p.includes("/"));
  return parts.flatMap((p) => {
    const spaced = p.replace(/-/g, " ").replace(/\s+/g, " ").trim();
    return [
      p,
      `${p} müzik`,
      `${p} (müzik)`,
      ...(spaced !== p ? [spaced, `${spaced} müzik`] : []),
    ];
  });
};

async function probe(title) {
  const url = `https://tr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
    title.replace(/ /g, "_"),
  )}`;
  const r = await fetch(url, {
    headers: {
      "Api-User-Agent":
        "WhatsThatGenre/2.3.3 (https://github.com/AbdullahPesteli/whatsThatGenre-plus)",
    },
  });
  if (!r.ok) return { title, status: r.status };
  const b = await r.json();
  return {
    title,
    status: r.status,
    type: b?.type ?? null,
    page: b?.title ?? null,
    redirect: b?.title && b.title !== title ? b.title : null,
    description: b?.description ?? null,
    extract: (b?.extract ?? "").slice(0, 90),
  };
}

const rows = [];
for (const genre of GENRES) {
  const found = [];
  for (const v of variants(genre)) {
    const r = await probe(v);
    if (r.status === 200) found.push(r);
    await sleep(120);
  }
  rows.push({ genre, found });
  process.stderr.write(
    `${genre}: ${
      found
        .map(
          (f) =>
            `${f.title}->${f.page} [${f.type}] ${f.redirect ? "YÖNLENDİRME " : ""}${f.description ?? ""}`,
        )
        .join(" || ") || "—"
    }\n`,
  );
}
writeFileSync(
  resolve(outDir, "tr-varyantlar.json"),
  `${JSON.stringify(rows, null, 2)}\n`,
);
console.log("yazıldı: qa/definition-272/tr-varyantlar.json");
