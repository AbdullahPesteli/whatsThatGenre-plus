// 2.85.0 identity probe, round 3: Spotify URL relation + ISRC lookup.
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
results["spotify-url:roosevelt"] = await j(
  `${mb}/url?resource=${encodeURIComponent("https://open.spotify.com/artist/4AQrqVz6BYwy29iMxcGtx7")}&inc=artist-rels&fmt=json`,
);
results["spotify-url:uyama"] = await j(
  `${mb}/url?resource=${encodeURIComponent("https://open.spotify.com/artist/6AE5XsUcbWE2XrQccVVJyd")}&inc=artist-rels&fmt=json`,
);
for (const isrc of ["GBCFB2600664", "GBRTB1600006"]) {
  results[`isrc:${isrc}`] = await j(`${mb}/isrc/${isrc}?fmt=json`);
}
await writeFile(
  new URL("./probe3-sonuc.json", import.meta.url),
  JSON.stringify({ log, results }, null, 2),
);
console.log(JSON.stringify({ requests: log.length, log }));
