import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const { outputFiles } = await build({
  entryPoints: [
    fileURLToPath(new URL("../sources/shelf-signals.ts", import.meta.url)),
  ],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const {
  PLAY_WINDOW_MS,
  beginPlay,
  resolvePlay,
  nextSeed,
  isLiveSeed,
  shelfStatus,
  resetShelfSignalsForTests,
} = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);

const A = "spotify:track:AAAAAAAAAAAAAAAAAAAAAA";
const B = "spotify:track:BBBBBBBBBBBBBBBBBBBBBB";

test("shelf play intent: a change to the requested URI is the shelf's own", () => {
  resetShelfSignalsForTests();
  const intent = beginPlay(A, 1000);
  assert.deepEqual(resolvePlay(intent, A, 1001).verdict, "own");
  assert.equal(resolvePlay(intent, A, 1000 + PLAY_WINDOW_MS).verdict, "own");
});

test("shelf play intent: a manual skip inside the window is not our play", () => {
  resetShelfSignalsForTests();
  // The shelf asks for A; the listener skips to B before A ever plays.
  const intent = beginPlay(A, 1000);
  const result = resolvePlay(intent, B, 1200);
  assert.equal(result.verdict, "manual");
  assert.equal(result.intent, undefined);
});

test("shelf play intent: an event past the window is not our play", () => {
  resetShelfSignalsForTests();
  const intent = beginPlay(A, 1000);
  assert.equal(
    resolvePlay(intent, A, 1000 + PLAY_WINDOW_MS + 1).verdict,
    "manual",
  );
  assert.equal(resolvePlay(undefined, A, 1000).verdict, "none");
  // A clock that moved backwards must not extend the window.
  assert.equal(resolvePlay(intent, A, 999).verdict, "manual");
});

test("shelf play intent: only the newest operation owns the arriving track", () => {
  resetShelfSignalsForTests();
  beginPlay(A, 1000);
  const second = beginPlay(B, 1100);
  assert.equal(second.id, 2);
  assert.equal(resolvePlay(second, A, 1200).verdict, "manual");
  assert.equal(resolvePlay(second, B, 1200).verdict, "own");
});

test("seed generation: an answer for the previous seed is dropped", () => {
  resetShelfSignalsForTests();
  const first = nextSeed(A);
  assert.equal(isLiveSeed(first, A), true);
  // Re-asking for the same seed keeps its generation.
  assert.equal(nextSeed(A).id, first.id);
  const second = nextSeed(B);
  assert.equal(second.id, first.id + 1);
  assert.equal(isLiveSeed(first, A), false);
  assert.equal(isLiveSeed(second, B), true);
  // Still the newest generation but no longer the live track.
  assert.equal(isLiveSeed(second, A), false);
  assert.equal(isLiveSeed(undefined, B), false);
});

test("shelf status: in flight and a fallen source are separate facts", () => {
  assert.deepEqual(shelfStatus({}), { loading: false, partial: false });
  assert.deepEqual(shelfStatus({ inFlight: true }), {
    loading: true,
    partial: false,
  });
  assert.deepEqual(shelfStatus({ failedSources: ["Discogs"] }), {
    loading: false,
    partial: true,
  });
  assert.deepEqual(shelfStatus({ offline: true }), {
    loading: false,
    partial: true,
  });
  assert.deepEqual(shelfStatus({ stale: true }), {
    loading: false,
    partial: true,
  });
});
