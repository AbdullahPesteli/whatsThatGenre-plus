// 2.81 — the flyout is as tall as its own content when the columns are open.
// The panel sits on `bar.top − 8`; a stretched row made the shorter side — the
// flyout, with its four neighbour rows — grow to the tallest column and paint
// ~200 px of empty card under its last line. The rule that keeps it honest is
// `align-items: flex-end` on `.wtg-shelf-panel`: bottom-anchored, each side its
// own height. Measured in the browser by `qa/definition-281/kolon-yukseklik.mjs`
// (the rects are the proof); this file keeps the stylesheet from losing it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** One rule's body, without its nested blocks. */
function rule(css, selector) {
  const at = css.indexOf(`${selector} {`);
  assert.notEqual(at, -1, `${selector} exists`);
  let depth = 0;
  const start = css.indexOf("{", at) + 1;
  for (let i = start; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}") {
      if (depth === 0) return css.slice(start, i);
      depth--;
    }
  }
  return "";
}

const columns = read("flyout-columns.scss");
const shelf = read("shelf.scss");

test("the panel row is bottom-anchored, never stretched", () => {
  const body = rule(columns, ".wtg-shelf-panel");
  assert.match(
    body,
    /align-items:\s*flex-end/,
    "each side must keep its own height",
  );
  assert.doesNotMatch(
    body,
    /align-items:\s*stretch/,
    "stretch is what painted the empty body",
  );
  // The row still grows to the right.
  assert.match(body, /display:\s*flex/);
});

test("the panel is not given a height of its own", () => {
  for (const css of [columns, shelf]) {
    const body = rule(css, ".wtg-shelf-panel");
    assert.doesNotMatch(body, /(?:^|[^-])height:\s*\d/, "content decides it");
    assert.doesNotMatch(body, /min-height:\s*\d/);
  }
});

test("the flyout card itself is content-sized", () => {
  // `.wtg-shelf-open` is the compact flyout: no fixed height, so a row of four
  // neighbours ends where its own content ends.
  const body = rule(shelf, ".wtg-shelf-open");
  assert.doesNotMatch(body, /(?:^|[^-])height:\s*\d/);
  assert.match(body, /flex-direction:\s*column/);
});

test("the columns pane keeps its own content height", () => {
  const body = rule(columns, ".wtg-shelf-cols");
  assert.match(body, /display:\s*flex/);
  assert.match(body, /flex-direction:\s*column/);
  assert.doesNotMatch(body, /(?:^|[^-])height:\s*\d/);
});
