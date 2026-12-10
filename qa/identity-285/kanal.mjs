/**
 * 2.85.0 — album channel coverage: does the identity-scoped recording search
 * find the seed track, where the name-scoped one (today) misses it?
 *
 * Runs the same filters the product applies, once over
 * `recording:"<title>" AND artist:"<name>"` (todays query) and once over
 * `recording:"<title>" AND arid:<mbid>` (identity query, resolved in tablo.json).
 * 30 seeds × 2 requests at 1 req/s, cached and logged like the rest.
 */
import { readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const here = (p) => new URL(p, import.meta.url).pathname;
const UA =
  "WhatsThatGenre/2.85.0 ( https://github.com/AbdullahPesteli/whatsThatGenre-plus )";
const MB = "https://musicbrainz.org/ws/2";
const CACHE = here("./mb-onbellek.json");
const LOG = here("./istekler.jsonl");
let cache = JSON.parse(await readFile(CACHE, "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function mbJson(url) {
  if (cache[url] !== undefined) return cache[url];
  for (let attempt = 1; attempt <= 4; attempt++) {
    const started = Date.now();
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    const body = await res.text();
    await writeFile(
      LOG,
      `${JSON.stringify({ url, durum: res.status, ms: Date.now() - started, boyut: body.length, deneme: attempt })}\n`,
      { flag: "a" },
    );
    if (res.status === 503 || res.status === 429) {
      await sleep(1500 * attempt);
      continue;
    }
    await sleep(1100);
    if (res.status !== 200) return undefined;
    const parsed = JSON.parse(body);
    cache[url] = parsed;
    return parsed;
  }
  return undefined;
}

const { outputFiles } = await build({
  entryPoints: [here("../../src/utils.ts")],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const utils = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);
const fold = utils.normalizeText;

const seeds = JSON.parse(await readFile(here("../dna-282/secim.json"), "utf8")).seeds;
const tablo = JSON.parse(await readFile(here("./tablo.json"), "utf8"));
const byNo = new Map(tablo.map((row) => [row.no, row]));

const rows = [];
for (const seed of seeds) {
  const identity = byNo.get(seed.no);
  const title = seed.parca;
  const base = await mbJson(
    `${MB}/recording?query=${encodeURIComponent(`recording:"${title}" AND artist:"${seed.sanatci}"`)}&fmt=json&limit=25`,
  );
  const baseHit = (base?.recordings ?? []).some(
    (r) =>
      Number(r?.score) >= 90 &&
      fold(r?.title ?? "") === fold(title) &&
      (r?.["artist-credit"] ?? []).some(
        (c) => fold(c?.name ?? c?.artist?.name ?? "") === fold(seed.sanatci),
      ),
  );
  let identityHit = false;
  let creditName = "";
  if (identity?.yeniMbid) {
    const scoped = await mbJson(
      `${MB}/recording?query=${encodeURIComponent(`recording:"${title}" AND arid:${identity.yeniMbid}`)}&fmt=json&limit=25`,
    );
    const hit = (scoped?.recordings ?? []).find(
      (r) => Number(r?.score) >= 90 && fold(r?.title ?? "") === fold(title),
    );
    identityHit = Boolean(hit);
    creditName = hit?.["artist-credit"]?.[0]?.name ?? "";
  }
  rows.push({
    no: seed.no,
    sanatci: seed.sanatci,
    parca: title,
    yeniMbid: identity?.yeniMbid ?? null,
    baseHit,
    identityHit,
    creditName,
  });
  console.log(
    `${String(seed.no).padStart(2)} ${seed.sanatci} — taban:${baseHit ? "✓" : "✗"} kimlik:${identityHit ? "✓" : "✗"}${creditName ? ` (${creditName})` : ""}`,
  );
}

await writeFile(CACHE, JSON.stringify(cache, null, 2));
await writeFile(here("./kanal.json"), JSON.stringify(rows, null, 2));

const resolved = rows.filter((r) => r.yeniMbid);
const baseHits = rows.filter((r) => r.baseHit).length;
const identityHits = rows.filter((r) => r.identityHit).length;
const gained = rows.filter((r) => r.identityHit && !r.baseHit);
const lost = rows.filter((r) => !r.identityHit && r.baseHit);

const md = [
  "# 2.85.0 — albüm kanalı kapsaması: isim sorgusu vs kimlik sorgusu",
  "",
  `Ölçüm: ${new Date().toISOString()} · 30 seed (qa/dna-282/secim.json) · ürünün kendi filtresi (score ≥ 90 + normalize başlık eşitliği)`,
  "",
  "| sorgu | parçayı bulan seed |",
  "|---|---|",
  `| taban — \`recording:\"<parça>\" AND artist:\"<ad>\"\` | **${baseHits}/30** |`,
  `| kimlik — \`recording:\"<parça>\" AND arid:<MBID>\` | **${identityHits}/${resolved.length}** çözülen seed'de |`,
  "",
  `Kimlik sorgusunun kazandırdığı: **${gained.length}** · kaybettiği: **${lost.length}**`,
  "",
  ...(gained.length
    ? ["## Kimlik sorgusunun bulduğu, isim sorgusunun kaçırdığı", "", ...gained.map((r) => `- ${r.sanatci} — ${r.parca} (MB kredisi: ${r.creditName || "?"})`), ""]
    : []),
  ...(lost.length
    ? ["## Kaybedilen", "", ...lost.map((r) => `- ${r.sanatci} — ${r.parca}`), ""]
    : []),
  "## Notlar",
  "",
  "- Kimlik sorgusu, çözülemeyen sanatçıda hiç sorulmaz (satır gizlenir — kural 1c); bu yüzden payda çözülen seed sayısı.",
  "- `score ≥ 90` + normalize başlık eşitliği ürünün kendi filtresidir; iki sorgu da aynı filtreden geçti.",
];
await writeFile(here("./kanal.md"), md.join("\n") + "\n");
console.log(
  JSON.stringify({ baseHits, identityHits, resolved: resolved.length, gained: gained.length, lost: lost.length }),
);
