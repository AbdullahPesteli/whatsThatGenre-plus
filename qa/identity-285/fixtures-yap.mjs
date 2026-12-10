// 2.85.0: finish the fixture set. Fetches the last three real payloads and then
// assembles qa/identity-285/fixtures/*.json from the recorded probe outputs, so
// the born-red tests replay real MusicBrainz answers (not hand-written ones).
import { mkdir, readFile, writeFile } from "node:fs/promises";

const UA =
  "WhatsThatGenre/2.85.0 ( https://github.com/AbdullahPesteli/whatsThatGenre-plus )";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = new URL("./", import.meta.url);
const fixtures = new URL("./fixtures/", import.meta.url);
await mkdir(fixtures, { recursive: true });

async function get(url) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    const body = await res.text();
    console.log(res.status, url);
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
const extra = {
  "sykes-url-deezer.json": await j(
    `${mb}/url?resource=${encodeURIComponent("https://www.deezer.com/artist/54728")}&inc=artist-rels&fmt=json`,
  ),
  "roosevelt-recording-search.json": await j(
    `${mb}/recording?query=${encodeURIComponent('recording:"Wait Up" AND arid:84825fb6-c98c-4b43-a184-c7f70619f355')}&fmt=json&limit=25`,
  ),
  "roosevelt-name-recording-search.json": await j(
    `${mb}/recording?query=${encodeURIComponent('recording:"Wait Up" AND artist:"Roosevelt"')}&fmt=json&limit=25`,
  ),
};
await writeFile(new URL("./probe6-sonuc.json", import.meta.url), JSON.stringify(extra, null, 2));

const load = async (name) => JSON.parse(await readFile(new URL(name, dir), "utf8"));
const p1 = (await load("./probe-sonuc.json")).results;
const p2 = (await load("./probe2-sonuc.json")).results;
const p3 = (await load("./probe3-sonuc.json")).results;
const p4 = (await load("./probe4-sonuc.json")).results;
const p5 = (await load("./probe5-sonuc.json")).results;

const map = {
  "roosevelt-name-search.json": p5["artist:roosevelt"],
  "roosevelt-alias-search.json": p5["alias:roosevelt"],
  "uyama-name-search.json": p5["artist:uyama"],
  "uyama-alias-search.json": p5["alias:uyama"],
  "roosevelt-url-spotify.json": p3["spotify-url:roosevelt"],
  "uyama-url-spotify.json": p3["spotify-url:uyama"],
  "roosevelt-url-deezer.json": p1["deezer-url:Roosevelt"],
  "uyama-url-deezer-404.json": p1["deezer-url:Uyama Hiroto"],
  "roosevelt-isrc.json": p4["isrc-query:GBRTB1600006"],
  "uyama-arid-recording-search.json": p4["artist-recording-search:uyama"],
  ...extra,
};
for (const [name, payload] of Object.entries(map)) {
  await writeFile(new URL(name, fixtures), JSON.stringify(payload, null, 2));
}
const details = {};
for (const [key, value] of Object.entries(p5))
  if (key.startsWith("detail:")) details[key.slice(7)] = value;
for (const [id, payload] of Object.entries(details))
  await writeFile(new URL(`artist-${id}.json`, fixtures), JSON.stringify(payload, null, 2));
await writeFile(new URL("index.json", fixtures), JSON.stringify({ details: Object.keys(details) }, null, 2));
console.log("fixtures:", [...Object.keys(map), ...Object.keys(details).map((id) => `artist-${id}.json`)].length);
