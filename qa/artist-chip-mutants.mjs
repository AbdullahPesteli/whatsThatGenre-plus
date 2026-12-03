// Run in an idle checkout: swaps one source file briefly and restores its exact bytes.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const source = "src/sources/chip-union.ts";
const original = readFileSync(source, "utf8");
const cases = [
  [
    "no-memory",
    "!key || !deps.storage",
    "!key || !deps.storage || Boolean(deps.storage)",
    "fixed 2.27 corpus",
  ],
  [
    "never-expire",
    "const artistTtl = 7 * 86400000;",
    "const artistTtl = Number.POSITIVE_INFINITY;",
    "expires after seven days",
  ],
  [
    "swallowed-rendition",
    "!track.title.trim() ||\n    isChipRendition(track)",
    "!track.title.trim()",
    "real rendition evidence",
  ],
];
const run = (pattern) => {
  const result = spawnSync(
    process.execPath,
    [
      "--test",
      "--test-name-pattern",
      pattern,
      "src/__tests__/228-artist-chips.test.mjs",
    ],
    {
      encoding: "utf8",
      timeout: 15000,
      env: { ...process.env, NO_COLOR: "1" },
    },
  );
  if (result.error) throw result.error;
  return result;
};
for (const [label, anchor, next, pattern] of cases) {
  assert.equal(original.split(anchor).length, 2, label);
  const control = run(pattern);
  assert.equal(control.status, 0, control.stdout + control.stderr);
  assert.match(control.stdout, /tests 1/);
  try {
    writeFileSync(source, original.replace(anchor, next));
    const mutant = run(pattern);
    assert.equal(mutant.status, 1, mutant.stdout + mutant.stderr);
    assert.match(mutant.stdout, /AssertionError/);
    assert.match(mutant.stdout, /fail 1/);
    console.log(`${label}: kontrol ${control.status}, mutant ${mutant.status}`);
    console.log(mutant.stdout);
  } finally {
    writeFileSync(source, original);
  }
}
