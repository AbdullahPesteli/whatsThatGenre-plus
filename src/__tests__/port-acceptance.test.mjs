import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const app = readFileSync(`${root}/src/app.tsx`, "utf8");
const css = readFileSync(`${root}/src/styles.scss`, "utf8");
test("P1 green: popover contract is implemented", () => {
  assert.match(app, /chip\.className = "genre-more-chip"/);
  assert.match(app, /aria-label/);
  assert.match(app, /genre-more-popover/);
  assert.match(app, /event.key === "Escape"/);
  assert.match(css, /\.genre-more-popover/);
});
test("P2 green: seeded one-liner rendered literally", () => {
  assert.match(app, /wtg-info-oneliner/);
  assert.match(app, /line.textContent = oneLiner.trim\(\)/);
});
