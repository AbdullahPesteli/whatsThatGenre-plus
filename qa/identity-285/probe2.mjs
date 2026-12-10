// 2.85.0 identity probe, round 2: artist detail (genres/tags/url-rels), ISRC shape,
// Deezer artist search shape. 1.1 s spacing, UA required, 503 backoff.
import { writeFile } from "node:fs/promises";

const UA =
  "WhatsThatGenre/2.85.0 ( https://github.com/AbdullahPesteli/whatsThatGenre-plus )";
const log = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const started = Date.now();
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    const body = await res.text();
    log.push({ url, status: res.status, ms: Date.now() - started });
    if (res.status === 503 || res.status === 429) {
      await sleep(1500 * attempt);
      continue;
    }
    return res.status === 200 ? JSON.parse(body) : { error: body.slice(0, 200) };
  }
  return { error: "retries exhausted" };
}
const mb = "https://musicbrainz.org/ws/2";
const mbJson = async (u) => {
  const v = await get(u);
  await sleep(1100);
  return v;
};

const results = {};
const ROOSEVELT = "84825fb6-c98c-4b43-a184-c7f70619f355";
const UYAMA = "ff139930-ec21-4c01-8737-4e4c05bdd472";
const SYKES = "99ab25d6-7c8e-4f0a-b168-44e0db6860c1";

for (const [key, id] of [
  ["artist-detail:roosevelt", ROOSEVELT],
  ["artist-detail:uyama", UYAMA],
  ["artist-detail:sykes", SYKES],
]) {
  results[key] = await mbJson(`${mb}/artist/${id}?inc=genres+tags+url-rels&fmt=json`);
}

// ISRC: no inc parameter is valid; the default payload already carries artist-credit.
results["isrc:QZK6P2119491"] = await mbJson(`${mb}/isrc/QZK6P2119491?fmt=json`);
// A well-known ISRC belonging to the German Roosevelt, discovered from the Deezer
// artist's top tracks below, so this one is repeatable.
const dzArtist = await fetch(
  "https://api.deezer.com/search/artist?q=" + encodeURIComponent("Roosevelt"),
).then((r) => r.json());
results["deezer-artist-search:Roosevelt"] = dzArtist;
const dzTracks = await fetch(
  `https://api.deezer.com/artist/${ROOSEVELT === "" ? 0 : 85901}/top?limit=5`,
).then((r) => r.json());
results["deezer-top:roosevelt"] = {
  data: (dzTracks?.data ?? []).map((t) => ({
    id: t.id,
    title: t.title,
    isrc: t.isrc,
    artist: t.artist?.name,
    artistId: t.artist?.id,
  })),
};
for (const row of results["deezer-top:roosevelt"].data.slice(0, 2)) {
  const track = await fetch(`https://api.deezer.com/track/${row.id}`).then((r) =>
    r.json(),
  );
  results[`deezer-track:${row.id}`] = {
    id: track.id,
    title: track.title,
    isrc: track.isrc,
    artist: track.artist?.name,
    artistId: track.artist?.id,
  };
}

await writeFile(
  new URL("./probe2-sonuc.json", import.meta.url),
  JSON.stringify({ log, results }, null, 2),
);
console.log(JSON.stringify({ requests: log.length, keys: Object.keys(results) }));
