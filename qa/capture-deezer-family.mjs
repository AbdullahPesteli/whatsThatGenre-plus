// Public Deezer only. Run from repo root: node qa/capture-deezer-family.mjs <A2-dir> <output>
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const [audit, output] = process.argv.slice(2);
const read = async (name) =>
  JSON.parse(await readFile(join(audit, name), "utf8"));
const { parcalar } = await read("orneklem-metadata.json");
const seedIds = new Set();
const queries = new Map();
const chips = {};
for (const track of parcalar) {
  const row = await read(`ham/${track.id}.json`);
  seedIds.add(row.komsular_vekil.seed_sanatci.deezerId);
  const { baslik, sanatci, album, durationMs } = row.meta;
  chips[track.id] = {
    title: baslik,
    artist: sanatci,
    album,
    durationMs,
    genres: row.kart.genres,
    source: row.kart.source,
    seedId: row.komsular_vekil.seed_sanatci.deezerId,
  };
  queries.set(
    `/search/artist?${new URLSearchParams({ q: sanatci })}`,
    "artists",
  );
  queries.set(
    `/search?${new URLSearchParams({ q: `${baslik} ${sanatci}` })}`,
    "tracks",
  );
}
const snapshot = { provider: "Deezer public API", chips, responses: {} };
const artist = ({ id, name }) => ({ id, name });
const track = ({ id, title, duration, artist: act, album }) => ({
  id,
  title,
  duration,
  artist: act && artist(act),
  album: album && { id: album.id, title: album.title },
});
async function batch(entries) {
  let nextStart = Date.now();
  const pending = [...entries];
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      while (pending.length) {
        const [path, kind] = pending.shift();
        const start = Math.max(Date.now(), nextStart);
        nextStart = start + 160;
        await sleep(start - Date.now());
        try {
          const response = await fetch(`https://api.deezer.com${path}`, {
            signal: AbortSignal.timeout(6500),
          });
          const body = await response.json();
          snapshot.responses[path] = {
            status: response.status,
            body: Array.isArray(body.data)
              ? {
                  data: body.data
                    .slice(0, kind === "top" ? 3 : 25)
                    .map(kind === "artists" ? artist : track),
                }
              : { error: body.error },
          };
        } catch (error) {
          snapshot.responses[path] = { status: 0, error: error.name };
        }
      }
    }),
  );
}
async function save() {
  snapshot.responses = Object.fromEntries(
    Object.entries(snapshot.responses).sort(([a], [b]) => a.localeCompare(b)),
  );
  await writeFile(output, JSON.stringify(snapshot) + "\n");
}
await batch(queries);
for (const [path, { body }] of Object.entries(snapshot.responses)) {
  if (!path.startsWith("/search?")) continue;
  const query = new URL(path, "https://api.deezer.com").searchParams.get("q");
  const seed = Object.values(chips).find(
    ({ title, artist }) => query === `${title} ${artist}`,
  );
  const norm = (value) =>
    value
      ?.normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  for (const row of body?.data ?? []) {
    if (
      norm(row.artist?.name) === norm(seed?.artist) &&
      Math.abs((row.duration ?? 0) * 1000 - seed.durationMs) <= 6000
    )
      seedIds.add(row.artist.id);
  }
}
await batch(
  [...seedIds].map((id) => [`/artist/${id}/related?limit=8`, "artists"]),
);
await save();
const topIds = new Set(seedIds);
for (const [path, { body }] of Object.entries(snapshot.responses)) {
  if (path.endsWith("/related?limit=8"))
    for (const { id } of body?.data ?? []) topIds.add(id);
}
await batch([...topIds].map((id) => [`/artist/${id}/top?limit=3`, "top"]));
await save();
console.log(
  `${parcalar.length} tracks; ${seedIds.size} seed IDs; ${topIds.size} top-track lookups`,
);
