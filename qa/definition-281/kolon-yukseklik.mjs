// 2.81 — «sütunlar açıkken flyout'un altı boş kart olarak uzamasın».
// The flyout sits on `bar.top − 8`. While a child column is open the panel used
// to stretch both children to the tallest one, so the flyout — four neighbour
// rows plus its footer — painted an empty body under its last line. This run
// measures, in headless Chromium against a given dist:
//
//   flyout card height, columns height, and the empty body inside the card
//   (card bottom − its last child's bottom − the card's own padding)
//
// The gate: empty body ≤ 48 px. On 2.80 (base) it is ~200 px.
//
//   WTG_QA_HEIGHT_281=1 WTG_QA_COLUMNS_278=1 WTG_QA_DIST=<dist> \
//     node qa/discovery-headless.mjs qa/definition-281/<label>
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const WIDTH = 1440;

function measure() {
  const round = (value) => Math.round(value * 10) / 10;
  const box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      left: round(r.left),
      top: round(r.top),
      width: round(r.width),
      height: round(r.height),
      bottom: round(r.bottom),
    };
  };
  const panel = document.querySelector(".wtg-shelf-panel");
  const card = document.querySelector(".wtg-shelf-open, .wtg-shelf-deep");
  const cols = document.querySelector(".wtg-shelf-cols");
  const columns = [...document.querySelectorAll(".wtg-col[data-kind]")];
  const children = card ? [...card.children] : [];
  const lastChild = children.length ? children[children.length - 1] : null;
  const cardBox = box(card);
  const lastBox = box(lastChild);
  const pad = card ? parseFloat(getComputedStyle(card).paddingBottom) || 0 : 0;
  const lastRow = [
    ...document.querySelectorAll(
      ".wtg-shelf-open .wtg-shelf-row[title], .wtg-shelf-open .wtg-shelf-none",
    ),
  ].pop();
  const rowBox = box(lastRow);
  return {
    state: document.querySelector(".wtg-shelf")?.dataset.state ?? null,
    panel: box(panel),
    card: cardBox,
    cardTag: card ? card.className : null,
    cols: box(cols),
    columns: columns.map((el) => ({
      kind: el.dataset.kind,
      box: box(el),
    })),
    lastChild: lastChild
      ? { tag: lastChild.className || lastChild.tagName, box: lastBox }
      : null,
    paddingBottom: pad,
    lastRow: rowBox,
    // The empty body a reader sees: card bottom vs. the last thing drawn in it.
    emptyBody:
      cardBox && lastBox ? round(cardBox.bottom - lastBox.bottom - pad) : null,
    rowToCard: cardBox && rowBox ? round(cardBox.bottom - rowBox.bottom) : null,
    errs: window.__errs ?? [],
  };
}

export async function testHeight281({ send, evaluate, poll, dest, base }) {
  await mkdir(dest, { recursive: true });
  const failures = [];
  const cells = {};
  const note = (message) => console.log(`[height-281] ${message}`);
  const shot = async (name) => {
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
  const wait = (fn, ms = 20000) => poll(fn, ms);
  const frame = async () =>
    evaluate(
      `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`,
    );
  const click = async (selector) => {
    const done = await evaluate(
      `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`,
    );
    await frame();
    return done;
  };
  const open = async (level = "open") => {
    await send("Emulation.setDeviceMetricsOverride", {
      width: WIDTH,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await send("Page.navigate", {
      url: `${base}/?${new URLSearchParams({
        mode: "pointer-family-chips-six",
        genre: "Reggae",
        shelf: level,
        rail: "72",
      })}`,
    });
    await wait(
      () =>
        evaluate(
          `!!document.querySelector('.wtg-shelf[data-state="${level}"]')`,
        ).catch(() => false),
      30000,
    );
    await frame();
  };
  const stage = async (name, run) => {
    note(name);
    try {
      cells[name] = await run();
    } catch (error) {
      failures.push(`${name}: ${error.message}`);
    }
  };

  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      window.__errs = [];
      addEventListener('error', (e) => window.__errs.push(['error', e.message]));
      addEventListener('unhandledrejection', (e) => window.__errs.push(['rejection', String((e.reason && e.reason.stack) || e.reason)]));
      const params = new URLSearchParams(location.search);
      const level = params.get('shelf');
      if (level) { localStorage.setItem('wtg:shelf-state', level); localStorage.setItem('wtg:shelf-pin', '0'); }
      document.addEventListener('DOMContentLoaded', () => {
        const nav = document.querySelector('.Root__nav-bar');
        if (nav) nav.style.width = '72px';
      });
    })();`,
  });

  await stage("1-flyout-yalniz", async () => {
    await open("open");
    await wait(() =>
      evaluate(
        `document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row[title]').length >= 4`,
      ),
    );
    await frame();
    const cell = await evaluate(`(${measure})()`);
    await shot("1-flyout-yalniz");
    return cell;
  });

  await stage("2-sutun-acik", async () => {
    await click(".wtg-shelf-nbrs .wtg-shelf-row");
    await wait(
      () => evaluate(`!!document.querySelector('.wtg-col[data-kind="track"]')`),
      15000,
    );
    await frame();
    await frame();
    const cell = await evaluate(`(${measure})()`);
    await shot("2-sutun-acik");
    return cell;
  });

  // The artist column is the tall one: top tracks, albums, similar artists. If
  // any column can outgrow the flyout, this is the one that used to stretch it.
  await stage("3-sanatci-sutunu", async () => {
    await click('.wtg-col[data-kind="track"] .wtg-col-link');
    await wait(
      () =>
        evaluate(
          `document.querySelectorAll('.wtg-col[data-kind="artist"] .wtg-col-row').length > 0`,
        ),
      20000,
    );
    await frame();
    await frame();
    const cell = await evaluate(`(${measure})()`);
    await shot("3-sanatci-sutunu");
    return cell;
  });

  await writeFile(join(dest, "rects.json"), JSON.stringify(cells, null, 2));

  const alone = cells["1-flyout-yalniz"];
  const measured = Object.entries(cells).filter(
    ([name]) => name !== "1-flyout-yalniz",
  );
  const withCols = measured
    .map(([, cell]) => cell)
    .reduce(
      (worst, cell) =>
        !worst || cell.rowToCard > worst.rowToCard ? cell : worst,
      null,
    );
  const bad = [];
  if (!alone) bad.push("the flyout alone was not measured");
  if (!withCols) bad.push("the flyout with a column open was not measured");
  if (withCols) {
    const gap = withCols.rowToCard;
    note(
      `worst: flyout ${withCols.card?.height} px · columns ${withCols.cols?.height} px · below the last row ${gap} px`,
    );
    for (const [name, cell] of measured)
      note(
        `  ${name}: flyout ${cell.card?.height} · columns ${cell.cols?.height} · below the last row ${cell.rowToCard}`,
      );
    if (!(gap <= 48))
      bad.push(
        `empty body under the last neighbour row is ${gap} px (gate: ≤ 48 px); flyout ${withCols.card?.height} px vs columns ${withCols.cols?.height} px`,
      );
    if (withCols.state !== "open")
      bad.push(`the flyout left the open state (${withCols.state})`);
  }
  if (alone && alone.rowToCard > 48)
    bad.push(`the closed row already reserves ${alone.rowToCard} px`);

  const report = { cells, failures, bad };
  await writeFile(join(dest, "probe.json"), JSON.stringify(report, null, 2));
  if (failures.length || bad.length)
    assert.fail(`Height 2.81 failed:\n  ${[...failures, ...bad].join("\n  ")}`);
  note("ok — the flyout is its own height with the columns open");
}
