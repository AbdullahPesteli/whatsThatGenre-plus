import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  flush,
  loadShelf,
  shelfDom,
  shelfModel,
  tracks,
} from "./shelf-harness.mjs";

// 2.61: the flyout is an experience, not only a contract. Every state draws
// something: rows, three fixed skeleton rows, or one honest line + a retry.
const { createShelf, shelfLeft, SHELF_GAP, SKELETON_ROWS } = await loadShelf();
const KEY = "wtg:shelf-state";

function mount(t, { genres = ["House", "Dub"], extra, saved } = {}) {
  const dom = shelfDom(t, { saved });
  const shelf = createShelf(() => dom.storage);
  shelf.show(true);
  const model = shelfModel("spotify:track:a", genres, extra);
  shelf.setModel(model);
  return { ...dom, shelf, model };
}
const open = (f) => f.shelf.select("House");

test("2.61 anchor: the flyout starts at the main view's left edge + 16", () => {
  // Spotify's shell: 8 px panel gap, then the library column, then the view.
  assert.equal(shelfLeft({ left: 296, width: 976 }), 312);
  assert.equal(shelfLeft({ left: 88, width: 1184 }), 104);
  // No main view drawn: the plain window inset, never the library's edge.
  assert.equal(shelfLeft(undefined), 16);
  assert.equal(shelfLeft({ left: 0, width: 0 }), 16);
  assert.equal(SHELF_GAP, 8);
});

test("2.61 loading: three fixed skeleton rows, no empty body", async (t) => {
  let settle;
  const f = mount(t, {
    extra: {
      neighbors: () =>
        new Promise((resolve) => {
          settle = resolve;
        }),
    },
  });
  open(f);
  await flush();
  const root = f.shelf.root;
  const skel = root.all("wtg-shelf-row").filter((row) => !row.title);
  assert.equal(skel.length, SKELETON_ROWS, "three skeleton rows");
  assert.equal(root.find("wtg-shelf-nbrs").getAttribute("aria-busy"), "true");
  assert.equal(root.find("wtg-shelf-none"), undefined, "no line while pending");
  const segment = () => root.find("wtg-shelf-segment").children;
  segment()[1].click();
  assert.equal(segment()[1].getAttribute("aria-pressed"), "true");
  assert.equal(
    root.find("wtg-shelf-nbrs").getAttribute("aria-label"),
    "Yakın sanatçılar",
  );
  assert.equal(
    root.all("wtg-col").filter((el) => el.dataset.kind === "track").length,
    0,
  );
  segment()[0].click();
  settle(tracks(4));
  await flush();
  assert.equal(
    root.all("wtg-shelf-row").filter((row) => row.title).length,
    4,
    "the rows replace the skeleton",
  );
  assert.deepEqual(
    root.all("wtg-shelf-row").filter((row) => !row.title),
    [],
  );
});

test("2.61 retry: the line asks the host again, with the retry flag", async (t) => {
  const calls = [];
  let rows = [];
  const f = mount(t, {
    extra: {
      neighbors: async (again) => {
        calls.push(again);
        return rows;
      },
    },
  });
  open(f);
  await flush();
  assert.equal(calls.length, 1);
  assert.equal(
    f.shelf.root.find("wtg-shelf-none").textContent,
    "Bu parçaya yakın sonuç bulunamadı · Yeniden dene",
  );
  rows = tracks(4);
  f.shelf.root.find("wtg-shelf-retry").click();
  await flush();
  assert.deepEqual(calls, [false, true], "the retry is a real second lookup");
  assert.equal(f.shelf.root.find("wtg-shelf-none"), undefined);
  assert.equal(
    f.shelf.root.all("wtg-shelf-row").filter((row) => row.title).length,
    4,
  );
});

test("2.83: another genre in the flyout heads with it — no seed line", async (t) => {
  const f = mount(t, { extra: { neighbors: async () => tracks(6) } });
  f.shelf.select("House");
  await flush();
  f.shelf.deep();
  await flush();
  const root = f.shelf.root;
  assert.equal(root.find("wtg-shelf-seed"), undefined);
  f.shelf.select("Dub");
  assert.equal(root.find("wtg-shelf-title").textContent, "Dub");
  assert.equal(
    root.find("wtg-shelf-seed"),
    undefined,
    "2.83: the genre IS the heading — no second seed line",
  );
  // S3 carries no radio at all: a genre-seeded radio is not offered.
  assert.equal(root.find("wtg-shelf-radio"), undefined);
  assert.equal(root.find("wtg-shelf-mm"), undefined);
});

test("2.83 stylesheet: 340 px panel, 12 px corner, 8 px seat, 24 px controls", () => {
  const css = readFileSync("src/shelf.scss", "utf8");
  const block = (selector) => {
    const at = css.indexOf(`\n${selector} {`);
    assert.ok(at >= 0, `${selector} is missing`);
    return css.slice(at, css.indexOf("}", at));
  };
  assert.doesNotMatch(
    block(".wtg-shelf-open"),
    /min-height|(^|\n) {2}height:/,
    "S2/S3 is its content",
  );
  assert.match(block(".wtg-shelf"), /gap: 8px/, "capsule ↔ panel 8 px");
  assert.match(block(".wtg-shelf-ib"), /width: 24px/, "24 px hit area");
  assert.match(block(".wtg-shelf-ib"), /height: 24px/);
  // SPEC §3: the title is 20/24 600, the why line 12/16.
  assert.match(block(".wtg-shelf-title"), /font-size: 20px/);
  assert.match(block(".wtg-shelf-title"), /line-height: 24px/);
  assert.match(block(".wtg-shelf-why"), /font-size: 12px/);
  assert.match(block(".wtg-shelf-why"), /line-height: 16px/);
  assert.match(block(".wtg-shelf-open"), /width: 340px/, "SPEC §2: 340");
  assert.match(
    block(".wtg-shelf-open"),
    /border-radius: 12px/,
    "panel corner 12",
  );
  assert.match(
    block(".wtg-shelf-open"),
    /border: 1px solid rgba\(255, 255, 255, 0\.08\)/,
    "a 1 px edge",
  );
  // No scrim, no shadow: the panel is an object, not a dimmed layer.
  assert.doesNotMatch(css, /box-shadow/, "design-lint bans shadows");
  assert.doesNotMatch(css, /rgba\(0, 0, 0, 0?\.35\)/, "no scrim");
  assert.match(block(".wtg-shelf-retry"), /height: 24px/);
});

test("2.61 header: the pin and the caret are 24 px targets with names", async (t) => {
  const f = mount(t, { extra: { neighbors: async () => tracks(4) } });
  open(f);
  await flush();
  const root = f.shelf.root;
  assert.equal(root.find("wtg-shelf-pin").title, "Açık tut");
  assert.equal(root.find("wtg-shelf-toggle").title, "Kapat");
  assert.equal(
    root.find("wtg-shelf-toggle").getAttribute("aria-label"),
    "Kapat",
  );
});

test("2.61 stylesheet: content-sized panel, 6 px seat, 24 px controls", () => {
  const css = readFileSync("src/shelf.scss", "utf8");
  const block = (selector) => {
    const at = css.indexOf(`\n${selector} {`);
    assert.ok(at >= 0, `${selector} is missing`);
    return css.slice(at, css.indexOf("}", at));
  };
  assert.doesNotMatch(
    block(".wtg-shelf-open"),
    /min-height|(^|\n) {2}height:/,
    "S2/S3 is its content",
  );
  assert.match(block(".wtg-shelf"), /gap: 8px/, "capsule ↔ panel 8 px");
  assert.match(block(".wtg-shelf-ib"), /width: 24px/, "24 px hit area");
  assert.match(block(".wtg-shelf-ib"), /height: 24px/);
  assert.match(
    block(".wtg-shelf-open"),
    /border: 1px solid rgba\(255, 255, 255, 0\.08\)/,
    "a 1 px edge",
  );
  // No scrim, no shadow: the panel is an object, not a dimmed layer.
  assert.doesNotMatch(css, /box-shadow/, "design-lint bans shadows");
  assert.doesNotMatch(css, /rgba\(0, 0, 0, 0?\.35\)/, "no scrim");
  assert.match(block(".wtg-shelf-retry"), /height: 24px/);
});
