// 2.85.0 identity probe, round 4: ISRC as a recording query (artist-credit present).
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
for (const isrc of ["GBCFB2600664", "GBRTB1600006"]) {
  results[`isrc-query:${isrc}`] = await j(
    `${mb}/recording?query=${encodeURIComponent(`isrc:${isrc}`)}&fmt=json&limit=5`,
  );
}
results["artist-recording-search:uyama"] = await j(
  `${mb}/recording?query=${encodeURIComponent('recording:"Waltz for Life" AND arid:ff139930-ec21-4c01-8737-4e4c05bdd472')}&fmt=json&limit=5`,
);
await writeFile(
  new URL("./probe4-sonuc.json", import.meta.url),
  JSON.stringify({ log, results }, null, 2),
);
console.log(JSON.stringify({ requests: log.length, log }));
