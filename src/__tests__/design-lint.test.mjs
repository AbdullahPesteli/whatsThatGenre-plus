import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../../qa/design-lint.mjs", import.meta.url));
function run(t, files) {
  const root = mkdtempSync(join(process.cwd(), ".design-lint-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "src"));
  for (const [file, text] of Object.entries(files))
    writeFileSync(join(root, "src", file), text);
  return spawnSync(process.execPath, [cli, "--root", root], {
    encoding: "utf8",
  });
}

test("design gate accepts the 4px half-grid and neutral or allowed accent colors", (t) => {
  const result = run(t, {
    "theme.scss": `$neutral: #222; .genre-source-badge { color: #1ED760; }
      main { margin: auto; padding: 4px 12px; gap: 8px; font-size: 10px;
      box-shadow: none; color: var(--spice-text, #fff); border: 1px solid #E5484D; }`,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /PASS/);
});

test("design gate rejects each prohibited CSS feature in nested rules", (t) => {
  const result = run(t, {
    "theme.scss": `main { @media (width < 600px) {
      padding-inline: 7px; margin: 4px 4.5px; gap: calc(8px + 1px);
      font-size: 9px; box-shadow: 0 1px #000; --accent: #57a2de;
      color: hsl(240 100% 50%); border-color: rebeccapurple;
      background: repeating-linear-gradient(#222, #fff 20px);
      mask-image: radial-gradient(black, transparent); } }`,
  });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  for (const rule of ["spacing", "font-size", "shadow", "accent", "gradient"])
    assert.match(result.stderr, new RegExp(`\\[${rule}\\]`));
  assert.match(result.stderr, /theme\.scss:2.*7px/);
});

test("design gate rejects a border on the chip-row source label, not its decorative dot", (t) => {
  const result = run(t, {
    "theme.scss": `.genre-source-badge { border: 1px solid #fff;
      &::before { border-radius: 50%; } }
      .main-trackInfo-genres > .genre-source-badge:hover { border-inline-start: 1px solid #fff; }`,
  });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.equal((result.stderr.match(/\[source-label-box\]/g) ?? []).length, 2);
  const clean = run(t, {
    "theme.scss": `.genre-source-badge { border: 0; background: transparent;
      &::before { background: #e5484d; border-radius: 50%; } }`,
  });
  assert.equal(clean.status, 0, clean.stderr);
});

test("design gate sees React and direct DOM inline styles, not unrelated fields", (t) => {
  const result = run(t, {
    "inline.ts": `const layout = { gap: 7 }; h('div', { style: { gap: 8, fontSize: 9 } });
      el.style.paddingInlineEnd = '7px';`,
    "theme.scss": `.outside { color: rgb(30 215 96); }`,
  });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /inline\.ts:1.*\[font-size\]/);
  assert.match(result.stderr, /inline\.ts:2.*\[spacing\]/);
  assert.match(result.stderr, /theme\.scss:1.*\[accent\]/);
  assert.equal((result.stderr.match(/\[spacing\]/g) ?? []).length, 1);
});
