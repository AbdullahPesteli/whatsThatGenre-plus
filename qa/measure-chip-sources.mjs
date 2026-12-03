// Collect or replay the public MusicBrainz refinement of frozen A2 chips.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { build } from "esbuild";

const [chipsFile, output, src = "src", replayFile, gate] =
  process.argv.slice(2);
const { chips } = JSON.parse(await readFile(chipsFile, "utf8"));
assert.equal(Object.keys(chips).length, 120);
const saved = replayFile && JSON.parse(await readFile(replayFile, "utf8"));
const {
  outputFiles: [bundle],
} = await build({
  entryPoints: [resolve(src, "utils.ts")],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
});
const { refineTrackGenre, resetLookupState, sourceBadge } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.contents).toString("base64")}`
);
const rows = [];
let nextStart = 0;
for (const [
  id,
  { title, artist, album, durationMs, genres, source },
] of Object.entries(chips)) {
  resetLookupState();
  const responses = [];
  const replay = [
    ...(saved?.rows.find((row) => row.id === id)?.responses ?? []),
  ];
  let clock = Date.now();
  const current = { genres, source, confidence: 0.95 };
  const result =
    (await (refineTrackGenre?.({ title, artist, album, durationMs }, current, {
      now: saved ? () => (clock += 2500) : undefined,
      fetch: async (url, init) => {
        assert.equal(new URL(url).hostname, "musicbrainz.org");
        try {
          let record;
          if (saved) {
            record = replay.shift();
            if (record?.url !== url || !record.status)
              throw new Error(
                "No recorded response for this MusicBrainz request",
              );
          } else {
            await sleep(Math.max(0, nextStart - Date.now()), undefined, {
              signal: init.signal,
            });
            nextStart = Date.now() + 1050;
            const response = await fetch(url, init);
            record = {
              url,
              status: response.status,
              retryAfter: response.headers.get("Retry-After"),
              body: await response.json().catch(() => null),
            };
          }
          responses.push(record);
          return Response.json(record.body, {
            status: record.status,
            headers: record.retryAfter
              ? { "Retry-After": record.retryAfter }
              : {},
          });
        } catch (error) {
          responses.push({ url, error: error.name });
          throw error;
        }
      },
    }) ?? current)) ?? current;
  rows.push({ id, current, result, badge: sourceBadge(result), responses });
}
const counts = (field) =>
  Object.fromEntries(
    [...new Set(rows.map((row) => row[field].source))].map((source) => [
      source,
      rows.filter((row) => row[field].source === source).length,
    ]),
  );
const summary = {
  tracks: rows.length,
  initialPrimary: counts("current"),
  finalPrimary: counts("result"),
  corroborated: rows.filter((row) => row.result.corroboratedBy?.length).length,
  unmeasured: rows.filter((row) =>
    row.responses.some((r) => r.error || r.status !== 200),
  ).length,
};
await writeFile(output, JSON.stringify({ summary, rows }) + "\n");
console.log(summary);
if (gate === "gate")
  assert.ok(
    summary.finalPrimary["deezer-album"] <
      summary.initialPrimary["deezer-album"] || summary.corroborated > 0,
    "real A2 replay reduces Deezer-only chips",
  );
