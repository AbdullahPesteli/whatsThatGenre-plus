// 2.82 — the interaction contract in real Chromium, on the built dist and the
// shell fixture. Real pointer (`Input.dispatchMouseEvent`), real key presses,
// real geometry — the three things the node suite can only imitate:
//
//   (1) a press on the main header folds the flyout to the capsule; `Açık tut`
//       keeps it; a drag keeps it; a host context menu closes first
//   (2) a window blur changes nothing
//   (3) Escape steps the chain back, then the flyout; a host modal keeps it
//   (4) 700/900/1280/1600 px stand 1/2/3/3 surfaces, no horizontal overflow,
//       a resize keeps the chain, a narrow column is 280 px
//   (5) the open paints from the last model inside the frame budget
//   (6) closing and reopening the same track returns the same chain
//
// Frames land in `dest` for the widths a human judges: 700, 1280, 1600.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const MODE = "pointer-family-chips-six";

/** In-page probes: everything below runs in the browser. */
const page = {
  /** What is on screen, by geometry — not by class bookkeeping. */
  surfaces: `(() => {
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const root = document.querySelector('.wtg-shelf');
    const flyout = box(document.querySelector('.wtg-shelf-open, .wtg-shelf-deep'));
    const cols = [...document.querySelectorAll('.wtg-col')]
      .map((el) => ({ kind: el.dataset.kind, hidden: el.getAttribute('hidden') !== null, box: box(el) }))
      .filter((col) => !col.hidden && col.box.width > 0);
    return {
      state: root?.dataset.state ?? null,
      pinned: root?.dataset.pinned ?? null,
      cut: root?.dataset.cut ?? null,
      narrow: document.querySelector('.wtg-shelf-cols')?.dataset.narrow ?? null,
      flyout: flyout && flyout.width > 0 ? flyout : null,
      cols,
      total: document.querySelectorAll('.wtg-col').length,
      all: [...document.querySelectorAll('.wtg-col')].map((el) => ({
        kind: el.dataset.kind,
        hidden: el.getAttribute('hidden'),
        folded: el.dataset.folded,
        width: Math.round(el.getBoundingClientRect().width),
      })),
      mainWidth: Math.round(document.querySelector('.Root__main-view')?.getBoundingClientRect().width ?? 0),
      navWidth: Math.round(document.querySelector('.Root__nav-bar')?.getBoundingClientRect().width ?? 0),
      crumbs: [...document.querySelectorAll('.wtg-crumb')].map((el) => el.textContent),
      back: !!document.querySelector('.wtg-cols-back'),
      capsule: box(document.querySelector('.wtg-shelf-bar')),
      root: box(root),
      panelChildren: document.querySelector('.wtg-shelf-panel')?.children.length ?? 0,
      rows: document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row[title]').length,
      viewport: window.innerWidth,
      overflow: Math.max(0, Math.round(document.documentElement.scrollWidth - window.innerWidth)),
      errs: window.__errs ?? [],
    };
  })()`,
};

export async function testInteraction282({ send, evaluate, poll, dest, base }) {
  await mkdir(dest, { recursive: true });
  const failures = [];
  const cells = {};
  const note = (message) => console.log(`[interaction-282] ${message}`);
  const frame = () =>
    evaluate(
      `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`,
    );
  const wait = (fn, ms = 20000) => poll(fn, ms);
  const shot = async (name) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await frame();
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
  const clickEl = async (selector) => {
    const done = await evaluate(
      `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`,
    );
    await frame();
    return done;
  };
  /** A real pointer press and release at one point — exactly what a user does. */
  const press = async (x, y, { drag = 0 } = {}) => {
    await send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      button: "left",
      buttons: 1,
      clickCount: 1,
      x,
      y,
    });
    if (drag) {
      await send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        button: "left",
        buttons: 1,
        x: x + drag,
        y,
      });
    }
    await send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      button: "left",
      buttons: 0,
      clickCount: 1,
      x: x + drag,
      y,
    });
    await frame();
  };
  const esc = async () => {
    for (const type of ["keyDown", "keyUp"])
      await send("Input.dispatchKeyEvent", {
        type,
        key: "Escape",
        code: "Escape",
        windowsVirtualKeyCode: 27,
        nativeVirtualKeyCode: 27,
      });
    await frame();
  };
  /**
   * A click in the main view: the first point of the page's own surface that
   * is really outside the overlay (the panel is tall, so a fixed y would land
   * on it).
   */
  const outsidePoint = async () =>
    evaluate(`(() => {
      const root = document.querySelector('.wtg-shelf');
      const inside = (el) => !el || el === root || root.contains(el);
      for (let y = 24; y < window.innerHeight - 24; y += 24) {
        for (let x = 24; x < window.innerWidth - 24; x += 32) {
          if (!inside(document.elementFromPoint(x, y))) return { x, y };
        }
      }
      return null;
    })()`);
  const state = () => evaluate(page.surfaces);
  const go = async (width, level = "open") => {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await send("Page.navigate", {
      url: `${base}/?${new URLSearchParams({
        mode: MODE,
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
        `({ href: location.href, errs: window.__errs, shelf: !!document.querySelector('.wtg-shelf') })`,
      );
      throw new Error(`${error.message}: ${JSON.stringify(dump)}`);
    });
    await wait(() =>
      evaluate(
        `document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row[title]').length >= 4`,
      ),
    );
    await frame();
  };
  /** Three rings: a neighbour, its artist, that artist's first genre. */
  const grow = async () => {
    assert.equal(
      await clickEl(".wtg-shelf-nbrs .wtg-shelf-row"),
      true,
      "a neighbour row opens the first column",
    );
    await wait(() =>
      evaluate(`!!document.querySelector('.wtg-col[data-kind="track"]')`),
    );
    assert.equal(
      await clickEl('.wtg-col[data-kind="track"] .wtg-col-link'),
      true,
      "the track column opens its artist",
    );
    await wait(() =>
      evaluate(
        `!!document.querySelector('.wtg-col[data-kind="artist"] .wtg-col-chip')`,
      ),
    );
    assert.equal(
      await clickEl('.wtg-col[data-kind="artist"] .wtg-col-chip'),
      true,
      "the artist column opens a genre",
    );
    await wait(() =>
      evaluate(`document.querySelectorAll('.wtg-col').length === 3`),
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
      addEventListener('unhandledrejection', (e) => window.__errs.push(['rejection', String((e.reason && e.reason.message) || e.reason)]));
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

  // ── (1) a press outside folds the surfaces; the capsule stays ─────────────
  await stage("1-disari-tik", async () => {
    await go(1280);
    await grow();
    const before = await state();
    const { x, y } = await outsidePoint();
    const at = await evaluate(
      `(() => { const el = document.elementFromPoint(${x}, ${y}); return el ? (el.className || el.tagName) : null; })()`,
    );
    await press(x, y);
    await frame();
    const after = await state();
    await shot("1a-disari-tik-sonrasi");
    const cell = { point: { x, y, at }, before, after };
    cells["1-disari-tik"] = cell;
    assert.equal(before.state, "open");
    assert.equal(before.total, 3, "three rings stand");
    assert.ok(before.capsule.width > 0, "the capsule is drawn");
    assert.equal(
      after.state,
      "collapsed",
      `a real click in the main view folds it (at ${at})`,
    );
    assert.equal(after.panelChildren, 0, "the panel is empty");
    assert.ok(after.capsule.width > 0, "the capsule stays on the bar");
    // The same track reopens with the chain it had (rule 6, measured here).
    await clickEl(".wtg-shelf-toggle");
    await frame();
    const reopened = await state();
    assert.equal(reopened.state, "open");
    assert.deepEqual(
      reopened.crumbs,
      before.crumbs,
      "the chain came back with the flyout",
    );
    return { ...cell, reopened };
  });

  await stage("2-pinli", async () => {
    await go(1280);
    await grow();
    await clickEl(".wtg-shelf-pin");
    await frame();
    const { x, y } = await outsidePoint();
    await press(x, y);
    await frame();
    const after = await state();
    await shot("2-pinli-disari-tik");
    assert.equal(after.pinned, "true", "`Açık tut` is pressed");
    assert.equal(
      after.state,
      "open",
      "a pinned shelf never folds on an outside click",
    );
    assert.equal(after.total, 3, "and the chain is untouched");
    return { after };
  });

  await stage("3-surukleme", async () => {
    await go(1280);
    await grow();
    const { x, y } = await outsidePoint();
    // A scrollbar pull / a text selection: down, move 160 px, up.
    await press(x, y, { drag: 160 });
    const after = await state();
    await shot("3-surukleme");
    assert.equal(after.state, "open", "a drag is not a click");
    assert.equal(after.total, 3);
    // A right press opens a host menu; it is not a dismissal either.
    await send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      button: "right",
      buttons: 2,
      clickCount: 1,
      x,
      y,
    });
    await send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      button: "right",
      buttons: 0,
      clickCount: 1,
      x,
      y,
    });
    await frame();
    assert.equal((await state()).state, "open", "a right press never folds it");
    return { after };
  });

  await stage("4-spotify-menusu", async () => {
    await go(1280);
    await grow();
    // Spotify's own context menu: insists on closing itself on the document
    // press, exactly like the real one. The flyout must not react to the press
    // that closed it.
    await evaluate(`(() => {
      const menu = document.createElement('div');
      menu.className = 'main-contextMenu-menu';
      menu.style.cssText = 'position:fixed;left:20px;top:20px;width:180px;height:120px;background:#282828;z-index:99999';
      document.body.append(menu);
      const close = () => menu.remove();
      document.addEventListener('pointerdown', close, true);
      window.__menuClosed = () => menu.isConnected === false;
      return true;
    })()`);
    const { x, y } = await outsidePoint();
    await press(x, y);
    await frame();
    const menuGone = await evaluate(`window.__menuClosed()`);
    const after = await state();
    await shot("4-host-menusu");
    assert.equal(menuGone, true, "the host menu closed on that press");
    assert.equal(
      after.state,
      "open",
      "the flyout stayed: the menu was above it",
    );
    return { menuGone, after };
  });

  // ── (2) a blur changes nothing ────────────────────────────────────────────
  await stage("5-blur", async () => {
    await go(1280);
    await grow();
    const before = await state();
    await evaluate(
      `(window.dispatchEvent(new Event('blur')), document.dispatchEvent(new Event('visibilitychange')), true)`,
    );
    await frame();
    const after = await state();
    assert.deepEqual(
      [after.state, after.total, after.crumbs],
      [before.state, before.total, before.crumbs],
      "losing the window changed nothing",
    );
    return { before, after };
  });

  // ── (3) Escape walks the stack, one layer per press ───────────────────────
  await stage("6-esc", async () => {
    await go(1280);
    await grow();
    await esc();
    const one = await state();
    assert.deepEqual(
      [one.state, one.total],
      ["open", 2],
      "one press, one column",
    );
    await esc();
    const two = await state();
    assert.deepEqual([two.state, two.total], ["open", 1]);
    await esc();
    const three = await state();
    assert.deepEqual(
      [three.state, three.total],
      ["open", 0],
      "the last column steps back",
    );
    await esc();
    const four = await state();
    assert.deepEqual(
      [four.state, four.total],
      ["collapsed", 0],
      "the flyout folds last",
    );
    // A host modal above us owns the press.
    await clickEl(".wtg-shelf-toggle");
    await grow();
    await evaluate(`(() => {
      const modal = document.createElement('div');
      modal.className = 'GenericModal';
      modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999';
      document.body.append(modal);
      window.__modal = modal;
      return true;
    })()`);
    await esc();
    const held = await state();
    assert.deepEqual(
      [held.state, held.total],
      ["open", 3],
      "the modal keeps the press",
    );
    return { one, two, three, four, held };
  });

  // ── (4) surfaces per window width ─────────────────────────────────────────
  const widths = [700, 900, 1280, 1600];
  const counts = [];
  await stage("7-genislikler", async () => {
    const report = [];
    for (const width of widths) {
      await go(width);
      await grow();
      const cell = await state();
      const surfaces = (cell.flyout ? 1 : 0) + Math.min(cell.cols.length, 2);
      const columnWidth = Math.round(cell.cols[0].box.width);
      report.push({
        width,
        surfaces,
        cols: cell.cols.length,
        flyout: Boolean(cell.flyout),
        narrow: cell.narrow,
        columnWidth,
        overflow: cell.overflow,
        rootRight: Math.round(cell.root.right),
      });
      counts.push(surfaces);
      assert.equal(cell.errs.length, 0, `${width}: no script errors`);
      assert.ok(
        cell.root.right <= width + 1,
        `${width}: the overlay stays inside the window`,
      );
      assert.equal(cell.overflow, 0, `${width}: no horizontal overflow`);
      assert.equal(cell.cols.length + (cell.flyout ? 1 : 0) <= 3, true);
      if (width < 760) {
        assert.equal(
          cell.flyout,
          null,
          `${width}: the flyout yields its place`,
        );
        assert.equal(cell.cols.length, 1, `${width}: one column stands`);
        assert.equal(cell.back, true, `${width}: the back ring is drawn`);
        assert.equal(columnWidth, 280, `${width}: a narrow column is 280 px`);
      }
      if (width >= 1060)
        assert.equal(cell.cols.length, 2, `${width}: two columns`);
      if (width >= 760 && width < 1060) assert.equal(cell.cols.length, 1);
      if (width === 700 || width === 1280 || width === 1600)
        await shot(`7-genislik-${width}`);
    }
    assert.deepEqual(
      counts,
      [1, 2, 3, 3],
      `surfaces per width: ${JSON.stringify(report)}`,
    );
    return report;
  });

  await stage("8-resize", async () => {
    await go(1280);
    await grow();
    const before = await state();
    assert.equal(before.cols.length, 2, "two columns stand at 1280");
    assert.equal(before.total, 3, "three rings are in the chain");
    // The window is dragged narrower without a reload: the chain must stay.
    await send("Emulation.setDeviceMetricsOverride", {
      width: 700,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await evaluate(`(window.dispatchEvent(new Event('resize')), true)`);
    await frame();
    const narrow = await state();
    await shot("8-resize-700");
    assert.deepEqual(
      narrow.crumbs,
      before.crumbs.slice(-2),
      "the narrow chain keeps its last two rings (2.83)",
    );
    assert.equal(
      narrow.cols.length,
      1,
      "only the newest column stays on screen",
    );
    assert.equal(narrow.flyout, null, "the flyout yielded");
    // …and back wide: the row unfolds, the chain is the same one.
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1280,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await evaluate(`(window.dispatchEvent(new Event('resize')), true)`);
    await frame();
    const wide = await state();
    assert.deepEqual(wide.crumbs, before.crumbs);
    assert.equal(wide.cols.length, 2, "two columns are back");
    return { before, narrow, wide };
  });

  // ── (5) the open paints from the last model ───────────────────────────────
  await stage("9-ilk-boya", async () => {
    await go(1280);
    const { x, y } = await outsidePoint();
    await press(x, y);
    assert.equal((await state()).state, "collapsed");
    const measured = await evaluate(`(() => {
      const toggle = document.querySelector('.wtg-shelf-toggle');
      const panel = document.querySelector('.wtg-shelf-panel');
      const t0 = performance.now();
      toggle.click();
      const synchronous = performance.now() - t0;
      const children = panel.children.length;
      const rows = document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row[title]').length;
      return new Promise((resolve) => requestAnimationFrame(() => {
        // Painted by the first frame: the panel is already the final one, no
        // skeleton reflow and no network wait between the click and the paint.
        const firstFrame = panel.children.length;
        const firstRows = document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row[title]').length;
        requestAnimationFrame(() => resolve({
          synchronous,
          frames: performance.now() - t0,
          children,
          rows,
          firstFrame,
          firstRows,
        }));
      }));
    })()`);
    cells["9-ilk-boya"] = measured;
    assert.ok(measured.children > 0, "the panel is built inside the click");
    assert.ok(
      measured.rows >= 4,
      "the rows came from the last model, not a request",
    );
    assert.ok(
      measured.synchronous < 16,
      `the paint took ${measured.synchronous.toFixed(2)} ms`,
    );
    assert.equal(
      measured.firstFrame,
      measured.children,
      "the first frame is the final panel",
    );
    assert.equal(
      measured.firstRows,
      measured.rows,
      "no row lands after the first frame",
    );
    note(
      `açılış: senkron ${measured.synchronous.toFixed(2)} ms, iki kare ${measured.frames.toFixed(2)} ms`,
    );
    return measured;
  });

  await writeFile(
    join(dest, "probe.json"),
    JSON.stringify(
      { measuredAt: new Date().toISOString(), dest, failures, cells },
      null,
      2,
    ) + "\n",
  );
  assert.deepEqual(
    failures,
    [],
    `2.82 interaction contract:\n${failures.join("\n")}`,
  );
  console.log(
    "Interaction 2.82: outside press folds to the capsule, pin/drag/host menu hold, " +
      "blur changes nothing, Escape walks the stack, 700/900/1280/1600 stand 1/2/3/3, " +
      "the open paints inside the frame budget",
  );
  return { cells };
}
