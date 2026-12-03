import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { pathToFileURL } from "node:url";

export async function measureArtistChips(src = "src") {
  const { chips } = JSON.parse(
    await readFile("qa/fix/deezer-panel-responses.json"),
  );
  const { rows: refined } = JSON.parse(
    await readFile("qa/fix/chip-sources-after.json"),
  );
  const {
    outputFiles: [file],
  } = await build({
    entryPoints: [`${src}/sources/chip-union.ts`],
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
  });
  const { createChipUnion, artistChips } = await import(
    `data:text/javascript;base64,${Buffer.from(file.contents).toString("base64")}`
  );
  const ids = new Map();
  function proxyId(key) {
    if (!ids.has(key)) ids.set(key, String(ids.size + 1).padStart(22, "0"));
    return ids.get(key);
  }
  const groups = new Map();
  for (const [id, row] of Object.entries(chips)) {
    const group = groups.get(row.artist) ?? [];
    groups.set(row.artist, group);
    group.push({
      id,
      track: {
        ...row,
        artistId: row.seedId ? proxyId(`artist:${row.seedId}`) : undefined,
        albumUri:
          row.seedId && row.album
            ? `spotify:album:${proxyId(`album:${row.seedId}:${row.album}`)}`
            : undefined,
        uri: `spotify:track:${proxyId(`track:${id}`)}`,
      },
      result: refined.find((x) => x.id === id).result,
    });
  }
  const rows = [];
  const signature = (names) =>
    [...new Set(names.map(({ name }) => name.toLowerCase()))].sort().join("|");
  for (const [artist, all] of groups) {
    if (all.length < 2) continue;
    const group = all.slice(0, 3);
    const legacy = createChipUnion();
    const records = new Map();
    const storage = {
      getItem: (key) => records.get(key) ?? null,
      setItem: (key, value) => records.set(key, value),
    };
    const paint = (track, result) =>
      (artistChips
        ? artistChips(track, result, { storage, now: () => 1000 }, 1000)
        : legacy(track, result)
      ).map(({ name, result }) => ({
        name,
        source: result.source,
        corroboratedBy: result.corroboratedBy,
      }));
    const tracks = group.map(({ id, track, result }) => ({
      id,
      title: track.title,
      album: track.album,
      cold: paint(track, result),
      input: result,
      before: result.genres.map((name) => ({ name, source: result.source })),
    }));
    group.forEach(({ track, result }, i) => {
      tracks[i].warm = paint(track, result);
    });
    const pairs = [];
    for (let i = 0; i < tracks.length; i++)
      for (let j = i + 1; j < tracks.length; j++) {
        const a = group[i].track,
          b = group[j].track;
        const reason =
          !a.albumUri || !b.albumUri || a.artistId !== b.artistId
            ? "no-shared-identity"
            : a.albumUri !== b.albumUri
              ? "different-release"
              : null;
        pairs.push({
          reason,
          a: a.title,
          b: b.title,
          ...Object.fromEntries(
            ["before", "cold", "warm"].map((key) => [
              key,
              signature(tracks[i][key]) !== signature(tracks[j][key]),
            ]),
          ),
        });
      }
    rows.push({ artist, tracks, pairs });
  }
  assert.equal(rows.length, 27);
  const pairs = rows.flatMap((row) => row.pairs);
  const summarize = (list) => ({
    n: list.length,
    ...Object.fromEntries(
      ["before", "cold", "warm"].map((k) => [
        k,
        list.filter((x) => x[k]).length,
      ]),
    ),
  });
  const summary = {
    artists: summarize(
      rows.map((row) =>
        Object.fromEntries(
          ["before", "cold", "warm"].map((k) => [
            k,
            row.pairs.some((p) => p[k]),
          ]),
        ),
      ),
    ),
    pairs: summarize(pairs),
    shared: summarize(pairs.filter((p) => !p.reason)),
    tracks: rows.flatMap((r) => r.tracks).length,
  };
  return { summary, rows };
}

export function assertArtistConsistency({ artists, shared }) {
  assert.equal(shared.n, 7);
  assert.equal(shared.warm, 0);
  assert.ok(
    artists.warm / artists.n <= 0.1,
    `warm artist differences: ${artists.warm}/${artists.n} (${((100 * artists.warm) / artists.n).toFixed(1)}%); target <=10%`,
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const data = await measureArtistChips(process.argv[3]);
  await writeFile(process.argv[2], JSON.stringify(data, null, 2) + "\n");
  console.log(data.summary);
  assertArtistConsistency(data.summary);
}
