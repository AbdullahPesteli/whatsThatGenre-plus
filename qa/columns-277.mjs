// 2.77 — the four live defects of the 2.74 columns, measured in headless
// Chromium against a built dist and the shell fixture:
//   (1) a neighbour row opens its column and never calls playUri
//   (2) a genre name (S3 list chip, «Tümünü aç») grows a column, never a modal
//   (3) the chain draws one decoration separator per step, no repeats
//   (4) a 300 px column: two-line names, the artist column drops the artist
//   (5) four track actions in one 2×2 grid, Play filled, «Buradan devam et» plain
//   (6) with live Spicetify's GenericModal open, Escape closes the modal and
//       leaves the columns standing
// Frames land in `dest`: at 1280 and 1440 for each defect's before/after.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const WIDTHS = [1280, 1440];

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
  const chain = q(".wtg-cols-chain");
  const seps = [...document.querySelectorAll(".wtg-crumb-sep")];
  const rings = [...document.querySelectorAll(".wtg-crumb")];
  const columns = [...document.querySelectorAll(".wtg-col[data-kind]")];
  const track = q('.wtg-col[data-kind="track"]');
  const artist = q('.wtg-col[data-kind="artist"]');
  const head = track?.querySelector(".wtg-cols-title");
  const actions = track
    ? [...track.querySelectorAll(".wtg-col-btn")].map((el) => {
        const r = rect(el);
        const style = getComputedStyle(el);
        return {
          title: el.title,
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
          background: style.backgroundColor,
          border: style.borderColor,
        };
      })
    : [];
  return {
    state: q(".wtg-shelf")?.dataset.state ?? null,
    count: columns.length,
    kinds: columns.map((el) => el.dataset.kind),
    widths: columns.map((el) => Math.round(el.getBoundingClientRect().width)),
    rings: rings.map((el) => el.textContent),
    sepCount: seps.length,
    sepHidden: seps.filter((el) => el.getAttribute("aria-hidden") === "true")
      .length,
    chainText: chain?.innerText.replace(/\s+/g, " ").trim() ?? null,
    chainAccessible: chain?.textContent.replace(/\s+/g, " ").trim() ?? null,
    modal: document.querySelectorAll(".GenericModal").length,
    head: head
      ? {
          text: head.textContent,
          height: Math.round(head.getBoundingClientRect().height),
          lineHeight: getComputedStyle(head).lineHeight,
          lines: Math.round(
            head.getBoundingClientRect().height /
              Math.max(1, parseFloat(getComputedStyle(head).lineHeight)),
          ),
          clamp: getComputedStyle(head).webkitLineClamp,
          ellipsis: getComputedStyle(head).textOverflow,
          clipped: head.scrollHeight > head.clientHeight + 1,
        }
      : null,
    artistRows: artist
      ? [...artist.querySelectorAll(".wtg-col-row")].slice(0, 5).map((el) => {
          const name = el.querySelector(".wtg-col-name");
          return {
            name: name?.textContent ?? null,
            lines: name
              ? Math.round(
                  name.getBoundingClientRect().height /
                    Math.max(1, parseFloat(getComputedStyle(name).lineHeight)),
                )
              : 0,
            sub: el.querySelector(".wtg-col-sub")?.textContent ?? null,
            rowHeight: Math.round(el.getBoundingClientRect().height),
            clipped: name ? name.scrollHeight > name.clientHeight + 1 : false,
          };
        })
      : [],
    actions,
    play: Boolean(document.querySelector(".wtg-shelf-play")),
    played: (window.qa?.columns?.played ?? []).slice(),
    colsBodyWidth: q(".wtg-cols-body")
      ? Math.round(q(".wtg-cols-body").getBoundingClientRect().width)
      : 0,
  };
}

export async function testColumns277({ send, evaluate, poll, dest, base }) {
  await mkdir(dest, { recursive: true });
  const failures = [];
  const cells = {};
  const note = (message) => console.log(`[columns-277] ${message}`);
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
  /** A poll with room for a slow first render (the family lookup lands late). */
  const wait = (fn, ms = 20000) => poll(fn, ms);
  const frame = async () => {
    note("frame");
    return evaluate(
      `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`,
    );
  };
  const size = (width) =>
    send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
  const click = async (selector) => {
    const done = await evaluate(
      `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`,
    );
    await frame();
    return done;
  };
  const esc = async () => {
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
    await frame();
  };
  const go = async (mode, level) => {
    await send("Page.navigate", {
      url: `${base}/?${new URLSearchParams({
        mode,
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
    ).catch(async (error) => {
      const dump = await evaluate(
        `({ href: location.href, errs: window.__errs, errors: (window.qa?.errors ?? []).slice(0, 6), shelf: !!document.querySelector('.wtg-shelf'), wtg: document.querySelectorAll('[class*="wtg-"]').length, item: Spicetify.Player?.data?.item?.uri ?? null, body: document.body.innerHTML.length })`,
      );
      throw new Error(`${error.message}: ${JSON.stringify(dump)}`);
    });
    await frame();
  };
  /** Run one defect's checks; a failure is recorded, never thrown mid-run. */
  const stage = async (name, run) => {
    const quick = (process.env.WTG_QA_277_QUICK ?? "")
      .split(",")
      .filter(Boolean);
    if (quick.length && !quick.some((prefix) => name.startsWith(prefix)))
      return;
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
      addEventListener('error', (e) => window.__errs.push(['error', e.message, (e.filename || '') + ':' + e.lineno]));
      addEventListener('unhandledrejection', (e) => window.__errs.push(['rejection', String((e.reason && e.reason.stack) || e.reason)]));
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

  // ── 1. a neighbour row's body opens the column and never plays ─────────────
  for (const width of WIDTHS) {
    await stage(`1-komsu-satiri-${width}`, async () => {
      await size(width);
      await go("pointer-family-chips-six", "open");
      await wait(() =>
        evaluate(
          `document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row[title]').length >= 4`,
        ),
      ).catch(async (error) => {
        const dump = await evaluate(
          `({ rows: document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row').length, titled: document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row[title]').length, sk: document.querySelectorAll('.wtg-shelf-sk').length, none: document.querySelector('.wtg-shelf-none')?.textContent ?? null, errs: window.__errs, state: document.querySelector('.wtg-shelf')?.dataset.state ?? null, body: document.body.innerHTML.length })`,
        );
        throw new Error(`${error.message}: ${JSON.stringify(dump)}`);
      });
      await evaluate(`qa.columns.played.length = 0; true`);
      const hasPlay = await evaluate(
        `Boolean(document.querySelector('.wtg-shelf-nbrs .wtg-shelf-row .wtg-shelf-play'))`,
      );
      const opened = await click(".wtg-shelf-nbrs .wtg-shelf-row");
      assert.ok(opened, "the neighbour row is clickable");
      await wait(
        () =>
          evaluate(
            `document.querySelectorAll('.wtg-col[data-kind="track"]').length === 1`,
          ),
        8000,
      );
      // A playUri call changes the seed and fires songchange; give the host
      // time to answer the way the live client did (5 s in the report).
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await frame();
      const cell = await evaluate(`(${measure})()`);
      // The frame lands before the assertions: a base run must still leave its
      // before-picture behind.
      await shot(`1-komsu-satiri-${width}`);
      assert.equal(hasPlay, true, "the row carries its own ▶ play control");
      assert.deepEqual(
        cell.played,
        [],
        `a row click played ${JSON.stringify(cell.played)}`,
      );
      assert.equal(cell.count, 1, "the track column opened");
      assert.equal(cell.widths[0], 300, "the column is still 300 px on screen");
      assert.ok(
        cell.colsBodyWidth >= 300,
        `the column is still on screen (${cell.colsBodyWidth} px)`,
      );
      await shot(`1-komsu-satiri-${width}`);
      return cell;
    });
  }

  // ── 3. the chain: one separator per step, decoration only ─────────────────
  await stage("3-zincir", async () => {
    const cell = await evaluate(`(${measure})()`);
    assert.equal(
      cell.sepCount,
      Math.max(0, cell.rings.length - 1),
      `separators ${cell.sepCount} for ${cell.rings.length} rings`,
    );
    assert.equal(
      cell.sepHidden,
      cell.sepCount,
      "every separator is aria-hidden",
    );
    assert.doesNotMatch(
      cell.chainText ?? "",
      /›\s*›/,
      `consecutive separators in «${cell.chainText}»`,
    );
    // A reader never hears the glyph: each separator is decoration, and the
    // rings themselves carry the names.
    assert.ok(cell.rings.every(Boolean), "each ring still names its level");
    await shot("3-zincir");
    return cell;
  });

  // ── 4 + 5. the artist column and the track column's own geometry ──────────
  await stage("4-sanatci-sutunu", async () => {
    await size(1440);
    await go("pointer-family-chips-six", "open");
    await wait(() =>
      evaluate(
        `document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row[title]').length >= 4`,
      ),
    );
    await click(".wtg-shelf-nbrs .wtg-shelf-row");
    await wait(
      () =>
        evaluate(
          `!!document.querySelector('.wtg-col[data-kind="track"] .wtg-col-link')`,
        ),
      8000,
    );
    const cell = await evaluate(`(${measure})()`);
    // The frame lands before the assertions: a base run must still leave its
    // before-picture behind.
    await shot("4-sanatci-sutunu");
    assert.equal(
      cell.head?.clamp,
      "2",
      "the track column title clamps at 2 lines",
    );
    assert.ok(
      cell.head?.lines >= 2,
      `the long title uses two lines (${cell.head?.lines}, ${cell.head?.height} px)`,
    );
    assert.equal(
      cell.head?.ellipsis !== "ellipsis",
      true,
      "no single-line dash",
    );
    await click('.wtg-col[data-kind="track"] .wtg-col-link');
    await wait(() =>
      evaluate(
        `document.querySelectorAll('.wtg-col[data-kind="artist"] .wtg-col-person').length === 4`,
      ),
    );
    await frame();
    const artist = await evaluate(`(${measure})()`);
    assert.ok(artist.artistRows.length >= 5, "five top tracks are drawn");
    for (const row of artist.artistRows) {
      assert.equal(row.sub, null, `top track «${row.name}» repeats the artist`);
      assert.ok(row.lines <= 2, `«${row.name}» draws ${row.lines} lines`);
      assert.ok(row.rowHeight >= 28, `row height ${row.rowHeight}`);
    }
    return artist;
  });

  await stage("5-parca-eylemleri", async () => {
    const cell = await evaluate(`(${measure})()`);
    await shot("5-parca-eylemleri");
    assert.equal(
      cell.actions.length,
      4,
      `four actions (${cell.actions.map((a) => a.title)})`,
    );
    const rows = new Set(cell.actions.map((a) => a.top));
    assert.equal(rows.size, 2, `the actions sit in two rows (${[...rows]})`);
    const perRow = [...rows].map(
      (top) => cell.actions.filter((a) => a.top === top).length,
    );
    assert.deepEqual(perRow.sort(), [2, 2], `2×2 grid, got ${perRow}`);
    const widths = new Set(cell.actions.map((a) => a.width));
    assert.equal(widths.size, 1, `equal widths, got ${[...widths]}`);
    const play = cell.actions.find((a) => a.title === "Çal");
    const resume = cell.actions.find((a) => a.title === "Buradan devam et");
    assert.notEqual(play.background, "rgba(0, 0, 0, 0)", "Play is filled");
    assert.equal(
      resume.background,
      "rgba(0, 0, 0, 0)",
      "«Buradan devam et» is not an accent button",
    );
    assert.equal(
      resume.border,
      "rgba(255, 255, 255, 0.12)",
      "it keeps the neutral border",
    );
    return cell;
  });

  // ── 2. a genre name grows a column, never a modal ─────────────────────────
  for (const width of [1280, 1440]) {
    await stage(`2-tur-cipi-${width}`, async () => {
      await size(width);
      await go("pointer-family-chips-six", "deep");
      await wait(() =>
        evaluate(`document.querySelectorAll('.wtg-shelf-g').length >= 2`),
      );
      const before = await evaluate(
        `document.querySelectorAll('.GenericModal, generic-modal').length`,
      );
      const name = await evaluate(
        `document.querySelector('.wtg-shelf-g .wtg-shelf-g-name')?.textContent ?? null`,
      );
      await click(".wtg-shelf-g");
      await wait(
        () =>
          evaluate(`!!document.querySelector('.wtg-col[data-kind="genre"]')`),
        8000,
      );
      const afterChip = await evaluate(`(${measure})()`);
      assert.equal(before, 0, "no modal before the chip click");
      assert.equal(afterChip.modal, 0, "the S3 chip opens no modal");
      assert.deepEqual(afterChip.kinds, ["genre"], "exactly the genre column");
      assert.equal(afterChip.rings.at(-1), name, "the ring names the genre");
      await shot(`2-tur-cipi-${width}`);
      // «Tümünü aç» follows the same rule.
      await evaluate(`document.querySelector('.wtg-cols-back')?.click()`);
      await frame();
      await click(".wtg-shelf-more");
      await wait(
        () =>
          evaluate(
            `document.querySelectorAll('.wtg-col[data-kind="genre"]').length === 1`,
          ),
        8000,
      );
      const afterFoot = await evaluate(`(${measure})()`);
      assert.equal(afterFoot.modal, 0, "«Tümünü aç» opens no modal");
      assert.deepEqual(
        afterFoot.kinds,
        ["genre"],
        "the footer grows the column",
      );
      await shot(`2-tumunu-ac-${width}`);
      return { chip: afterChip, foot: afterFoot };
    });
  }

  // ── 6. Escape with live Spicetify's GenericModal open ─────────────────────
  await stage("6-esc-modal", async () => {
    await size(1440);
    await go("pointer-family-chips-six", "deep");
    await wait(() =>
      evaluate(`document.querySelectorAll('.wtg-shelf-g').length >= 2`),
    );
    await click(".wtg-shelf-g");
    await wait(
      () => evaluate(`!!document.querySelector('.wtg-col[data-kind="genre"]')`),
      8000,
    );
    // The card comes from the genre column's own «Tür kartı →» action.
    const opened = await evaluate(
      `(() => { const b = [...document.querySelectorAll('.wtg-col-btn')].find((el) => el.title === 'Tür kartı'); if (!b) return false; b.click(); return true; })()`,
    );
    assert.ok(opened, "the genre column offers «Tür kartı»");
    await wait(
      () =>
        evaluate(
          `document.querySelectorAll('generic-modal .GenericModal').length === 1`,
        ),
      8000,
    );
    const beforeEsc = await evaluate(`(${measure})()`);
    // Focus stays in the column, exactly the live path: the user clicked a
    // column action, then pressed Escape.
    await evaluate(
      `document.querySelector('.wtg-col .wtg-col-btn')?.focus(); true`,
    );
    await esc();
    await wait(
      () => evaluate(`document.querySelectorAll('generic-modal').length === 0`),
      4000,
    );
    const afterEsc = await evaluate(`(${measure})()`);
    assert.equal(beforeEsc.modal, 1, "the card is open before Escape");
    assert.equal(afterEsc.modal, 0, "Escape closed the card");
    assert.equal(afterEsc.count, beforeEsc.count, "the columns stay");
    assert.equal(afterEsc.state, "deep", "the shelf keeps its level");
    await shot("6-esc-modal");
    return { beforeEsc, afterEsc };
  });

  await writeFile(
    join(dest, "rects.json"),
    JSON.stringify(
      { measuredAt: new Date().toISOString(), dest, failures, cells },
      null,
      2,
    ) + "\n",
  );
  assert.deepEqual(
    failures,
    [],
    `2.77 column defects:\n${failures.join("\n")}`,
  );
  console.log(
    `Columns 2.77: 6 defects measured at ${WIDTHS.join("/")} px; ` +
      `row click plays 0, genre names open 0 modals, Escape closes the card`,
  );
  return { cells };
}
