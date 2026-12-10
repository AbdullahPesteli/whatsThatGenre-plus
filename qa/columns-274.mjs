// 2.74 — the flyout's child columns and the suggestion chain, measured in
// headless Chromium against the built dist and the shell fixture.
//   (a) a neighbour row → its track column (300 px, 64 cover, four actions)
//   (b) the artist link → artist column (top 5 + similar 4)
//   (c) a genre chip → genre column (definition, representatives, related)
//   (d) a fourth click folds the oldest child column into the chain
//   (e) a chain ring goes back to that level
//   (f) Esc closes one column, never the shelf and a column at once
//   (g) with no neighbours the artist and genre columns still open
// Plus rects at 1100 / 1280 / 1440: 360 / 300 / 300 (±2), no library overlap,
// 8 px above the bar, nothing past the right edge.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const COLUMN = 300;
export const FLYOUT = 360;
export const TOLERANCE = 2;
export const BAR_GAP = 8;
const WIDTHS = [1100, 1280, 1440];

function measure() {
  const q = (selector) => document.querySelector(selector);
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    return {
      left: Math.round(r.left),
      top: Math.round(r.top),
      right: Math.round(r.right),
      bottom: Math.round(r.bottom),
      width: Math.round(r.width),
      height: Math.round(r.height),
    };
  };
  const visible = (el) =>
    !el.closest("[hidden]") && el.getBoundingClientRect().width > 0;
  const shelf = q(".wtg-shelf");
  const panel = q(".wtg-shelf-panel");
  const flyout = q(".wtg-shelf-open") ?? q(".wtg-shelf-deep");
  const nav = q(".Root__nav-bar");
  const bar = q(".Root__now-playing-bar") ?? q("footer");
  const all = [...document.querySelectorAll(".wtg-col")];
  const shown = all.filter(visible);
  const area = (a, c) =>
    Math.max(0, Math.min(a.right, c.right) - Math.max(a.left, c.left)) *
    Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top));
  const column = (el) => ({
    kind: el.dataset.kind,
    folded: el.dataset.folded === "true",
    ...rect(el),
  });
  return {
    state: shelf?.dataset.state ?? null,
    chain: [...document.querySelectorAll(".wtg-crumb")].map(
      (el) => el.textContent,
    ),
    back: Boolean(q(".wtg-cols-back")),
    count: all.length,
    visible: shown.length,
    columns: all.map(column),
    widths: shown.map((el) => Math.round(el.getBoundingClientRect().width)),
    flyout: flyout ? rect(flyout) : null,
    panel: panel ? rect(panel) : null,
    nav: nav ? rect(nav) : null,
    bar: bar ? rect(bar) : null,
    viewport: innerWidth,
    overflow: document.documentElement.scrollWidth - innerWidth,
    libraryOverlap: nav && panel ? area(rect(panel), rect(nav)) : 0,
    // The shelf (capsule + flyout + columns) seats 8 px above the bar; the
    // flyout itself sits 6 px on the capsule inside that group.
    barGap:
      bar && shelf ? Math.round(rect(bar).top - rect(shelf).bottom) : null,
    capsuleGap:
      panel && q(".wtg-shelf-bar")
        ? Math.round(rect(q(".wtg-shelf-bar")).top - rect(panel).bottom)
        : null,
    kinds: all.map((el) => el.dataset.kind),
    tracks: shown.flatMap((el) =>
      [...el.querySelectorAll(".wtg-col-row")].map((row) => row.title),
    ),
    actions: shown.flatMap((el) =>
      [...el.querySelectorAll(".wtg-col-btn")].map((b) => b.title),
    ),
    description: q(".wtg-col-desc")?.textContent ?? null,
    head: q(".wtg-col .wtg-col-h")?.textContent ?? null,
    chips: [...document.querySelectorAll(".wtg-col-chip")].map(
      (el) => el.textContent,
    ),
    none: q(".wtg-cols-none")?.textContent ?? null,
    root: q(".wtg-shelf-cols")?.dataset.open ?? null,
  };
}

/**
 * The S3 half of the born-red run: a track with no neighbours must still reach
 * the deep level (2.74 removed the neighbour condition). Returns the shelf's
 * own state so the caller can assert it.
 */
export async function probeDeepWithoutNeighbours({
  send,
  evaluate,
  poll,
  base,
}) {
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => { localStorage.setItem('wtg:shelf-state', 'deep'); localStorage.setItem('wtg:shelf-pin', '0'); document.addEventListener('DOMContentLoaded', () => { const nav = document.querySelector('.Root__nav-bar'); if (nav) nav.style.width = '72px'; }); })();`,
  });
  await send("Page.navigate", {
    url: `${base}/?${new URLSearchParams({ mode: "pointer-family-empty", shelf: "deep", rail: "72" })}`,
  });
  await poll(
    () => evaluate(`!!document.querySelector('.wtg-shelf')`).catch(() => false),
    12000,
  );
  await poll(
    () =>
      evaluate(`document.querySelectorAll('.wtg-shelf-sk').length === 0`).catch(
        () => false,
      ),
    24000,
  ).catch(() => {});
  return evaluate(
    `(() => { const shelf = document.querySelector('.wtg-shelf'); return { state: shelf?.dataset.state ?? null, genres: document.querySelectorAll('.wtg-shelf-g').length }; })()`,
  );
}

export async function testColumns274({ send, evaluate, poll, dest, base }) {
  await mkdir(dest, { recursive: true });
  // The saved level is in the URL so one navigation lands on it.
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      const params = new URLSearchParams(location.search);
      const level = params.get('shelf');
      if (level) { localStorage.setItem('wtg:shelf-state', level); localStorage.setItem('wtg:shelf-pin', '0'); }
      const rail = params.get('rail');
      if (rail) document.addEventListener('DOMContentLoaded', () => {
        const nav = document.querySelector('.Root__nav-bar');
        if (nav) nav.style.width = rail + 'px';
      });
    })();`,
  });
  const shot = async (name) => {
    // A hidden headless page can go a while without compositing; asking for a
    // frame first keeps the capture from waiting on one that never comes.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await evaluate(
          `new Promise((r) => requestAnimationFrame(() => r(true)))`,
        );
        const { data } = await send("Page.captureScreenshot", {
          format: "png",
        });
        await writeFile(join(dest, `${name}.png`), Buffer.from(data, "base64"));
        return;
      } catch (error) {
        if (attempt === 2) throw error;
      }
    }
  };
  const note = (message) => console.log(`[columns-274] ${message}`);
  const frame = () =>
    evaluate(
      `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`,
    );
  const click = async (selector) => {
    note(`click ${selector}`);
    const done = await evaluate(
      `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`,
    );
    assert.ok(done, `missing control: ${selector}`);
    await frame();
  };
  const go = async (mode, level) => {
    note(`go ${mode} ${level}`);
    await send("Page.navigate", {
      url: `${base}/?${new URLSearchParams({ mode, genre: "Reggae", shelf: level, rail: "72" })}`,
    });
    note(`go ${mode} ${level}: waiting for shell`);
    await poll(
      () =>
        evaluate(
          `!!document.querySelector('.wtg-shelf[data-state="${level}"]')`,
        ).catch(() => false),
      30000,
    );
    note(`go ${mode} ${level}: measure`);
    const cell = await evaluate(`(${measure})()`);
    note(`go ${mode} ${level}: ready`);
    return cell;
  };
  const cells = {};
  const record = async (name, cell) => {
    note(`record ${name}`);
    assert.ok(cell, `${name}: no shelf`);
    cells[name] = cell;
    await shot(name);
    return cell;
  };

  // (a) + (b) neighbours present: track column, then the artist column.
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await go("pointer-family-chips-six", "open");
  await poll(() =>
    evaluate(
      `document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row[title]').length >= 4`,
    ),
  );
  await click(".wtg-shelf-nbrs .wtg-shelf-row");
  await poll(
    () => evaluate(`!!document.querySelector('.wtg-col[data-kind="track"]')`),
    8000,
  ).catch(() => {});
  assert.ok(
    await evaluate(`!!document.querySelector('.wtg-col[data-kind="track"]')`),
    "a: a neighbour row opens its track column",
  );
  const a = await record("a-parca-sutunu", await evaluate(`(${measure})()`));
  assert.equal(a.state, "open");
  assert.deepEqual(a.kinds, ["track"]);
  assert.ok(
    Math.abs(a.widths[0] - COLUMN) <= TOLERANCE,
    `a: track column ${a.widths[0]} px, expected ${COLUMN}±${TOLERANCE}`,
  );
  assert.equal(a.chain.length, 2, `a: chain names the track (${a.chain})`);
  assert.deepEqual(a.actions, [
    "Çal",
    "Sıraya ekle",
    "Parça radyosu",
    "Buradan devam et",
  ]);
  assert.ok(a.head, "a: the row's own title is drawn");

  // The artist link inside the track column grows the artist column.
  const link = await evaluate(
    `(() => { const el = document.querySelector('.wtg-col[data-kind="track"] .wtg-col-link'); if (!el) return null; const title = el.textContent; el.click(); return title; })()`,
  );
  assert.ok(link, "b: the artist name is a link");
  await poll(() =>
    evaluate(`!!document.querySelector('.wtg-col[data-kind="artist"]')`),
  );
  await poll(() =>
    evaluate(
      `document.querySelectorAll('.wtg-col[data-kind="artist"] .wtg-col-person').length === 4`,
    ),
  );
  const b = await record("b-sanatci-sutunu", await evaluate(`(${measure})()`));
  assert.deepEqual(b.kinds, ["track", "artist"]);
  assert.deepEqual(b.widths, [COLUMN, COLUMN]);
  assert.equal(
    b.tracks.filter((name) => /^Top Parça/.test(name)).length,
    5,
    "b: five top tracks",
  );
  assert.equal(
    b.tracks.filter((name) => /^Benzer Sanatçı/.test(name)).length,
    4,
    "b: four similar artists",
  );
  assert.equal(
    b.chain.at(-1),
    link,
    "b: the ring names the artist that was clicked",
  );

  // Rects: three columns (track → artist → similar artist) at three widths.
  const rects = [];
  for (const width of WIDTHS) {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await frame();
    // The third column: a similar artist of the artist column.
    const hasThird = await evaluate(
      `document.querySelectorAll('.wtg-col[data-kind="artist"]').length >= 2`,
    );
    if (!hasThird) await click('.wtg-col[data-kind="artist"] .wtg-col-person');
    await poll(() =>
      evaluate(
        `document.querySelectorAll('.wtg-col[data-kind="artist"]').length >= 2`,
      ),
    );
    const cell = await evaluate(`(${measure})()`);
    assert.equal(cell.visible, 2, `${width}: two child columns visible`);
    assert.deepEqual(
      cell.widths,
      [COLUMN, COLUMN],
      `${width}: child columns are ${COLUMN} px`,
    );
    assert.ok(
      Math.abs(cell.flyout.width - FLYOUT) <= TOLERANCE,
      `${width}: flyout ${cell.flyout.width} px, expected ${FLYOUT}±${TOLERANCE}`,
    );
    assert.equal(
      cell.libraryOverlap,
      0,
      `${width}: the panel covers the library column`,
    );
    assert.equal(
      cell.barGap,
      BAR_GAP,
      `${width}: shelf ↔ bar ${cell.barGap} px, expected ${BAR_GAP}`,
    );
    assert.ok(
      cell.panel.right <= cell.viewport,
      `${width}: panel right ${cell.panel.right} > viewport ${cell.viewport}`,
    );
    assert.ok(
      cell.overflow <= 0,
      `${width}: horizontal overflow ${cell.overflow} px`,
    );
    rects.push({
      width,
      flyout: cell.flyout.width,
      columns: cell.widths,
      libraryOverlap: cell.libraryOverlap,
      barGap: cell.barGap,
      capsuleGap: cell.capsuleGap,
      rightOverflow: cell.panel.right - cell.viewport,
      visible: cell.visible,
      chain: cell.chain,
    });
    await shot(`rects-${width}`);
  }
  await writeFile(
    join(dest, "rects.json"),
    JSON.stringify(
      {
        measuredAt: new Date().toISOString(),
        expected: {
          flyout: FLYOUT,
          columns: COLUMN,
          tolerance: TOLERANCE,
          barGap: BAR_GAP,
        },
        cells: rects,
      },
      null,
      2,
    ) + "\n",
  );

  // (c) a genre chip grows the genre column (S3's list).
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await go("pointer-family-chips-six", "deep");
  await poll(() =>
    evaluate(`document.querySelectorAll('.wtg-shelf-g').length >= 2`),
  );
  const pickedGenre = await evaluate(
    `(() => { const el = document.querySelector('.wtg-shelf-g'); return el ? el.querySelector('.wtg-shelf-g-name')?.textContent ?? el.textContent : null; })()`,
  );
  await click(".wtg-shelf-g");
  await poll(() =>
    evaluate(
      `!!document.querySelector('.wtg-col[data-kind="genre"] .wtg-col-desc')`,
    ),
  );
  const c = await record("c-tur-sutunu", await evaluate(`(${measure})()`));
  assert.deepEqual(c.kinds, ["genre"]);
  assert.equal(c.chain.at(-1), pickedGenre, "c: the ring names the genre");
  assert.ok(
    (c.description ?? "").length > 20,
    `c: the definition is drawn (${c.description})`,
  );
  assert.ok(c.actions.includes("Tür kartı"), "c: the card opens from here");

  // (d) the fourth click folds the oldest child into the chain.
  await click(".wtg-shelf-g:nth-of-type(2)");
  await poll(() =>
    evaluate(`document.querySelectorAll('.wtg-col').length === 2`),
  );
  await click(".wtg-shelf-g:nth-of-type(3)");
  await poll(() =>
    evaluate(`document.querySelectorAll('.wtg-col').length === 3`),
  );
  await click(".wtg-shelf-g:nth-of-type(4)");
  await poll(() =>
    evaluate(`document.querySelectorAll('.wtg-col').length === 4`),
  );
  const d = await record("d-dort-tiklama", await evaluate(`(${measure})()`));
  assert.equal(d.count, 4, "d: four columns in the chain");
  assert.equal(
    d.visible,
    2,
    `d: three visible columns means two children (${d.visible})`,
  );
  assert.equal(
    d.columns.filter((col) => col.folded).length,
    2,
    `d: the oldest children fold (${d.columns.map((col) => col.folded)})`,
  );
  assert.equal(d.chain.length, 5, `d: the chain keeps every ring (${d.chain})`);

  // (e) a chain ring goes back to that level.
  const depth = 2;
  const target = d.chain[depth];
  assert.ok(target, `e: the chain names the second level (${d.chain})`);
  const trimmed = await evaluate(
    `(() => { const el = [...document.querySelectorAll('.wtg-crumb')].find((cr) => cr.textContent === ${JSON.stringify(target)}); if (!el) return false; el.click(); return true; })()`,
  );
  assert.ok(trimmed, "e: the ring is clickable");
  await poll(() =>
    evaluate(`document.querySelectorAll('.wtg-col').length === ${depth}`),
  );
  const e = await record("e-zincir-halkasi", await evaluate(`(${measure})()`));
  assert.equal(
    e.count,
    depth,
    `e: the ring trims the chain to ${depth} columns`,
  );
  assert.equal(e.chain.length, depth + 1, "e: the rings follow");
  assert.equal(e.chain.at(-1), target);

  // (f) Esc closes one column — not the shelf, not two columns.
  const focused = await evaluate(
    `(() => { const el = document.querySelector('.wtg-col .wtg-col-btn'); if (!el) return false; el.focus(); return document.activeElement === el; })()`,
  );
  assert.ok(focused, "f: a control inside the last column takes focus");
  await send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "Escape",
    code: "Escape",
    windowsVirtualKeyCode: 27,
  });
  await send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "Escape",
    code: "Escape",
    windowsVirtualKeyCode: 27,
  });
  await poll(() =>
    evaluate(`document.querySelectorAll('.wtg-col').length === ${depth - 1}`),
  );
  const f = await record("f-esc-sutun", await evaluate(`(${measure})()`));
  assert.equal(f.state, "deep", "f: the shelf keeps its level");
  assert.equal(f.count, depth - 1, `f: one column closed (${f.count})`);

  // (g) no neighbours: the genre and artist columns still open.
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await go("pointer-family-empty", "deep");
  // The no-neighbour answer settles late by design (the lookup has its own
  // stall window); the point of this scenario is what works *before* rows
  // exist, so wait for the panel to stop claiming to wait.
  await poll(
    () => evaluate(`document.querySelectorAll('.wtg-shelf-sk').length === 0`),
    24000,
  );
  assert.ok(
    await evaluate(`!!document.querySelector('.wtg-shelf-none')`),
    "g: no neighbours — the body is one honest line",
  );
  await poll(
    () => evaluate(`document.querySelectorAll('.wtg-shelf-g').length >= 1`),
    14000,
  );
  await click(".wtg-shelf-g");
  await poll(() =>
    evaluate(`!!document.querySelector('.wtg-col[data-kind="genre"]')`),
  );
  await poll(
    () =>
      evaluate(
        `!!document.querySelector('.wtg-col[data-kind="genre"] .wtg-col-desc')`,
      ),
    20000,
  ).catch(() => {});
  // The chain's first ring is the playing track; its artist link opens the
  // artist column even though the neighbour list is empty.
  await click(".wtg-crumb");
  await poll(() =>
    evaluate(
      `!!document.querySelector('.wtg-col[data-kind="track"] .wtg-col-link')`,
    ),
  );
  await click('.wtg-col[data-kind="track"] .wtg-col-link');
  await poll(() =>
    evaluate(`!!document.querySelector('.wtg-col[data-kind="artist"]')`),
  );
  const g = await record("g-komsu-yok", await evaluate(`(${measure})()`));
  assert.equal(g.state, "deep", "g: S3 without neighbours");
  assert.ok(
    g.kinds.includes("genre"),
    `g: the genre column opens (${g.kinds})`,
  );
  assert.ok(
    g.kinds.includes("artist"),
    `g: the artist column opens (${g.kinds})`,
  );
  // The overview is real even though no neighbour row exists: four similar
  // artists and the genre column's definition are drawn from the sources.
  assert.equal(
    g.tracks.filter((name) => /^Benzer Sanatçı/.test(name)).length,
    4,
    "g: the artist column is filled without a neighbour list",
  );
  note(
    `g genre text: ${JSON.stringify(
      await evaluate(
        `[...document.querySelectorAll('.wtg-col[data-kind="genre"]')].map((el) => el.textContent)`,
      ),
    )}`,
  );
  assert.ok((g.description ?? "").length > 20, "g: the genre column is filled");

  const total = Object.keys(cells).length;
  console.log(
    `Columns 2.74: ${total} frames (a–g + 3 rects), ${rects.length} widths, ` +
      `columns ${rects.map((cell) => cell.columns.join("/")).join(" · ")}, ` +
      `bar ${BAR_GAP} px, library overlap 0`,
  );
  return { cells, rects };
}
