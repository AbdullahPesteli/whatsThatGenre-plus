// 2.85.0 identity probe: what MusicBrainz answers when asked by IDENTITY (url rel / isrc),
// not by name. 1.1 s between requests, User-Agent required, 503 backs off.
import { writeFile } from "node:fs/promises";

const UA =
  "WhatsThatGenre/2.85.0 ( https://github.com/AbdullahPesteli/whatsThatGenre-plus )";
const OUT = new URL("./probe-sonuc.json", import.meta.url);
const log = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const started = Date.now();
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    const body = await res.text();
    log.push({
      url,
      status: res.status,
      ms: Date.now() - started,
      bytes: body.length,
      attempt,
    });
    if (res.status === 503 || res.status === 429) {
      await sleep(1500 * attempt);
      continue;
    }
    return { status: res.status, body };
  }
  return { status: 0, body: "" };
}

const mb = "https://musicbrainz.org/ws/2";
const json = async (url) => {
  const r = await get(url);
  await sleep(1100);
  try {
    return { status: r.status, data: JSON.parse(r.body) };
  } catch {
    return { status: r.status, data: null, raw: r.body.slice(0, 300) };
  }
};

const results = {};

// 1. Deezer identity -> MusicBrainz artist MBID via url relationship.
for (const [artist, deezerId] of [
  ["Roosevelt", 85901],
  ["Uyama Hiroto", 6762547],
  ["Nujabes", 1434],
]) {
  const resource = `https://www.deezer.com/artist/${deezerId}`;
  const url = `${mb}/url?resource=${encodeURIComponent(resource)}&inc=artist-rels&fmt=json`;
  results[`deezer-url:${artist}`] = { resource, ...(await json(url)) };
}

// 2. Name search today (base behaviour): artist:"X" limit 1
for (const name of ["Roosevelt", "Uyama Hiroto"]) {
  const url = `${mb}/artist?query=${encodeURIComponent(`artist:"${name}"`)}&fmt=json&limit=1`;
  results[`name:${name}`] = await json(url);
}

// 3. Alias search for non-Latin names
{
  const name = "Uyama Hiroto";
  const url = `${mb}/artist?query=${encodeURIComponent(`alias:"${name}"`)}&fmt=json&limit=3`;
  results["alias:Uyama Hiroto"] = await json(url);
}

// 4. ISRC path: Deezer track search gives an ISRC; MusicBrainz resolves it to recordings/artists.
for (const artist of ["Roosevelt", "Uyama Hiroto"]) {
  const dz = await fetch(
    `https://api.deezer.com/search?q=${encodeURIComponent(`artist:"${artist}"`)}&limit=3`,
  );
  const dzJson = await dz.json().catch(() => null);
  const rows = (dzJson?.data ?? []).map((t) => ({
    id: t.id,
    title: t.title,
    artist: t.artist?.name,
    artistId: t.artist?.id,
    isrc: t.isrc,
  }));
  results[`deezer-search:${artist}`] = rows;
  const isrc = rows.find((r) => r.isrc)?.isrc;
  if (isrc) {
    const url = `${mb}/isrc/${isrc}?inc=artist-rels+recordings&fmt=json`;
    results[`isrc:${artist}:${isrc}`] = await json(url);
  }
}

await writeFile(OUT, JSON.stringify({ log, results }, null, 2));
console.log(JSON.stringify({ requests: log.length, keys: Object.keys(results) }, null, 0));
