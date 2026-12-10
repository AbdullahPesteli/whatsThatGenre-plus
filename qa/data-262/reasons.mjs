// Fixture probe: what "why this track" label each family row earns.
// Writes qa/data-262/reasons.json. The fixture covers every reason/source
// combination `src/sources/track-family.ts` and `family-catalog.ts` can emit,
// plus one combination they cannot (fine genre from a non-MB source), so the
// unknown count is a real measurement of the mapping, not a tautology.
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const out = resolve(root, "qa/data-262");
mkdirSync(out, { recursive: true });

const { outputFiles } = await build({
  entryPoints: [resolve(root, "src/sources/family-evidence.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const { familyReasonLabel } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);

const uri = (n) => `spotify:track:${String(n).padStart(22, "0")}`;
const fixture = [
  { n: 1, reason: "seed", source: "Spotify", note: "seed artist's own track" },
  { n: 2, reason: "related", source: "Spotify" },
  { n: 3, reason: "related", source: "Spotify" },
  { n: 4, reason: "related", source: "Spotify" },
  { n: 5, reason: "related", source: "Spotify" },
  { n: 6, reason: "related", source: "Spotify" },
  { n: 7, reason: "related", source: "Spotify" },
  { n: 8, reason: "related", source: "Deezer" },
  { n: 9, reason: "related", source: "Deezer" },
  { n: 10, reason: "related", source: "Deezer" },
  { n: 11, reason: "fine", source: "MusicBrainz" },
  { n: 12, reason: "fine", source: "MusicBrainz" },
  { n: 13, reason: "fine", source: "MusicBrainz" },
  { n: 14, reason: "broad", source: "MusicBrainz" },
  { n: 15, reason: "broad", source: "MusicBrainz" },
  { n: 16, reason: "album", source: "MusicBrainz" },
  { n: 17, reason: "album", source: "MusicBrainz" },
  { n: 18, reason: "label", source: "MusicBrainz" },
  { n: 19, reason: "label", source: "MusicBrainz" },
  { n: 20, reason: "fine", source: "Last.fm", note: "not emitted: fine is MB-only" },
];

const counts = {};
const rows = fixture.map((row) => {
  const label = familyReasonLabel({ reason: row.reason, source: row.source }, "tr") ?? null;
  const key = label ?? "unknown";
  counts[key] = (counts[key] ?? 0) + 1;
  return {
    uri: uri(row.n),
    reason: row.reason,
    source: row.source,
    label,
    ...(row.note ? { note: row.note } : {}),
  };
});

const report = {
  version: "2.62.0",
  generatedAt: new Date().toISOString(),
  fixtureSize: fixture.length,
  mapping:
    "src/sources/family-evidence.ts :: familyReasonLabel (tr) — a row gets the label its own reason+source supports, otherwise null",
  unknown: counts.unknown ?? 0,
  distribution: counts,
  rows,
};
writeFileSync(resolve(out, "reasons.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ unknown: report.unknown, distribution: counts }, null, 2));
