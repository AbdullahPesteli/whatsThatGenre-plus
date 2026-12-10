// 2.72.0 — TR tanım yolunun gerçek ağ ölçümü (ürün modülü ile).
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const out = resolve(root, "qa/definition-272");
mkdirSync(out, { recursive: true });

const memory = new Map();
globalThis.localStorage = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
};

export async function load() {
  const { outputFiles } = await build({
    entryPoints: [resolve(root, "src/sources/genre-info.ts")],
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

async function j(url) {
  const r = await fetch(url, {
    headers: {
      "Api-User-Agent":
        "WhatsThatGenre/2.3.3 (https://github.com/AbdullahPesteli/whatsThatGenre-plus)",
    },
  });
  if (!r.ok) return { status: r.status };
  return { status: r.status, body: await r.json() };
}

const wd = "https://www.wikidata.org/w/api.php?format=json&origin=*&";
const summary = async (lang, title) =>
  j(
    `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
      title.replace(/ /g, "_"),
    )}`,
  );

console.log("== TR wikipedia doğrudan başlık denemeleri (Hip-hop) ==");
for (const t of [
  "Hip hop",
  "Hip hop müzik",
  "Hip-hop",
  "Hiphop",
  "Hip hop (müzik)",
]) {
  const r = await summary("tr", t);
  const b = r.body ?? {};
  console.log(
    `${t}: status=${r.status} type=${b.type} title=${b.title ?? "—"} desc=${
      b.description ?? "—"
    } extract=${(b.extract ?? "").slice(0, 90)}`,
  );
}

console.log("\n== Wikidata arama (en, Hip-Hop/Rap) ==");
const search = await j(
  `${wd}action=wbsearchentities&search=${encodeURIComponent(
    "Hip-Hop/Rap",
  )}&language=en&type=item&limit=6`,
);
const ids = (search.body?.search ?? []).map((c) => c.id);
console.log(ids.join(",") || "(yok)");
const ent = await j(
  `${wd}action=wbgetentities&ids=${ids.join(
    "|",
  )}&props=labels|descriptions|claims|sitelinks&languages=en|tr&sitefilter=enwiki|trwiki`,
);
for (const id of ids) {
  const e = ent.body?.entities?.[id];
  if (!e) continue;
  console.log(
    `${id} label.en=${e.labels?.en?.value ?? "—"} label.tr=${
      e.labels?.tr?.value ?? "—"
    } desc.tr=${e.descriptions?.tr?.value ?? "—"} P31=${JSON.stringify(
      (e.claims?.P31 ?? []).map((c) => c?.mainsnak?.datavalue?.value?.id),
    )} enwiki=${e.sitelinks?.enwiki?.title ?? "—"} trwiki=${
      e.sitelinks?.trwiki?.title ?? "—"
    }`,
  );
}

console.log("\n== Ürün modülü: Hip-Hop/Rap lang=tr (gerçek ağ) ==");
const api = await load();
memory.clear();
api.resetGenreInfoStateForTests();
const info = await api.fetchGenreInfo("Hip-Hop/Rap", "tr", {
  fetcher: (url, init) => fetch(url, init),
});
writeFileSync(
  resolve(out, "hip-hop-tr.json"),
  `${JSON.stringify(info, null, 2)}\n`,
);
console.log(
  `title=${info.title} descLang=${info.descLang} fallback=${info.fallbackNote} source=${info.descSource} url=${info.descUrl}`,
);
console.log(`desc=${(info.description ?? "null").slice(0, 200)}`);
console.log(
  `tried=${info.tried.map((t) => `${t.source}:${t.outcome} ${t.ms}ms`).join(" | ")}`,
);
