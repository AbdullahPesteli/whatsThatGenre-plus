// 2.86 — the referee's polish items, held against the production modules.
//
//   1. the artist column lists the artist's POPULAR tracks (`view.topTracks`),
//      so its heading says «Popüler» / «Popular» — «Geçmişinde» claimed a reader
//      history that does not exist.
//   2. the neighbour row's «artist · evidence» separator kept no air: a flex
//      item trims the whitespace it was given, so the dot needs a gap.
//   3. the «+N» genre counter's aria-label was English inside a Turkish UI.
//
// Each test is written to fail on the 2.85 tree (see the git history: the
// heading, the `gap: 0` and the bare `${hidden} hidden genres` label) and pass
// only when the fix is present — a claim, not a snapshot.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";
import { flush, loadShelf, shelfDom, shelfModel } from "./shelf-harness.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (file) => readFileSync(join(root, file), "utf8");

/** The declaration block that follows `selector {`, braces balanced. */
function block(text, selector) {
  const at = text.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, `${selector} is missing`);
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) {
      // Opening and closing lines are not part of the declaration list.
      const inner = text.slice(at, i);
      return inner.slice(inner.indexOf("{") + 1);
    }
  }
  throw new Error(`${selector} is unterminated`);
}

const { outputFiles } = buildSync({
  entryPoints: [new URL("../flyout-columns.ts", import.meta.url).pathname],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { createColumns } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);
const storeBuild = buildSync({
  entryPoints: [new URL("../settings/store.ts", import.meta.url).pathname],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { tr } = await import(
  "data:text/javascript;base64," +
    Buffer.from(storeBuild.outputFiles[0].text).toString("base64")
);
const { createShelf } = await loadShelf();

const id = (n) => String(n).padStart(22, "0");
const track = (n) => ({
  uri: `spotify:track:${id(n)}`,
  name: `Track ${n}`,
  artist: `Artist ${n}`,
  artistId: id(n),
  duration: 185_000,
});

/** The flyout's columns over a host that answers with six popular tracks. */
function mountColumns(t, lang) {
  const dom = shelfDom(t);
  const host = {
    lang,
    cover: (_image, _fallback, css) =>
      Object.assign(document.createElement("div"), { className: css }),
    artist: async () => ({
      artist: { id: "7".repeat(22), name: "Uyama Hiroto", image: "x" },
      genres: [{ name: "Jazz-Hop", label: "Jazz-Hop" }],
      topTracks: [1, 2, 3, 4, 5, 6].map(track),
      similar: [],
    }),
  };
  return { ...dom, cols: createColumns(() => host) };
}

test("2.86 artist column: «Popüler» heads the popular tracks, never «Geçmişinde»", async (t) => {
  const f = mountColumns(t, "tr");
  f.cols.openArtist({ id: "7".repeat(22), name: "Uyama Hiroto" });
  await flush();
  const column = f.cols.root.all("wtg-col")[0];
  assert.equal(column.dataset.kind, "artist");
  // The heading names what the column holds: the artist's popular tracks.
  assert.deepEqual(
    column.all("wtg-cols-sec").map((el) => el.textContent),
    ["Popüler", "Türler"],
    "the column's sections, in order",
  );
  assert.equal(
    column.all("wtg-col-row").filter((row) => row.has("wtg-col-hist")).length,
    4,
    "four popular rows, as before — only the heading changed",
  );
  assert.doesNotMatch(column.textContent, /Geçmişinde/);
});

test("2.86 artist column: the English column says «Popular», never «History»", async (t) => {
  const f = mountColumns(t, "en");
  f.cols.openArtist({ id: "7".repeat(22), name: "Uyama Hiroto" });
  await flush();
  const column = f.cols.root.all("wtg-col")[0];
  assert.deepEqual(
    column.all("wtg-cols-sec").map((el) => el.textContent),
    ["Popular", "Genres"],
  );
  assert.doesNotMatch(column.textContent, /History/);
});

test("2.86 no product source calls the artist's popular tracks a history", () => {
  const files = readdirSync(join(root, "src"), {
    recursive: true,
    withFileTypes: true,
  })
    .filter((entry) => entry.isFile() && /\.(?:ts|tsx|scss)$/.test(entry.name))
    .map((entry) =>
      relative(root, join(entry.parentPath ?? entry.path, entry.name)),
    )
    .filter((file) => !file.split("/").includes("__tests__"));
  assert.ok(files.length > 20, `the sweep sees the sources (${files.length})`);
  const offenders = files.filter((file) => /Geçmişinde/.test(read(file)));
  assert.deepEqual(offenders, [], "«Geçmişinde» is gone from the product");
  // The label itself lives in the column's own two-language table.
  const columns = read("src/flyout-columns.ts");
  assert.match(columns, /popular: "Popular",/);
  assert.match(columns, /popular: "Popüler",/);
  assert.doesNotMatch(columns, /history: "/);
});

// Five neighbours, the first one carrying artist + evidence — the row the
// referee photographed as «Moyka·Benzer sanatçı».
const ROWS = [
  {
    uri: `spotify:track:${id(1)}`,
    name: "All I Need",
    artist: "Moyka",
    duration: 185_000,
    reason: "Benzer sanatçı · Spotify",
  },
  {
    uri: `spotify:track:${id(2)}`,
    name: "Air",
    artist: "Moyka",
    duration: 190_000,
  },
  {
    uri: `spotify:track:${id(3)}`,
    name: "Seed",
    artist: "Deniz",
    duration: 200_000,
  },
  {
    uri: `spotify:track:${id(4)}`,
    name: "Fine",
    artist: "Deniz",
    duration: 205_000,
  },
  {
    uri: `spotify:track:${id(5)}`,
    name: "Line",
    artist: "Emin",
    duration: 210_000,
  },
];

test("2.86 neighbour row: «artist · evidence» keeps 4 px of air around the dot", async (t) => {
  const dom = shelfDom(t, { saved: { "wtg:shelf-state": "open" } });
  const shelf = createShelf(() => dom.storage);
  shelf.show(true);
  shelf.setModel(
    shelfModel("spotify:track:a", ["House"], {
      neighbors: async () => ROWS,
    }),
  );
  shelf.select("House");
  await flush();
  const row = shelf.root.all("wtg-shelf-row")[0];
  const sub = row.find("wtg-shelf-sub");
  // The label text still reads as two things — artist, then evidence.
  assert.deepEqual(
    sub.children.map((el) => el.className),
    ["wtg-shelf-by", "wtg-shelf-dot", "wtg-shelf-reason"],
  );
  assert.equal(sub.textContent, "Moyka · Benzer sanatçı");
  // …and the space that a flex item trims off the text is carried by layout.
  const css = read("src/shelf.scss");
  const gap = /(?:^|[\s;])gap:\s*([\d.]+)px/.exec(block(css, ".wtg-shelf-sub"));
  const padding = /(?:^|[\s;])padding-inline:\s*([\d.]+)px/.exec(
    block(css, ".wtg-shelf-tx .wtg-shelf-dot"),
  );
  const air = Math.max(Number(gap?.[1] ?? 0), Number(padding?.[1] ?? 0));
  assert.ok(air >= 4, `the separator gets ≥ 4 px of air (got ${air} px)`);
});

/**
 * The expression the chip hands to `setAttribute("aria-label", …)`, taken from
 * the production function so the test runs the real thing, not a copy of it.
 */
function ariaLabelExpression(layout) {
  const label = layout.indexOf('"aria-label"');
  assert.ok(label >= 0, "the «+N» chip sets an aria-label");
  const at = layout.lastIndexOf("chip.setAttribute(", label);
  assert.ok(at >= 0, "…on the chip itself");
  const open = layout.indexOf("(", at);
  let depth = 0;
  let start = -1;
  for (let i = open; i < layout.length; i++) {
    const char = layout[i];
    if (char === "(") depth++;
    else if (char === ")") {
      if (--depth === 0) {
        assert.ok(start > 0, "the aria-label argument is there");
        // Prettier's trailing comma is not part of the expression.
        return layout.slice(start, i).trim().replace(/,$/, "").trim();
      }
    } else if (char === "," && depth === 1 && start < 0) start = i + 1;
  }
  throw new Error("chip.setAttribute(...) is unterminated");
}

test("2.86 chip counter: a Turkish reader hears «N gizli tür», not «hidden genres»", () => {
  const app = read("src/app.tsx");
  const layout = block(
    app,
    "function layoutGenreContainer(strip: HTMLDivElement)",
  );
  // app.tsx carries no Turkish text at all — the wording belongs to the settings
  // dictionary, where `tr()` looks it up (the cache-v2 gate holds this line).
  assert.doesNotMatch(
    layout,
    /[çğıöşüÇĞİÖŞÜ]/,
    "no Turkish literal in app.tsx (cache-v2 gate)",
  );
  assert.match(layout, /tr\(/, "the label goes through the dictionary");
  const expression = ariaLabelExpression(layout);
  const say = (hidden, lang) =>
    Function("tr", "hidden", "lang", `return ${expression};`)(tr, hidden, lang);
  assert.equal(
    say(1, "tr"),
    "1 gizli tür",
    "Turkish does not inflect after a number",
  );
  assert.equal(say(3, "tr"), "3 gizli tür");
  assert.doesNotMatch(say(3, "tr"), /hidden/i, "no English in the TR label");
  assert.equal(
    say(1, "en"),
    "1 hidden genre",
    "the English label still agrees",
  );
  assert.equal(say(3, "en"), "3 hidden genres");
});
