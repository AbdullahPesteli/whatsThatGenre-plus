// 2.85.0 identity probe, round 5: the exact search payloads the born-red
// fixtures need (limit=5: the collision has to be visible in one page).
import { writeFile } from "node:fs/promises";
const UA =
  "WhatsThatGenre/2.85.0 ( https://github.com/AbdullahPesteli/whatsThatGenre-plus )";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = [];
async function get(url) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    const body = await res.text();
    log.push({ url, status: res.status });
    if (res.status === 503 || res.status === 429) {
      await sleep(1500 * attempt);
      continue;
    }
    return res.status === 200 ? JSON.parse(body) : { error: body.slice(0, 200) };
  }
  return { error: "retries exhausted" };
}
const mb = "https://musicbrainz.org/ws/2";
const j = async (u) => {
  const v = await get(u);
  await sleep(1100);
  return v;
};
const results = {};
for (const [key, query] of [
  ["artist:roosevelt", 'artist:"Roosevelt"'],
  ["alias:roosevelt", 'alias:"Roosevelt"'],
  ["artist:uyama", 'artist:"Uyama Hiroto"'],
  ["alias:uyama", 'alias:"Uyama Hiroto"'],
]) {
  results[key] = await j(`${mb}/artist?query=${encodeURIComponent(query)}&fmt=json&limit=5`);
}
// Detail rows for every candidate the pages above returned, so a test can replay
// verification without network.
const ids = new Set();
for (const v of Object.values(results))
  for (const a of v.artists ?? []) ids.add(a.id);
for (const id of ids) results[`detail:${id}`] = await j(`${mb}/artist/${id}?inc=genres+tags+url-rels&fmt=json`);
await writeFile(
  new URL("./probe5-sonuc.json", import.meta.url),
  JSON.stringify({ log, results }, null, 2),
);
console.log(
  JSON.stringify({
    requests: log.length,
    candidates: Object.entries(results)
      .filter(([k]) => !k.startsWith("detail:"))
      .map(([k, v]) => [k, (v.artists ?? []).map((a) => `${a.name} | ${a.id} | ${a.type} | ${a.country} | score ${a.score}`)]),
  }),
);
