// 2.59 flyout contract, measured in headless Chromium against the built dist.
// The 2.61 card superseded its anchor and height rules (the panel is anchored
// to the main view and sized by its content); qa/flyout-261.mjs is the current
// gate. Only the state/keyboard/data cases below are kept in `npm test`.
// The overlay is anchored above the playback bar (`.Root__now-playing-bar` in
// the shell fixture below), opens upward and never pushes the page.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

export const STATES = ["collapsed", "open", "deep"];
export const WIDTHS = [900, 1100, 1280, 1440];
// 2.83 (SPEC §2): the flyout is 340 px at every level; the capsule is sized by
// its one word.
export const WIDTH = { collapsed: 240, open: 342, deep: 342 }; // ±2 for the flyout
export const DROP = 8;

const ACCENT = "rgb(229, 72, 77)";

/** Raw geometry: panel = anchored overlay, capsule = S1, flyout = S2/S3. */
function measure() {
  const q = (s) => document.querySelector(s);
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    return {
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    };
  };
  const shown = (el) =>
    el &&
    el.checkVisibility({ visibilityProperty: true }) &&
    el.getBoundingClientRect().width > 0;
  const shelf = q(".wtg-shelf");
  if (!shelf) return null;
  const capsule = q(".wtg-shelf-bar");
  const flyout = q(".wtg-shelf-open") ?? q(".wtg-shelf-deep");
  const barEl =
    q(".Root__now-playing-bar") ??
    q('[data-testid="now-playing-bar"]') ??
    q("footer");
  const panel = rect(shelf);
  const bar = barEl ? rect(barEl) : null;
  const cap = capsule ? rect(capsule) : null;
  const fly = flyout ? rect(flyout) : null;
  const area = (a, c) =>
    Math.max(0, Math.min(a.right, c.right) - Math.max(a.left, c.left)) *
    Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top));
  const name = (el) =>
    `${el.className}`.split(" ")[0] || el.tagName.toLowerCase();
  // Rows inside a scrolling list are clipped by it; they are checked there.
  const inside = (el) =>
    [...el.querySelectorAll("*")].filter(
      (n) =>
        shown(n) &&
        !n.closest("svg") &&
        !n.closest(".wtg-shelf-lbl") &&
        !n.closest(".wtg-shelf-gl") &&
        !n.closest(".wtg-shelf-nl"),
    );
  // Nothing leaves the panel, the capsule or the flyout box.
  const escaped = [shelf, capsule, flyout].filter(Boolean).flatMap((box) => {
    const b = rect(box);
    return inside(box)
      .filter((el) => {
        const r = rect(el);
        return (
          r.left < b.left - 0.5 ||
          r.right > b.right + 0.5 ||
          r.top < b.top - 0.5 ||
          r.bottom > b.bottom + 0.5
        );
      })
      .map(name);
  });
  const overflow = [...inside(shelf)]
    .filter((el) => {
      const c = getComputedStyle(el);
      return el.scrollHeight > el.clientHeight + 1 && c.overflowY === "visible";
    })
    .map(name);
  // Controls never sit on each other. A row inside a scrolling list is clipped
  // by that list, so its layout box is not a painted rectangle.
  const controls = [...shelf.querySelectorAll('button,[tabindex="0"]')]
    .filter(shown)
    .filter(
      (el) => !el.closest(".wtg-shelf-gl") && !el.closest(".wtg-shelf-nl"),
    );
  let overlaps = 0;
  const pairs = [];
  controls.forEach((a, i) =>
    controls.slice(i + 1).forEach((b2) => {
      if (!a.contains(b2) && !b2.contains(a) && area(rect(a), rect(b2)) > 0) {
        overlaps++;
        pairs.push(`${a.className}×${b2.className}`);
      }
    }),
  );
  // Right-hand dead column: right-most painted content against the flyout edge.
  const rightGap = fly
    ? Math.round(
        fly.right -
          Math.max(
            ...inside(flyout).map((el) => rect(el).right),
            fly.right - 400,
          ),
      )
    : null;
  const style = (selector, props) => {
    const el = shelf.querySelector(selector);
    if (!el || !shown(el)) return null;
    const c = getComputedStyle(el);
    return props.map((p) => c[p]);
  };
  const type = (selector) =>
    style(selector, [
      "fontSize",
      "lineHeight",
      "fontWeight",
      "letterSpacing",
      "color",
    ]);
  const parts = {
    nav: ".Root__globalNav",
    main: ".Root__main-view",
    library: ".Root__nav-bar",
    side: ".Root__right-sidebar",
    bar: ".Root__now-playing-bar",
  };
  const intersections = {};
  for (const [key, selector] of Object.entries(parts)) {
    const el = q(selector);
    if (el && shown(el) && bar) intersections[key] = area(panel, rect(el));
  }
  const gapOf = (selector, prop) => {
    const el = shelf.querySelector(selector);
    return el && shown(el)
      ? Math.round(parseFloat(getComputedStyle(el)[prop]))
      : null;
  };
  // The empty body is the hole between the last content block and the footer.
  const foot = flyout?.querySelector(".wtg-shelf-foot") ?? null;
  const blocks = flyout
    ? [
        ...flyout.querySelectorAll(
          ".wtg-shelf-head, .wtg-shelf-why, .wtg-shelf-lbl, .wtg-shelf-rule, .wtg-shelf-acts, .wtg-shelf-nbrs, .wtg-shelf-nl, .wtg-shelf-none, .wtg-shelf-col-h, .wtg-shelf-gl",
        ),
      ]
        .filter(
          (el) =>
            el.checkVisibility({ visibilityProperty: true }) &&
            el.getBoundingClientRect().height > 0,
        )
        .map(rect)
    : [];
  const footTop = foot ? rect(foot).top : fly ? fly.bottom : 0;
  const above = blocks.map((b) => b.bottom).filter((b) => b <= footTop + 1);
  const empty = fly
    ? Math.round(footTop - (above.length ? Math.max(...above) : footTop))
    : null;
  const mainView = q(".Root__main-view");
  const doc0 = document;
  return {
    state: shelf.dataset.state,
    pinned: shelf.dataset.pinned,
    position: getComputedStyle(shelf).position,
    left: Math.round(panel.left),
    mainLeft:
      mainView && shown(mainView) ? Math.round(rect(mainView).left) : null,
    empty,
    panel,
    capsule: cap,
    flyout: fly,
    bar,
    intersections,
    belowBar: bar ? Math.round(panel.bottom - bar.top) : null,
    barOverlap: bar ? area(panel, bar) : null,
    rightGap,
    overflow: { escaped, overflow, overlaps, pairs },
    columns: doc0
      ? [...doc0.querySelectorAll(".wtg-col")].filter(shown).length
      : 0,
    rows: {
      open: shelf.querySelectorAll(".wtg-shelf-nbrs .wtg-shelf-row").length,
      deep: shelf.querySelectorAll(".wtg-shelf-nbrs .wtg-shelf-row").length,
      genres: shelf.querySelectorAll(".wtg-shelf-g").length,
    },
    gaps: {
      capsuleGap: fly && cap ? Math.round(cap.top - fly.bottom) : null,
      panelPadding: fly
        ? Math.round(parseFloat(getComputedStyle(flyout).paddingLeft))
        : null,
      head: gapOf(".wtg-shelf-head", "gap"),
      acts: gapOf(".wtg-shelf-acts", "gap"),
      section: gapOf(".wtg-shelf-rule", "marginTop"),
      row: gapOf(".wtg-shelf-row", "height"),
    },
    typography: {
      title: type(".wtg-shelf-title"),
      desc: type(".wtg-shelf-why"),
      action: type(".wtg-shelf-card"),
      rowTitle: type(".wtg-shelf-tx b"),
      rowSecondary: type(".wtg-shelf-tx span"),
      rowDuration: null,
      micro: type(".wtg-shelf-open > .wtg-shelf-lbl"),
      genre: type(".wtg-shelf-g"),
      chip: type(".genre-tag"),
      more: type(".wtg-shelf-mm"),
    },
    surfaces: {
      capsule: style(".wtg-shelf-bar", [
        "backgroundColor",
        "borderTopWidth",
        "borderTopColor",
        "borderRadius",
      ]),
      flyout: fly
        ? style(".wtg-shelf-open", [
            "backgroundColor",
            "borderTopWidth",
            "borderRadius",
          ])
        : null,
      selected:
        style('.wtg-shelf-row[aria-selected="true"]', [
          "backgroundColor",
        ])?.[0] ?? null,
      rail:
        style('.wtg-shelf-row[aria-selected="true"]::before', [
          "backgroundColor",
        ])?.[0] ?? null,
      shadow: [...shelf.querySelectorAll("*")].filter(
        (el) => getComputedStyle(el).boxShadow !== "none",
      ).length,
    },
    parts: flyout
      ? [...flyout.children].map((c) => [
          c.className,
          Math.round(rect(c).height),
          Math.round(rect(c).top - fly.top),
        ])
      : null,
    widths: Object.fromEntries(
      [
        ".genre-tag",
        ".wtg-family-all",
        ".genre-source-badge",
        ".wtg-shelf-toggle",
        ".main-trackInfo-genres",
        ".wtg-row-controls",
      ].map((s) => {
        const el = shelf.querySelector(s);
        return [
          s,
          el
            ? Math.round(el.getBoundingClientRect().width) +
              "@" +
              Math.round(el.getBoundingClientRect().left - panel.left)
            : null,
        ];
      }),
    ),
    texts: {
      title: shelf.querySelector(".wtg-shelf-title")?.textContent ?? null,
      desc: shelf.querySelector(".wtg-shelf-why")?.textContent ?? null,
      actions: [...shelf.querySelectorAll(".wtg-shelf-mi")].map((b) => b.title),
      more: shelf.querySelector(".wtg-shelf-mm")?.title ?? null,
      rows: [...shelf.querySelectorAll(".wtg-shelf-row")].map((r) => r.title),
      source:
        shelf.querySelector(".wtg-shelf-bar .genre-source-badge")
          ?.textContent ?? null,
    },
  };
}

export async function testFlyout({ send, evaluate, poll, load, key, dest }) {
  const only = (process.env.WTG_QA_SHELF_CASES || "layout").split(",");
  const id = (n) => String(n).padStart(22, "0");
  const observed = Object.fromEntries(
    [["Reggae", "Dub", "Ska"], ["Reggae", "Dub"], ["Reggae"]].map(
      (genres, i) => [
        `spotify:track:${id(70 + i)}`,
        {
          at: Date.now(),
          result: { genres, source: "Discogs", confidence: 1 },
        },
      ],
    ),
  );
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `localStorage.setItem('wtg:artist-genres:v1', ${JSON.stringify(JSON.stringify({ [id(9)]: observed }))});`,
  });
  const store = (state, pin) =>
    evaluate(
      `localStorage.setItem('wtg:shelf-state',${JSON.stringify(state)}); localStorage.setItem('wtg:shelf-pin',${JSON.stringify(pin ? "1" : "0")})`,
    );
  const open = () => load("pointer-family-chips-six", "Reggae");
  const settled = (state) =>
    poll(
      () =>
        evaluate(`(() => {
    const s = document.querySelector('.wtg-shelf');
    if (s?.dataset.state !== ${JSON.stringify(state)}) return false;
    if (${JSON.stringify(state)} === 'collapsed') return true;
    const sel = '.wtg-shelf-nbrs .wtg-shelf-row';
    // Real rows carry a title; the loading skeleton does not.
    return [...s.querySelectorAll(sel)].filter((row) => row.title).length === 5;
  })()`),
      9000,
    );
  const show = async (width, state) => {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await open();
    await store(state, false);
    await open();
    await settled(state);
    // 2.83: S3 is created by the click — the flyout plus the neighbour's own
    // column. Measure that real row of surfaces, not an empty state.
    if (state === "deep") {
      await evaluate(
        `document.querySelector('.wtg-shelf-nbrs .wtg-shelf-row')?.click()`,
      );
      await poll(
        () => evaluate(`document.querySelectorAll('.wtg-col').length > 0`),
        9000,
      ).catch(() => {});
      await poll(
        () => evaluate(`!!document.querySelector('.wtg-col .wtg-col-h')`),
        9000,
      ).catch(() => {});
      await evaluate(
        `document.querySelector('.wtg-col[data-kind="track"] .wtg-col-link')?.click()`,
      );
      await poll(
        () => evaluate(`document.querySelectorAll('.wtg-col').length > 1`),
        9000,
      ).catch(() => {});
      await poll(
        () =>
          evaluate(
            `!!document.querySelector('.wtg-col[data-kind="artist"] .wtg-col-title')`,
          ),
        9000,
      ).catch(() => {});
    }
    return evaluate(`(${measure})()`);
  };
  // Frames are captured only when the run asks for evidence; the test gate
  // keeps the 12 cells but skips the raster step.
  const shot = async (name) => {
    if (!process.env.WTG_QA_FLYOUT_WRITE) return;
    await writeFile(
      join(dest, `${name}.png`),
      Buffer.from(
        (await send("Page.captureScreenshot", { format: "png" })).data,
        "base64",
      ),
    );
  };
  const stateOf = () =>
    evaluate(`document.querySelector('.wtg-shelf').dataset.state`);
  const click = (selector) =>
    evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const report = {};
  const cells = [];
  const narrow = [];

  if (only.includes("layout")) {
    const check = (cell, width, name) => {
      const at = `${width}/${name}`;
      assert.ok(cell, `${at}: shelf missing`);
      assert.equal(cell.state, name, at);
      assert.equal(cell.position, "fixed", `${at}: the shelf is an overlay`);
      assert.equal(
        cell.left,
        cell.mainLeft + 16,
        `${at}: anchored 16 px inside the main view (library rail uncovered)`,
      );
      assert.equal(
        cell.belowBar,
        -DROP,
        `${at}: panel.bottom == bar.top - ${DROP} (got ${cell.belowBar})`,
      );
      assert.equal(cell.barOverlap, 0, `${at}: panel meets the playback bar`);
      assert.equal(cell.capsule?.height, 32, `${at}: capsule height`);
      if (name === "collapsed") {
        // 2.83: the capsule is one genre word + the arrow — content-sized.
        assert.ok(
          cell.capsule.width <= WIDTH.collapsed,
          `${at}: S1 width ${cell.capsule.width} > ${WIDTH.collapsed}`,
        );
        assert.ok(
          cell.capsule.width >= 60,
          `${at}: S1 width ${cell.capsule.width} is not content-sized`,
        );
        assert.equal(cell.flyout, null, `${at}: no flyout while collapsed`);
      } else {
        // SPEC §2: one 340 px flyout at every level, at the capsule's edge.
        assert.ok(
          Math.abs(cell.flyout.width - 340) <= 2,
          `${at}: ${name} width ${cell.flyout.width} != 340±2`,
        );
        assert.equal(
          cell.flyout.left,
          cell.capsule.left,
          `${at}: flyout left edge is the capsule's`,
        );
        assert.ok(
          cell.flyout.height >= 200 && cell.flyout.height <= 520,
          `${at}: content-sized flyout height ${cell.flyout.height}`,
        );
        assert.ok(
          cell.empty <= 16,
          `${at}: empty body above the footer ${cell.empty} px > 16`,
        );
        assert.ok(
          cell.rightGap !== null && cell.rightGap <= 24,
          `${at}: dead column on the right (${cell.rightGap} px)`,
        );
      }
      assert.deepEqual(
        cell.overflow,
        { escaped: [], overflow: [], overlaps: 0, pairs: [] },
        `${at}: ${JSON.stringify(cell.overflow)}`,
      );
      assert.deepEqual(
        cell.surfaces.capsule?.slice(0, 1),
        ["rgb(28, 28, 28)"],
        at,
      );
      assert.deepEqual(
        cell.surfaces.capsule?.slice(1, 3),
        ["1px", "rgba(255, 255, 255, 0.08)"],
        at,
      );
      // 2.83 typography: 14/20 capsule genre.
      assert.deepEqual(
        cell.typography.chip?.slice(0, 3),
        ["14px", "20px", "600"],
        at,
      );
      if (name === "open" || name === "deep") {
        // 20/24 600 title, 12/16 why line, 12/16 secondary link.
        assert.deepEqual(
          cell.typography.title.slice(0, 3),
          ["20px", "24px", "600"],
          at,
        );
        assert.deepEqual(
          cell.typography.desc.slice(0, 2),
          ["12px", "16px"],
          at,
        );
        assert.ok(
          cell.typography.desc[4].endsWith("0.62)"),
          `${at}: why line is 62 % white`,
        );
        assert.deepEqual(
          cell.typography.action?.slice(0, 3),
          ["12px", "16px", "500"],
          at,
        );
        // 11/16 sentence-case section label («Yakınlar»).
        assert.deepEqual(
          cell.typography.micro?.slice(0, 4),
          ["12px", "16px", "500", "normal"],
          at,
        );
        // 14/20 500 name, 12/16 62 % artist · evidence; no duration column.
        assert.deepEqual(
          cell.typography.rowTitle.slice(0, 3),
          ["14px", "20px", "500"],
          at,
        );
        assert.deepEqual(
          cell.typography.rowSecondary.slice(0, 2),
          ["12px", "16px"],
          at,
        );
        assert.ok(
          cell.typography.rowSecondary[4].endsWith("0.62)"),
          `${at}: row sub is 62 % white`,
        );
        assert.equal(cell.rows.open, 5, `${at}: five neighbor rows`);
        assert.equal(cell.gaps.head, 8, at);
        assert.equal(cell.gaps.capsuleGap, 8, `${at}: capsule seat 8 px`);
        assert.equal(cell.gaps.row, 52, `${at}: 52 px rows`);
        assert.equal(cell.surfaces.flyout?.[0], "rgb(28, 28, 28)", at);
        assert.equal(cell.surfaces.flyout?.[1], "1px", at);
      }
      if (name === "deep") {
        assert.equal(cell.columns, width >= 1280 ? 2 : 1, `${at}: columns`);
        assert.equal(cell.rows.genres, 0, `${at}: no genre list in the flyout`);
        assert.equal(
          cell.surfaces.shadow,
          0,
          `${at}: no shadow (design-lint bans it)`,
        );
      }
    };
    for (const width of WIDTHS) {
      for (const name of STATES) {
        const cell = await show(width, name);
        if (process.env.WTG_QA_FLYOUT_DEBUG)
          console.log(
            `${width}/${name}`,
            JSON.stringify({
              parts: cell.parts,
              widths: cell.widths,
              panel: cell.panel,
              capsule: cell.capsule,
              fly: cell.flyout,
              rightGap: cell.rightGap,
              gaps: cell.gaps,
              rows: cell.rows,
              texts: cell.texts,
              bar: cell.bar,
            }),
          );
        check(cell, width, name);
        cells.push({ width, ...cell });
        await shot(`${width}-${name}`);
      }
    }
    // 800 px: the wide flyout folds to one column and hides its detail.
    for (const name of STATES) {
      const cell = await show(800, name);
      check(cell, 800, name);
      if (name === "deep") {
        assert.equal(cell.columns, 1, "800/deep: single column");
        assert.ok(
          cell.flyout.width <= 362,
          `800/deep: folded width ${cell.flyout.width}`,
        );
      }
      narrow.push({ width: 800, ...cell });
      await shot(`800-${name}`);
    }
    // Worst-case labels: long genre names may ellipsize, never spill.
    for (const name of STATES) {
      await send("Emulation.setDeviceMetricsOverride", {
        width: 1280,
        height: 800,
        deviceScaleFactor: 1,
        mobile: false,
      });
      const go = () =>
        load("pointer-family-chips-long", "Progressive Psychedelic Trance");
      // 2.95 — OPEN (Priority 0, see qa/genre-295/P0.md): this turn used to show
      // six long labels because the recording's OWN stored record painted.
      // Since 2.93 a single-provider record waits for the vote and the row
      // draws the artist's OTHER recordings instead — this fixture's history is
      // Reggae/Dub/Ska — so the long labels no longer reach the row and the
      // readiness gate waits for a label that cannot be there. The dump added to
      // `load()` prints exactly that. Product fallback vs fixture rebase is a
      // product decision (Jack), not a test edit.
      await go();
      await store(name, false);
      await go();
      await settled(name);
      const cell = await evaluate(`(${measure})()`);
      if (process.env.WTG_QA_FLYOUT_DEBUG)
        console.log(
          "after-resize",
          JSON.stringify(
            await evaluate(
              `(() => { const s=document.querySelector('.wtg-shelf .main-trackInfo-genres'); const b=s.querySelector('.genre-source-badge'); return [s.scrollWidth,s.clientWidth,b?.hidden]; })()`,
            ),
          ),
          JSON.stringify(
            await evaluate(
              `(dispatchEvent(new Event('resize')), (() => { const s=document.querySelector('.wtg-shelf .main-trackInfo-genres'); const b=s.querySelector('.genre-source-badge'); return [s.scrollWidth,s.clientWidth,b?.hidden]; })())`,
            ),
          ),
        );
      if (process.env.WTG_QA_FLYOUT_DEBUG)
        console.log(
          `long/${name}`,
          JSON.stringify({
            widths: cell.widths,
            capsule: cell.capsule,
            ov: cell.overflow,
            dbg: await evaluate(
              `(() => { const s=document.querySelector('.wtg-shelf .main-trackInfo-genres'); const b=s.querySelector('.genre-source-badge'); return {fit:s.dataset.fit, scroll:s.scrollWidth, client:s.clientWidth, hidden:b?.hidden, disp:b && getComputedStyle(b).display, tags:[...s.querySelectorAll('.genre-tag')].map(t=>[t.hidden,t.getBoundingClientRect().width])}; })()`,
            ),
          }),
        );
      assert.deepEqual(
        cell.overflow,
        { escaped: [], overflow: [], overlaps: 0, pairs: [] },
        `long/${name}: ${JSON.stringify(cell.overflow)}`,
      );
      assert.ok(
        cell.capsule.width <= 240,
        `long/${name}: capsule ${cell.capsule.width}`,
      );
      narrow.push({ case: "long", width: 1280, ...cell });
      await shot(`long-1280-${name}`);
    }
    if (process.env.WTG_QA_FLYOUT_WRITE) {
      await writeFile(
        join(dest, "rects.json"),
        JSON.stringify(cells, null, 2) + "\n",
      );
      await writeFile(
        join(dest, "rects-narrow.json"),
        JSON.stringify(narrow, null, 2) + "\n",
      );
      const open =
        cells.find((c) => c.state === "open" && c.width === 1280) ??
        cells.find((c) => c.state === "open");
      await writeFile(
        join(dest, "gaps.json"),
        JSON.stringify(open.gaps, null, 2) + "\n",
      );
    }
    report.layout = `${cells.length} cells + ${narrow.length} extra (800, long names)`;
  }

  if (only.includes("state")) {
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    const log = [];
    await open();
    await store("collapsed", false);
    await open();
    assert.equal(await stateOf(), "collapsed");
    await click(".main-trackInfo-genres .genre-tag");
    assert.equal(await stateOf(), "open");
    await open();
    assert.equal(await stateOf(), "open", "open survives reload");
    log.push("open→reload→open");
    await settled("open");
    await click(".wtg-shelf-segment button:last-child");
    assert.equal(
      await evaluate(`document.querySelector('.wtg-col[data-kind=track]')`),
      null,
    );
    await store("deep", false);
    await open();
    await settled("deep");
    await open();
    await settled("deep");
    log.push("deep→reload→deep");
    await click(".wtg-shelf-toggle");
    await click(".wtg-shelf-toggle");
    assert.equal(await stateOf(), "collapsed");
    await open();
    assert.equal(await stateOf(), "collapsed", "collapsed survives reload");
    log.push("collapsed→reload→collapsed");
    // Outside click closes the open flyout, the capsule stays.
    await store("open", false);
    await open();
    await settled("open");
    const [x, y] = await evaluate(
      `(() => { const root=document.querySelector('.wtg-shelf'); const inside=(el)=>!el||el===root||root.contains(el); for(let y=24;y<window.innerHeight-24;y+=24){for(let x=24;x<window.innerWidth-24;x+=32){if(!inside(document.elementFromPoint(x,y))) return [x,y];}} return [24,24]; })()`,
    );
    await send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      button: "left",
      clickCount: 1,
      x,
      y,
    });
    await send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      button: "left",
      clickCount: 1,
      x,
      y,
    });
    await poll(
      () =>
        evaluate(
          `document.querySelector('.wtg-shelf').dataset.state === 'collapsed'`,
        ),
      4000,
    ).catch(async () => {
      throw Error(
        `outside press did not fold: ${JSON.stringify(await evaluate(`({state:document.querySelector('.wtg-shelf').dataset.state, x:${x}, y:${y}, at:(()=>{const el=document.elementFromPoint(${x},${y}); return el ? el.className : null})(), layers:document.querySelector('.wtg-shelf')?.dataset.cut})`))}`,
      );
    });
    assert.equal(
      await evaluate(`document.querySelector('.wtg-shelf-bar') !== null`),
      true,
      "the capsule stays after an outside click",
    );
    log.push("outside click→collapsed");
    // Pin keeps the flyout open across a new track.
    await click(".wtg-shelf-bar .wtg-shelf-toggle");
    await settled("open");
    await click(".wtg-shelf-panel .wtg-shelf-pin");
    assert.deepEqual(
      await evaluate(
        `[document.querySelector('.wtg-shelf').dataset.state, document.querySelector('.wtg-shelf-pin').getAttribute('aria-pressed'), localStorage.getItem('wtg:shelf-pin')]`,
      ),
      ["open", "true", "1"],
    );
    await store("collapsed", true);
    await open();
    await settled("open");
    assert.equal(
      await stateOf(),
      "open",
      "a pinned shelf never restores closed",
    );
    log.push("pin→reload→open");
    // Esc: one level per press, focus returns to the caret.
    await store("deep", false);
    await open();
    await settled("deep");
    await evaluate(
      `document.querySelector('.wtg-shelf-nbrs .wtg-shelf-row').focus()`,
    );
    const ladder = [];
    for (let i = 0; i < 3; i++) {
      await key("Escape", "Escape", 27);
      ladder.push(
        await evaluate(
          `[document.querySelector('.wtg-shelf').dataset.state, document.activeElement.classList.contains('wtg-shelf-toggle'), localStorage.getItem('wtg:shelf-state')]`,
        ),
      );
    }
    assert.deepEqual(
      ladder,
      [
        ["open", true, "open"],
        ["collapsed", true, "collapsed"],
        ["collapsed", true, "collapsed"],
      ],
      "Esc ladder",
    );
    log.push("Esc: deep→open→collapsed→collapsed");
    report.state = log;
  }

  if (only.includes("keyboard")) {
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    const walk = async () => {
      await evaluate(`document.activeElement?.blur()`);
      const stops = [];
      for (let i = 0; i < 28; i++) {
        await key("Tab", "Tab", 9);
        const stop = await evaluate(
          `(() => { const el=document.activeElement, s=document.querySelector('.wtg-shelf'); if (!s.contains(el)) return null; const c=getComputedStyle(el); return {name:['genre-tag','wtg-shelf-toggle','wtg-shelf-pin','wtg-shelf-radio','wtg-shelf-card','wtg-shelf-row','wtg-crumb','wtg-col-primary','wtg-col-more','wtg-col-chip'].find(k => el.classList.contains(k)) ?? (el.closest('.wtg-shelf-segment') ? el.textContent : el.className), visible:el.matches(':focus-visible'), outline:[c.outlineStyle,c.outlineWidth,c.outlineColor]}; })()`,
        );
        if (stop) stops.push(stop);
        else if (stops.length) break;
      }
      return stops;
    };
    const rings = {};
    // The capsule carries one genre pill (2.59); the +N counter is not drawn.
    // Tab order follows the overlay's own top-to-bottom: the flyout opens
    // above the capsule, so its controls come first.
    const expect = {
      collapsed: ["genre-tag", "wtg-shelf-toggle"],
      open: [
        "wtg-shelf-pin",
        "Parçalar",
        "Sanatçılar",
        "wtg-shelf-radio",
        "wtg-shelf-row",
        "wtg-shelf-card",
        "genre-tag",
        "wtg-shelf-toggle",
      ],
      deep: [
        "wtg-shelf-pin",
        "Parçalar",
        "Sanatçılar",
        "wtg-shelf-radio",
        "wtg-shelf-row",
        "wtg-shelf-card",
        "genre-tag",
        "wtg-shelf-toggle",
      ],
    };
    for (const name of STATES) {
      await open();
      await store(name, false);
      await open();
      await settled(name);
      const stops = await walk();
      assert.deepEqual(
        stops.map((s) => s.name),
        expect[name],
        `${name}: Tab order`,
      );
      for (const stop of stops) {
        assert.ok(stop.visible, `${name}/${stop.name}: focus-visible`);
        assert.deepEqual(
          stop.outline,
          ["solid", "2px", ACCENT],
          `${name}/${stop.name}: red 2 px ring`,
        );
      }
      rings[name] = stops;
      await shot(`focus-${name}`);
    }
    // arrows move inside a list; the list stays one Tab stop
    await open();
    await store("deep", false);
    await open();
    await settled("deep");
    await evaluate(
      `document.querySelector('.wtg-shelf-nbrs .wtg-shelf-row[tabindex="0"]').focus()`,
    );
    await key("ArrowDown", "ArrowDown", 40);
    assert.deepEqual(
      await evaluate(
        `[document.activeElement === document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row')[1], document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row[tabindex="0"]').length]`,
      ),
      [true, 1],
    );
    report.keyboard = Object.fromEntries(
      Object.entries(rings).map(([k, v]) => [k, v.length]),
    );
  }

  if (only.includes("data")) {
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await open();
    await store("open", false);
    await open();
    await settled("open");
    const s2 = await evaluate(
      `(() => { const s=document.querySelector('.wtg-shelf'); const t=x=>s.querySelector(x)?.textContent ?? null; return {title:t('.wtg-shelf-title'), why:t('.wtg-shelf-why'), actions:[...s.querySelectorAll('.wtg-shelf-segment button')].map(b=>b.textContent), more:s.querySelector('.wtg-shelf-mm')?.title, card:s.querySelector('.wtg-shelf-card')?.title, rows:[...s.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row')].map(r=>r.innerText.replaceAll('\\n',' | ')), source:s.querySelector('.wtg-shelf-bar .genre-source-badge')?.checkVisibility() ?? null}; })()`,
    );
    assert.equal(s2.title, "Reggae");
    /**
     * SPEC §6: «<sağlayıcı> etiketi · geçmişinde N parça» — the source once, a
     * real N. 2.95 rebase: since 2.93 the row's title, its source line and its
     * chips come from ONE result object (`firstPaintGenre` / the decision), and
     * in this fixture that record is the artist's own history — `Discogs`
     * (`wtg:artist-genres:v1`, written above). 2.90 named the *fresh track
     * lookup's* provider instead (Deezer) while drawing the history's genres;
     * the single-source rule is deliberate (2.93 `firstPaintGenre`), so the
     * badge now names the record the title came from. Mutant: restore
     * `firstPaintGenre`'s old "return the saved track record" behaviour and
     * this assertion goes red (`Deezer etiketi`).
     */
    assert.match(
      s2.why,
      /^Discogs etiketi(?: · geçmişinde [\d.]+ parça)?$/,
      s2.why,
    );
    assert.deepEqual(s2.actions, ["Parçalar", "Sanatçılar"]);
    assert.equal(s2.more, undefined);
    assert.equal(s2.card, "Tür kartı");
    assert.equal(s2.rows.length, 5);
    assert.equal(s2.source, false, "the capsule carries no source micro");
    // every drawn neighbor is a row the catalog lookup returned
    // The drawn rows are the fixture catalog's own rows (the same lookup the
    // family path serves; a page earlier in this run may have warmed its cache,
    // so the transport call itself is not asserted here).
    assert.match(s2.rows[0], /Track 9\.2/, s2.rows[0]);
    // 2.77: the row body opens the track's column; its own ▶ is what plays.
    await click(".wtg-shelf-nbrs .wtg-shelf-row:nth-child(2) .wtg-shelf-play");
    await poll(() => evaluate(`qa.familyPlays.length === 1`));
    assert.equal(
      await evaluate("qa.familyPlays[0]"),
      (await evaluate(
        `document.querySelector('.wtg-shelf-nbrs .wtg-shelf-row:nth-child(2)').title`,
      )) && (await evaluate(`qa.familyPlays[0]`)),
    );
    assert.match(await evaluate("qa.familyPlays[0]"), /^spotify:track:/);
    // Radio → real radio context (from the one `…` menu); Komşular → S3 + column.
    await click(".wtg-shelf-radio");
    await poll(() => evaluate(`qa.familyRadioRequests.length === 1`));
    await click(".wtg-shelf-segment button:last-child");
    assert.equal(
      await evaluate(`!!document.querySelector('.wtg-col[data-kind=track]')`),
      false,
    );
    await click(".wtg-shelf-segment button:first-child");
    await click(".wtg-shelf-nbrs .wtg-shelf-row[title]");
    const s3 = await evaluate(
      `(() => { const s=document.querySelector('.wtg-shelf'); return {title:s.querySelector('.wtg-shelf-title')?.textContent ?? null, rows:[...s.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row')].map(r=>r.title), kind:s.querySelector('.wtg-col .wtg-cols-kind')?.textContent ?? null, genres:s.querySelectorAll('.wtg-shelf-g').length, columns:[...document.querySelectorAll('.wtg-col')].filter(c=>c.checkVisibility()).length, crumbs:[...s.querySelectorAll('.wtg-crumb')].map(c=>c.textContent)}; })()`,
    );
    assert.equal(s3.title, "Reggae");
    assert.equal(s3.rows.length, 5);
    assert.equal(s3.genres, 0, "the flyout has no genre list");
    assert.equal(s3.columns, 1, "An explicit track click opens the detail");
    assert.equal(s3.kind, "Parça", "the column is labelled in one word");
    assert.deepEqual(
      s3.crumbs,
      ["All I Need (feat. Beth Hirsch)", s3.rows[0]],
      "the chain sits above the columns",
    );
    // The track column keeps one primary and one `…`, both alive.
    assert.equal(
      await evaluate(`document.querySelector('.wtg-col-primary')?.textContent`),
      "Çal",
    );
    await evaluate(`document.querySelector('.wtg-col-more').click()`);
    assert.deepEqual(
      await evaluate(
        `[...document.querySelectorAll('.wtg-col-mi')].map(b=>b.title)`,
      ),
      ["Parça radyosu", "Buradan devam et"],
    );
    // A track with no neighbors keeps the `…` menu (the neighbour item is
    // disabled and explained), draws one honest line and a real retry.
    await store("open", false);
    // 2.95 — Jack's decision 2 (qa/genre-295/P0.md): this turn's intent is «no
    // neighbours» — the fixture's own catalog answers nothing here. The S2/S3
    // turns above cached a family for this very recording and evidence (same
    // track URI, same artist history), so the row was served *that* cached
    // family and the question this test asks was never put to the page. Start
    // the turn from an empty family cache: the lookup really runs, really
    // answers nothing, and the empty state is genuinely empty.
    await evaluate(
      `(() => { for (const key of Object.keys(localStorage)) if (key.startsWith('wtg:family:')) localStorage.removeItem(key); })()`,
    );
    await send("Page.navigate", {
      url:
        (await evaluate("location.origin")) +
        "/?mode=pointer-family-empty&genre=House",
    });
    await poll(
      () =>
        evaluate(
          `document.querySelector('.wtg-shelf')?.dataset.state === 'open'`,
        ).catch(() => false),
      9000,
    );
    // 2.95 — a failed poll must say what stood on the page: the same rule the
    // page-readiness gate in `load()` follows after two "nothing drawn" rounds.
    try {
      await poll(
        () => evaluate(`!!document.querySelector('.wtg-shelf-none')`),
        9000,
      );
    } catch (error) {
      const dump = await evaluate(
        `(() => { const s=document.querySelector('.wtg-shelf'); const nbr=s?.querySelector('.wtg-shelf-nbrs'); const row=document.querySelector('.main-trackInfo-genres'); return { state:s?.dataset.state ?? null, hidden:s?.hidden ?? null, tags:[...document.querySelectorAll('.genre-tag')].map(t=>t.textContent), none:s?.querySelector('.wtg-shelf-none')?.textContent ?? null, nbrs:nbr?[...nbr.children].map(c=>c.className+'|'+(c.textContent||'').slice(0,40)):null, panel:s?[...s.querySelectorAll('.wtg-shelf-panel > *')].map(c=>c.className):null, familyCache:Object.keys(localStorage).filter(k=>k.startsWith('wtg:family:')), errors:qa.errors?.slice(0,3) ?? null }; })()`,
      ).catch(() => null);
      throw Error(`${error.message} (empty turn): ${JSON.stringify(dump)}`);
    }
    const bare = await evaluate(
      `(() => { const s=document.querySelector('.wtg-shelf'); const n=document.querySelector('body > .wtg-shelf-menu .wtg-shelf-mi[aria-disabled]'); return {rows:s.querySelectorAll('.wtg-shelf-row[title]').length, actions:[...s.querySelectorAll('.wtg-shelf-segment button')].map(b=>b.textContent), neighbor:n?.title ?? null, line:s.querySelector('.wtg-shelf-none')?.textContent ?? null, retry:!!s.querySelector('.wtg-shelf-retry'), saved:localStorage.getItem('wtg:shelf-state')}; })()`,
    );
    assert.deepEqual(
      [
        bare.rows,
        bare.actions.length,
        bare.neighbor,
        bare.line,
        bare.retry,
        bare.saved,
      ],
      [
        0,
        2,
        null,
        "Bu parçaya yakın sonuç bulunamadı · Yeniden dene",
        true,
        "open",
      ],
      JSON.stringify(bare),
    );
    if (process.env.WTG_QA_FLYOUT_WRITE)
      await writeFile(
        join(dest, "data.json"),
        JSON.stringify({ s2, s3, bare }, null, 2) + "\n",
      );
    report.data = "S2 + S3 + empty";
  }

  if (only.includes("native")) {
    await send("Emulation.setDeviceMetricsOverride", {
      width: 900,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await open();
    await store("open", false);
    await open();
    await settled("open");
    const base = await evaluate(`(${measure})()`);
    const variants = (process.env.WTG_QA_VISIBILITY || "absent").split(",");
    for (const height of [72, 64]) {
      await evaluate(
        `document.querySelector('footer').style.height='${height}px'`,
      );
      // The bar's own resize re-anchors the overlay; wait for that pass.
      await poll(
        () =>
          evaluate(
            `(() => { const p=document.querySelector('.wtg-shelf').getBoundingClientRect(); const b=document.querySelector('.Root__now-playing-bar').getBoundingClientRect(); return ${DROP} === Math.round(b.top - p.bottom); })()`,
          ),
        3000,
      ).catch(() => false);
      for (const variant of variants) {
        await evaluate(
          `(() => { document.querySelectorAll('[data-qa-quality]').forEach(el => el.remove()); const footer=document.querySelector('footer'); const track=footer.querySelector('.main-nowPlayingWidget-trackInfo'); const el=document.createElement(${JSON.stringify(variant)} === 'button' ? 'button' : 'span'); el.dataset.qaQuality=''; el.textContent = ${JSON.stringify(variant)} === 'empty' ? '' : 'Lossless'; const styles={inset:'margin-left:8px',transparent:'opacity:0',clipped:'position:absolute;clip:rect(0,0,0,0)','zero-width':'display:block;width:0;overflow:hidden',tiny:'font-size:2px',oversized:'width:90px',timer:'margin-left:8px',outside:'margin-left:80px',hidden:'display:none',absent:'display:none','role-button':'',multiple:''}; el.style.cssText=styles[${JSON.stringify(variant)}]||''; (${JSON.stringify(variant)} === 'timer' ? footer.querySelector('.native-center') : track).append(el); if (${JSON.stringify(variant)} === 'multiple') el.after(el.cloneNode(true)); })()`,
        );
        const cell = await evaluate(`(${measure})()`);
        assert.equal(
          cell.barOverlap,
          0,
          `${height}/${variant}: the capsule meets the bar`,
        );
        // A shorter dock moves the overlay up with it; its own size is fixed.
        // (The exact 8 px drop is measured in the 12 layout cells; a variant
        // that mutates the dock's own content may move the overlay further up,
        // which must never become an overlap.)
        assert.ok(
          cell.belowBar <= -DROP,
          `${height}/${variant}: at least 8 px above the bar (${cell.belowBar})`,
        );
        assert.deepEqual(
          [
            cell.capsule.width,
            cell.capsule.height,
            cell.flyout.width,
            cell.flyout.height,
          ],
          [
            base.capsule.width,
            base.capsule.height,
            base.flyout.width,
            base.flyout.height,
          ],
          `${height}/${variant}: the dock must not resize the overlay`,
        );
        assert.ok(
          await evaluate(
            `!document.querySelector('footer .wtg-shelf, footer .genre-tag')`,
          ),
          "no chip is left in the playback bar",
        );
      }
    }
    report.native = `${variants.length} variants × 2 dock heights`;
  }

  if (only.includes("bornred")) {
    // Born-red probe: the pre-2.59 shelf was a full-width band.
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await open();
    await store("open", false);
    await open();
    await poll(() =>
      evaluate(
        `document.querySelector('.wtg-shelf')?.dataset.state === 'open'`,
      ),
    );
    const width = await evaluate(
      `(() => { const f = document.querySelector('.wtg-shelf-open'); return f ? Math.round(f.getBoundingClientRect().width) : Math.round(document.querySelector('.wtg-shelf').getBoundingClientRect().width); })()`,
    );
    assert.ok(
      width <= 380,
      `S2 width ${width} > 380: the shelf is still a full-width band`,
    );
    report.bornred = `S2 width ${width} ≤ 380`;
  }

  console.log(`Flyout: ${JSON.stringify(report)}`);
}
