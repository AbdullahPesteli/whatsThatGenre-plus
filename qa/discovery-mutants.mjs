import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
const cases = {
  "m1-genre-name": "fallback independently rejects",
  "m2-exact-name": "B: headings are immediate",
  "m3-listener-floor": "C: Deep House accepts",
  "m4-uri-kind": "D: an album URI",

  "official-match": "official exact match",
  "official-ttl": "official map expires",
  "curator-owner": "curator uses",
  "related-name": "related photo requires",
  "related-limit": "artist click",
  "related-empty-grid": "empty related panel",
  "related-no-navigation": "artist click",
  "radio-target": "radio uses",
  "radio-error-hidden": "radio rejection",
};
for (const [key, pattern] of Object.entries(cases)) {
  const r = spawnSync(
    process.execPath,
    [
      "--test",
      `--test-name-pattern=${pattern}`,
      "src/__tests__/genre-popup.test.mjs",
    ],
    {
      encoding: "utf8",
      timeout: 45000,
      env: { ...process.env, WTG_MUTANT: key },
    },
  );
  assert.equal(r.status, 1, r.stderr || r.stdout || String(r.error));
  assert.match(r.stdout, /ℹ tests 1\r?\nℹ suites 0\r?\nℹ pass 0\r?\nℹ fail 1/);
  assert.ok(
    r.stdout.includes("AssertionError [ERR_ASSERTION]") &&
      r.stdout.includes(pattern),
    r.stdout,
  );
  assert.doesNotMatch(r.stdout, /mutation anchor|Build failed/);
  console.log(`${key}: KIRMIZI`);
}
