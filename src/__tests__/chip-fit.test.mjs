import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const temp = await mkdtemp(path.join(os.tmpdir(), "wtg-chip-"));
const out = path.join(temp, "layout.mjs");
await build({
  entryPoints: [path.join(root, "src/layout.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: out,
});
const { fitTags, fitCapsuleTags, CHIP_WIDTH, rowCeiling } = await import(
  pathToFileURL(out)
);

const widths = (n, w) => Array.from({ length: n }, () => w);

test("hidden count is the number of tags that did NOT fit", () => {
  const fit = fitTags(120, 23, widths(6, 40));
  assert.ok(
    fit.show.length >= 1 && fit.show.length < 6,
    `show=${fit.show.length}`,
  );
  assert.equal(fit.hidden, 6 - fit.show.length);
  assert.equal(fit.show.length + fit.hidden, 6);
});

test("six 60px tags in a 120px row leave most of them hidden", () => {
  const fit = fitTags(120, 23, widths(6, 60));
  assert.equal(fit.show.length, 1);
  assert.equal(fit.hidden, 5);
});

test("nothing is hidden when every tag fits", () => {
  const fit = fitTags(600, 23, widths(3, 40));
  assert.equal(fit.hidden, 0);
  assert.deepEqual(fit.show, [0, 1, 2]);
});

test("room for the chip is reserved even when one tag would fit alone", () => {
  const fit = fitTags(CHIP_WIDTH + 20, 0, widths(2, 20));
  assert.equal(fit.show.length + fit.hidden, 2);
  assert.ok(fit.hidden >= 1);
});

test("a tag that fits with the chip keeps hidden at zero", () => {
  const fit = fitTags(CHIP_WIDTH + 60, 0, widths(1, 40));
  assert.equal(fit.hidden, 0);
});

test("capsule keeps at most two whole labels with the rest counted", () => {
  assert.deepEqual(fitCapsuleTags(320, [40, 40, 40, 40, 40, 40], 4), {
    show: [0, 1],
    hidden: 4,
  });
  assert.deepEqual(fitCapsuleTags(69, [67, 36, 90], 4), {
    show: [1],
    hidden: 2,
  });
  assert.deepEqual(fitCapsuleTags(69, [90], 4), { show: [], hidden: 1 });
  assert.deepEqual(fitCapsuleTags(69, [65], 4), { show: [0], hidden: 0 });
});

await rm(temp, { recursive: true, force: true });

const box = (left, right) => ({ left, right, top: 0, bottom: 10 });

test("row stops before the elapsed-time label when it is outside the bar", () => {
  const host = box(100, 400);
  const position = { ...box(300, 330), width: 30 };
  const bar = box(355, 900);
  // 300 - BAR_GAP(8?) - host.left(100); must be strictly less than the bar ceiling
  const ceiling = rowCeiling(host, position, bar);
  assert.ok(ceiling !== null);
  assert.ok(
    ceiling < 355 - 100,
    `ceiling ${ceiling} should stop before the bar`,
  );
});

test("falls back to the progress bar when the time label is absent", () => {
  const host = box(100, 400);
  const bar = box(355, 900);
  const withBar = rowCeiling(host, null, bar);
  const withZero = rowCeiling(host, { ...box(300, 330), width: 0 }, bar);
  assert.equal(withBar, withZero);
  assert.ok(withBar !== null && withBar > 0);
});
