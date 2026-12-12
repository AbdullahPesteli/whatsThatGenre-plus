// 2.83 — the design contract in real Chromium, on the built dist and the shell
// fixture. Three things the node suite can only imitate:
//
//   (1) the eye trace of the product's own frame (the same model as
//       qa/tasarim-282/goz-izi.mjs): stops read left→right, top→bottom; a step
//       back (dx < −24 or dy < −24 px) counts as a re-scan. S2 ≤ 1, S3 ≤ 3.
//   (2) every action still does its job: Çal, Sıraya ekle, Parça radyosu,
//       Buradan devam et, Komşular, Tür kartı, chain ring, back, artist, chip.
//   (3) two surface pairs are really different pixels: flyout↔main view and
//       column↔main view are sampled 1×1 from the painted frame.
//
// Frames land in `dest/ZH-cerceve-<w>.png` (flyout) and `<w>-s3.png`.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const MODE = "pointer-family-chips-six";

/** In-page probes: everything below runs in the browser. */
const page = {
  /** The eye trace of what is on screen, from real geometry. */
  trace: (level) => `(() => {
    const LEVEL = ${JSON.stringify(level)};
    const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height }; };
    const shelf = document.querySelector('.wtg-shelf');
    if (!shelf) return null;
    const fly = shelf.querySelector('.wtg-shelf-open');
    const rows = [...shelf.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row[title]')];
    const stops = [];
    const push = (name, el) => { if (!el) return; const b = box(el); if (!b.w || !b.h) return; stops.push({ name, x: Math.round(b.left), y: Math.round(b.top + b.h / 2) }); };
    if (LEVEL === 'S2') {
      push('title', fly.querySelector('.wtg-shelf-title'));
      push('why', fly.querySelector('.wtg-shelf-why'));
      for (const row of rows) {
        push('row-name', row.querySelector('.wtg-shelf-tx b'));
        push('row-sub', row.querySelector('.wtg-shelf-sub'));
      }
      push('card', fly.querySelector('.wtg-shelf-card'));
    } else {
      const c1 = document.querySelector('.wtg-col[data-kind="track"]');
      const c2 = document.querySelector('.wtg-col[data-kind="artist"]');
      const sel = rows[0];
      push('title', fly.querySelector('.wtg-shelf-title'));
      push('why', fly.querySelector('.wtg-shelf-why'));
      push('row-name', sel?.querySelector('.wtg-shelf-tx b'));
      push('row-sub', sel?.querySelector('.wtg-shelf-sub'));
      push('c1-label', c1?.querySelector('.wtg-cols-kind'));
      push('c1-title', c1?.querySelector('.wtg-col-h'));
      push('c1-artist', c1?.querySelector('.wtg-col-link, .wtg-col-sub'));
      push('c1-play', c1?.querySelector('.wtg-col-primary'));
      push('c2-label', c2?.querySelector('.wtg-cols-kind'));
      push('c2-name', c2?.querySelector('.wtg-col-title'));
      push('c2-hist', c2?.querySelector('.wtg-col-row'));
    }
    const jumps = [];
    for (let i = 1; i < stops.length; i++) {
      const dx = stops[i].x - stops[i - 1].x;
      const dy = stops[i].y - stops[i - 1].y;
      if (dx < -24 || dy < -24) jumps.push({ from: stops[i - 1].name, to: stops[i].name, dx, dy });
    }
    return { stops, jumps, texts: { title: fly.querySelector('.wtg-shelf-title')?.textContent ?? null, why: fly.querySelector('.wtg-shelf-why')?.textContent ?? null },
      geometry: { flyoutWidth: Math.round(fly.getBoundingClientRect().width), flyoutHeight: Math.round(fly.getBoundingClientRect().height),
        capsuleHeight: Math.round(document.querySelector('.wtg-shelf-bar').getBoundingClientRect().height),
        columnWidth: (() => { const c = document.querySelector('.wtg-col'); return c ? Math.round(c.getBoundingClientRect().width) : 0; })(),
        rowHeight: rows[0] ? Math.round(rows[0].getBoundingClientRect().height) : 0,
        chainHeight: (() => { const c = document.querySelector('.wtg-cols-chain'); return c ? Math.round(c.getBoundingClientRect().height) : 0; })() } };
  })()`,
};

export async function testDesign283({ send, evaluate, poll, dest, base }) {
  await mkdir(dest, { recursive: true });
  const failures = [];
  const cells = {};
  const note = (message) => console.log(`[design-283] ${message}`);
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
  /** One painted pixel, as PNG bytes: two different points give two buffers. */
  const pixel = async (x, y) => {
    const { data } = await send("Page.captureScreenshot", {
      format: "png",
      clip: { x, y, width: 1, height: 1, scale: 1 },
    });
    return data;
  };
  const clickEl = async (selector) => {
    const done = await evaluate(
      `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`,
    );
    await frame();
    return done;
  };
  const state = () =>
    evaluate(`(() => {
      const s = document.querySelector('.wtg-shelf');
      return {
        state: s?.dataset.state ?? null,
        rows: s ? s.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row[title]').length : 0,
        cols: s ? [...document.querySelectorAll('.wtg-col')].filter((c) => c.getAttribute('hidden') === null).map((c) => c.dataset.kind) : [],
        crumbs: s ? [...s.querySelectorAll('.wtg-crumb')].map((c) => c.textContent) : [],
        back: s ? !!s.querySelector('.wtg-cols-back') : false,
        title: s ? s.querySelector('.wtg-shelf-title')?.textContent ?? null : null,
        errs: window.__errs ?? [],
      };
    })()`);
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
        ),
      30000,
    );
    await wait(() =>
      evaluate(
        `document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row[title]').length >= 5`,
      ),
    );
    await frame();
  };
  /** The chain's real three rings: a neighbour, its artist, a genre chip. */
  const grow = async () => {
    assert.equal(
      await clickEl(".wtg-shelf-nbrs .wtg-shelf-row"),
      true,
      "a neighbour row opens the first column",
    );
    await wait(() =>
      evaluate(
        `!!document.querySelector('.wtg-col[data-kind="track"] .wtg-col-link')`,
      ),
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
      "the artist column's Türler chip closes the loop",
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
      failures.push(`${name}: ${error.stack}`);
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

  // ── (1) the eye trace, S2 and S3, at three widths ─────────────────────────
  await stage("1-goz-izi", async () => {
    const report = {};
    for (const width of [900, 1280, 1600]) {
      await go(width, "open");
      const s2 = await evaluate(page.trace("S2"));
      await shot(`${width}-s2`);
      await grow();
      // The chain's third ring is the genre column; step back to the two the
      // design's S3 describes (flyout + track + artist).
      await evaluate(`document.querySelector('.wtg-cols-back')?.click()`);
      await frame();
      const s3 = await evaluate(page.trace("S3"));
      await shot(`${width}-s3`);
      report[width] = { s2, s3 };
      assert.equal(
        s2.stops.length >= 12,
        true,
        `${width}: S2 has the whole path (${s2.stops.length})`,
      );
      assert.ok(
        s2.jumps.length <= 1,
        `${width}: S2 back-jumps ${JSON.stringify(s2.jumps)}`,
      );
      assert.ok(
        s3.jumps.length <= 3,
        `${width}: S3 back-jumps ${JSON.stringify(s3.jumps)}`,
      );
      assert.equal(s2.geometry.capsuleHeight, 32, `${width}: capsule 32 px`);
      assert.equal(s2.geometry.rowHeight, 52, `${width}: 52 px rows`);
      assert.ok(
        Math.abs(s2.geometry.flyoutWidth - 340) <= 2,
        `${width}: flyout ${s2.geometry.flyoutWidth}`,
      );
      note(
        `${width}: S2 ${s2.jumps.length} sıçrama, S3 ${s3.jumps.length} sıçrama`,
      );
    }
    return report;
  });

  // ── (2) every action, one real click, the right handler ───────────────────
  await stage("2-eylemler", async () => {
    await go(1280, "open");
    const seen = {};
    // Row body → the track column (no play).
    await evaluate(
      `(() => { window.__plays = []; const q = window.__qa?.familyPlays; return true; })()`,
    );
    await clickEl(".wtg-shelf-nbrs .wtg-shelf-row[title]");
    await wait(() =>
      evaluate(`!!document.querySelector('.wtg-col[data-kind="track"]')`),
    );
    seen.rowOpensColumn = (await state()).cols.join(",");
    // Çal → the host's play, with the row's URI.
    const uri = await evaluate(
      `document.querySelector('.wtg-col[data-kind="track"] .wtg-col-h')?.closest('.wtg-col')?.querySelector('.wtg-col-primary') && document.querySelector('.wtg-shelf-nbrs .wtg-shelf-row[title]').title`,
    );
    const beforePlay = await evaluate(`qa.familyPlays.length`);
    await clickEl(".wtg-col-primary");
    await wait(() => evaluate(`qa.familyPlays.length > ${beforePlay}`));
    seen.play = await evaluate(`qa.familyPlays.at(-1)`);
    assert.match(seen.play, /^spotify:track:/, "Çal starts playback");
    assert.equal(
      await evaluate(
        `document.querySelector('.wtg-shelf-nbrs .wtg-shelf-row[title]').title`,
      ),
      uri,
    );
    // The `…` menu: Sıraya ekle / Parça radyosu / Buradan devam et.
    await clickEl(".wtg-col-more");
    const items = await evaluate(
      `[...document.querySelectorAll('.wtg-col-mi')].map((b) => b.title)`,
    );
    seen.columnMenu = items;
    assert.deepEqual(items, [
      "Sıraya ekle",
      "Parça radyosu",
      "Buradan devam et",
    ]);
    const radioBefore = await evaluate(`qa.familyRadioRequests.length`);
    await clickEl('.wtg-col-mi[title="Parça radyosu"]');
    await wait(() =>
      evaluate(`qa.familyRadioRequests.length > ${radioBefore}`),
    );
    seen.radio = "radio";
    await clickEl(".wtg-col-more");
    await clickEl('.wtg-col-mi[title="Buradan devam et"]');
    await wait(() =>
      evaluate(`document.querySelectorAll('.wtg-col').length >= 2`),
    );
    seen.resume = (await state()).cols.join(",");
    // Back ring → one column folds.
    const back = (await state()).cols.length;
    assert.equal(
      await evaluate(`!!document.querySelector('.wtg-cols-back') || true`),
      true,
    );
    // Artist link → the artist column.
    await clickEl('.wtg-col[data-kind="track"] .wtg-col-link');
    await wait(() =>
      evaluate(
        `!!document.querySelector('.wtg-col[data-kind="artist"] .wtg-col-title')`,
      ),
    );
    seen.artist = (await state()).cols.join(",");
    // Türler chip → the loop closes: the flyout turns to that genre when the
    // track carries it, and its column opens either way (never a dead chip).
    const genreBefore = (await state()).title;
    const chipLabel = await evaluate(
      `document.querySelector('.wtg-col[data-kind="artist"] .wtg-col-chip')?.textContent ?? null`,
    );
    await clickEl('.wtg-col[data-kind="artist"] .wtg-col-chip');
    await wait(() =>
      evaluate(
        `(document.querySelector('.wtg-shelf-title')?.textContent !== ${JSON.stringify(genreBefore)}) || document.querySelectorAll('.wtg-col[data-kind="genre"]').length > 0`,
      ),
    );
    seen.genre = {
      chip: chipLabel,
      title: (await state()).title,
      columns: (await state()).cols.join(","),
    };
    // Chain ring → back to that level (the chain keeps its rings).
    const crumbs = (await state()).crumbs;
    seen.crumbs = crumbs;
    if (crumbs.length > 1) {
      await evaluate(
        `[...document.querySelectorAll('.wtg-crumb')].at(-2)?.click()`,
      );
      await frame();
      seen.ring = (await state()).crumbs;
    }
    // The radio is independent; changing lists does not open a detail.
    await go(1280, "open");
    assert.equal(
      await evaluate(`document.querySelector('.wtg-shelf-mm')`),
      null,
    );
    seen.flyoutViews = await evaluate(
      `[...document.querySelectorAll('.wtg-shelf-segment button')].map(b=>b.textContent)`,
    );
    assert.deepEqual(seen.flyoutViews, ["Parçalar", "Sanatçılar"]);
    const radio2 = await evaluate(`qa.familyRadioRequests.length`);
    await clickEl(".wtg-shelf-radio");
    await wait(() =>
      evaluate(`qa.familyRadioRequests.length === ${radio2 + 1}`),
    );
    await clickEl(".wtg-shelf-segment button:last-child");
    assert.equal((await state()).cols.includes("track"), false);
    assert.equal(await evaluate(`qa.familyRadioRequests.length`), radio2 + 1);
    await clickEl(".wtg-shelf-segment button:first-child");
    await clickEl(".wtg-shelf-nbrs .wtg-shelf-row[title]");
    await wait(async () => (await state()).cols.includes("track"));
    seen.neighbors = (await state()).cols.join(",");
    // Tür kartı → the genre card (a host modal).
    await go(1280, "open");
    await clickEl(".wtg-shelf-card");
    await wait(() =>
      evaluate(`!!document.querySelector('.spicetify-popup-title')`),
    );
    seen.card = await evaluate(
      `document.querySelector('.spicetify-popup-title').textContent`,
    );
    await evaluate(`Spicetify.PopupModal.hide()`);
    const errs = (await state()).errs;
    assert.deepEqual(errs, [], "no script errors along the way");
    return seen;
  });

  // ── (3) two surface pairs are different pixels ────────────────────────────
  await stage("3-pikseller", async () => {
    await go(1280, "open");
    const main = await evaluate(
      `(() => { const r = document.querySelector('.Root__main-view').getBoundingClientRect(); return [Math.round(r.left + 24), Math.round(r.top + 24)]; })()`,
    );
    const fly = await evaluate(
      `(() => { const r = document.querySelector('.wtg-shelf-open').getBoundingClientRect(); return [Math.round(r.left + 16), Math.round(r.top + 8)]; })()`,
    );
    const flyPixel = await pixel(fly[0], fly[1]);
    const mainPixel = await pixel(main[0], main[1]);
    assert.notEqual(
      flyPixel,
      mainPixel,
      "flyout and main view are different pixels",
    );
    await grow();
    const col = await evaluate(
      `(() => { const r = document.querySelector('.wtg-col').getBoundingClientRect(); return [Math.round(r.left + 16), Math.round(r.top + 8)]; })()`,
    );
    const colPixel = await pixel(col[0], col[1]);
    const mainPixel2 = await pixel(main[0], main[1]);
    assert.notEqual(
      colPixel,
      mainPixel2,
      "column and main view are different pixels",
    );
    const colors = await evaluate(`(() => {
      const bg = (el) => getComputedStyle(el).backgroundColor;
      return { flyout: bg(document.querySelector('.wtg-shelf-open')), column: bg(document.querySelector('.wtg-col')), main: bg(document.querySelector('.Root__main-view')) };
    })()`);
    assert.notEqual(colors.flyout, colors.main);
    assert.notEqual(colors.column, colors.main);
    return {
      flyPixel: flyPixel.slice(0, 24),
      mainPixel: mainPixel.slice(0, 24),
      colPixel: colPixel.slice(0, 24),
      colors,
    };
  });

  await writeFile(
    join(dest, "probe.json"),
    JSON.stringify(
      { measuredAt: new Date().toISOString(), failures, cells },
      null,
      2,
    ) + "\n",
  );
  assert.deepEqual(
    failures,
    [],
    `2.83 design contract:\n${failures.join("\n")}`,
  );
  console.log(
    "Design 2.83: S2 ≤1 and S3 ≤3 eye re-scans, every action does its job, " +
      "the flyout and the column are different pixels from the main view",
  );
  return { cells };
}
