import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// 2.83 (qa/tasarim-282/SPEC.md §3–§6): the flyout's own measurements, held as
// source contracts. The measured proof is the real Chromium QA
// (qa/design-283.mjs) — the same numbers on the built dist.
const css = readFileSync("src/shelf.scss", "utf8");
const cols = readFileSync("src/flyout-columns.scss", "utf8");

/** The declaration block that follows `selector {`, braces balanced. */
function block(text, selector) {
  const at = text.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, `${selector} is missing`);
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return text.slice(at, i);
  }
  throw new Error(`${selector} is unterminated`);
}

test("2.83 row: 52 px high, 40 px cover, name 14/20, sub 12/16, no duration", () => {
  const row = block(css, ".wtg-shelf-row");
  assert.match(row, /height:\s*52px/, "52 px row (SPEC §4)");
  assert.match(
    row,
    /grid-template-columns:\s*40px minmax\(0, 1fr\)/,
    "cover + text, two columns",
  );
  assert.match(block(css, ".wtg-shelf-cov"), /width:\s*40px/, "40 px cover");
  const tx = block(css, ".wtg-shelf-tx");
  assert.match(tx, /font-size:\s*14px/, "name 14 px");
  assert.match(tx, /line-height:\s*20px/);
  assert.match(tx, /font-size:\s*12px/, "sub 12 px");
  // No duration column anywhere: the 7-zigzag eye path is gone.
  assert.doesNotMatch(css, /wtg-shelf-du/, "the duration slot is not styled");
});

test("2.83 selected row: .10 wash and the 2 px accent rail", () => {
  const row = block(css, ".wtg-shelf-row");
  assert.match(row, /rgba\(255, 255, 255, 0\.1\)/, "selected wash .10");
  const sel = css.slice(css.indexOf('&[aria-selected="true"]::before'));
  assert.match(sel, /width:\s*2px/, "the rail is 2 px");
  assert.match(sel, /background:\s*#e5484d/, "the rail is the accent");
  assert.match(sel, /top:\s*16px/);
});

test("2.83 typography: 20/24 title, 12/16 why, 11/16 label, no caps", () => {
  const title = block(css, ".wtg-shelf-title");
  assert.match(title, /font-size:\s*20px/);
  assert.match(title, /line-height:\s*24px/);
  assert.match(title, /font-weight:\s*600/);
  const why = block(css, ".wtg-shelf-why");
  assert.match(why, /font-size:\s*12px/);
  assert.match(why, /line-height:\s*16px/);
  const label = block(css, ".wtg-shelf-lbl");
  assert.match(label, /font-size:\s*11px/);
  assert.match(label, /line-height:\s*16px/);
  assert.doesNotMatch(
    label,
    /text-transform:\s*uppercase/,
    "the 10 px all-caps micro label is gone",
  );
});

test("2.83 capsule: one genre name and a thin arrow, no source micro", () => {
  const bar = block(css, ".wtg-shelf-bar");
  assert.match(bar, /height:\s*32px/);
  assert.match(bar, /border-radius:\s*16px/);
  assert.match(bar, /background:\s*#1c1c1c/);
  const tag = css.slice(css.indexOf(".genre-tag {"));
  assert.match(tag, /font-size:\s*14px/, "the genre reads as text");
  assert.match(tag, /background:\s*none/, "no pill fill");
  assert.match(css, /\.genre-source-badge\s*\{\s*\n\s*display:\s*none/);
});

test("2.83 one primary: the flyout has no button strip, only «Tür kartı →»", () => {
  assert.doesNotMatch(css, /\.wtg-shelf-acts/, "the three-slot strip is gone");
  assert.doesNotMatch(
    css,
    /\.wtg-shelf-btn/,
    "the equal action buttons are gone",
  );
  const foot = block(css, ".wtg-shelf-foot");
  assert.match(foot, /justify-content:\s*flex-end/, "the card link sits right");
  const card = block(css, ".wtg-shelf-card");
  assert.match(card, /font-size:\s*12px/, "12/16 secondary link");
});

test("2.83 columns: 280 px card, 12 px corner, label 11/16, one accent fill", () => {
  const col = block(cols, ".wtg-col");
  assert.match(col, /width:\s*280px/, "SPEC §2: 280");
  assert.match(col, /border-radius:\s*12px/);
  assert.match(col, /background:\s*#1c1c1c/);
  const kind = block(cols, ".wtg-cols-kind");
  assert.match(kind, /font-size:\s*11px/);
  assert.doesNotMatch(kind, /text-transform:\s*uppercase/);
  const primary = block(cols, ".wtg-col-primary");
  assert.match(
    primary,
    /background:\s*#e5484d/,
    "Çal is the one filled action",
  );
  // The chain is one 12/16 line above the columns.
  const chain = block(cols, ".wtg-cols-chain");
  assert.match(chain, /font-size:\s*12px/);
  assert.match(chain, /line-height:\s*16px/);
});

test("2.83 capsule reserve: 48 px under the last row, off while the flyout is open", () => {
  assert.match(
    block(css, ".Root__main-view .main-view-container__scroll-node"),
    /padding-bottom:\s*48px/,
    "the scroll container reserves the overlay strip",
  );
  assert.match(css, /32 px capsule \+ 8 px seat \+ 8 px of air = 48 px/);
  for (const state of ["open", "deep"]) {
    assert.match(
      css,
      new RegExp(
        `body:has\\(\\.wtg-shelf\\[data-state="${state}"\\]\\)[\\s\\S]{0,240}padding-bottom:\\s*0;`,
      ),
      `no reserve while the ${state} flyout is up`,
    );
  }
});
