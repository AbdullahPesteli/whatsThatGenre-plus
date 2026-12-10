// 2.73 — the «why this track» label and the definition's «EN» tag, measured in
// headless Chromium against the built dist and the shell fixture.
//   (a) S2: every row with evidence draws a micro label on the artist line;
//       a row without evidence draws none.
//   (b) S3: the same label on the same rows.
//   (c) a Turkish definition that is English ends with a small «EN» tag; a
//       Turkish definition draws no tag.
//   (d) the row's height and the track name are untouched by the label.
// Plus the computed micro-typography (10/14 600, .50) and the row's accessible
// name. rects.json keeps every number this run produced.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const ROW_HEIGHT = 30;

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
  const style = (el) => {
    if (!el) return null;
    const css = getComputedStyle(el);
    return {
      fontSize: css.fontSize,
      lineHeight: css.lineHeight,
      fontWeight: css.fontWeight,
      letterSpacing: css.letterSpacing,
      color: css.color,
      textTransform: css.textTransform,
      overflow: css.overflow,
      textOverflow: css.textOverflow,
      whiteSpace: css.whiteSpace,
    };
  };
  const shelf = q(".wtg-shelf");
  const flyout = q(".wtg-shelf-open") ?? q(".wtg-shelf-deep");
  const rows = [...document.querySelectorAll(".wtg-shelf-row")].filter(
    (row) => !row.className.includes("wtg-shelf-sk"),
  );
  const rowsOut = rows.map((row) => {
    const name = row.querySelector(".wtg-shelf-tx b");
    const by = row.querySelector(".wtg-shelf-by");
    const reason = row.querySelector(".wtg-shelf-reason");
    return {
      name: name?.textContent ?? null,
      artist: by?.textContent ?? null,
      reason: reason?.textContent ?? null,
      label: row.getAttribute("aria-label"),
      height: Math.round(row.getBoundingClientRect().height),
      rect: rect(row),
      // The row's own name must fit: only the label may be cut.
      nameWidth: name ? Math.round(name.getBoundingClientRect().width) : null,
      nameScroll: name ? Math.round(name.scrollWidth) : null,
      nameClient: name ? Math.round(name.clientWidth) : null,
      nameFits: name ? name.scrollWidth <= name.clientWidth : null,
      reasonWidth: reason
        ? Math.round(reason.getBoundingClientRect().width)
        : null,
      reasonScroll: reason ? Math.round(reason.scrollWidth) : null,
      reasonClient: reason ? Math.round(reason.clientWidth) : null,
      reasonClipped: reason ? reason.scrollWidth > reason.clientWidth : null,
      reasonStyle: style(reason),
      subHeight: row.querySelector(".wtg-shelf-sub")
        ? Math.round(
            row.querySelector(".wtg-shelf-sub").getBoundingClientRect().height,
          )
        : null,
    };
  });
  const desc = q(".wtg-shelf-desc");
  const tag = q(".wtg-shelf-en");
  const labels = [...document.querySelectorAll(".wtg-shelf-g-name")].map(
    (el) => el.textContent,
  );
  return {
    state: shelf?.dataset.state ?? null,
    lang: document.documentElement.lang || "tr",
    rows: rowsOut,
    rowCount: rowsOut.length,
    withReason: rowsOut.filter((row) => row.reason).length,
    withoutReason: rowsOut.filter((row) => !row.reason).length,
    flyout: flyout ? rect(flyout) : null,
    panel: q(".wtg-shelf-panel") ? rect(q(".wtg-shelf-panel")) : null,
    overflow: document.documentElement.scrollWidth - innerWidth,
    viewport: innerWidth,
    description: desc?.textContent ?? null,
    descriptionTag: tag
      ? {
          text: tag.textContent,
          style: style(tag),
          aria: tag.getAttribute("aria-label"),
        }
      : null,
    genres: labels,
  };
}

export async function testReason273({ send, evaluate, poll, dest, base }) {
  await mkdir(dest, { recursive: true });
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      const params = new URLSearchParams(location.search);
      const level = params.get('shelf');
      if (level) { localStorage.setItem('wtg:shelf-state', level); localStorage.setItem('wtg:shelf-pin', '0'); }
    })();`,
  });
  const note = (message) => console.log(`[reason-273] ${message}`);
  const frame = () =>
    evaluate(
      `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`,
    );
  const go = async (mode, level, extra = {}) => {
    note(`go ${mode} ${level}${extra.english ? " english" : ""}`);
    await send("Page.navigate", {
      url: `${base}/?${new URLSearchParams({ mode, shelf: level, rail: "72", ...extra })}`,
    });
    await poll(
      () =>
        evaluate(
          `!!document.querySelector('.wtg-shelf[data-state="${level}"]')`,
        ).catch(() => false),
      30000,
    );
    // The neighbor body settles: no skeleton rows left.
    await poll(
      () =>
        evaluate(
          `document.querySelectorAll('.wtg-shelf-sk').length === 0 && document.querySelectorAll('.wtg-shelf-row').length > 0`,
        ).catch(() => false),
      30000,
    );
    await frame();
    return evaluate(`(${measure})()`);
  };
  const cells = {};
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
  const record = async (name, cell) => {
    cells[name] = cell;
    assert.ok(cell?.state, `${name}: no shelf`);
    return cell;
  };

  // (a) S2: four neighbour rows and the definition line.
  const open = await record(
    "s2-open",
    await go("pointer-family-chips-wide", "open"),
  );
  await shot("a-s2-neden-etiketi");
  note(
    `fixture: qa.reason.english=${JSON.stringify(await evaluate(`qa.reason?.english ?? null`))}`,
  );
  note(
    `s2: ${open.rowCount} rows, ${open.withReason} labelled, ${open.withoutReason} bare`,
  );

  // (b) S3: the same rows, deeper.
  const deep = await record(
    "s3-deep",
    await go("pointer-family-chips-wide", "deep"),
  );
  note(
    `s3: ${deep.rowCount} rows, ${deep.withReason} labelled, ${deep.withoutReason} bare`,
  );

  // (c) The definition's language. «Leftfield» has a Turkish article in the
  // fixture, so its line must not be tagged; «Dance» is looked up on a page
  // where only an English article exists, so a Turkish panel must say «EN».
  const pick = async (name, expect) => {
    const index = await evaluate(
      `(() => { const names=[...document.querySelectorAll('.wtg-shelf-g-name')].map(el=>el.textContent); return names.findIndex(n=>/^${name}$/i.test(n.trim())); })()`,
    );
    assert.ok(
      index >= 0,
      `the «${name}» fixture genre is in the list (${JSON.stringify(await evaluate(`[...document.querySelectorAll('.wtg-shelf-g-name')].map(el=>el.textContent)`))})`,
    );
    note(`pick index ${index}`);
    await evaluate(
      `document.querySelectorAll('.wtg-shelf-g')[${index}].click()`,
    );
    await frame();
    // The definition arrives from the (fixture) catalog, not from a cache: wait
    // for the line itself instead of a fixed frame count.
    let found = true;
    await poll(
      () =>
        evaluate(
          `(${expect}).test(document.querySelector('.wtg-shelf-desc')?.textContent ?? '')`,
        ).catch(() => false),
      20000,
    ).catch((error) => {
      found = false;
      note(`no definition for ${name}: ${error.message}`);
      return false;
    });
    if (!found)
      note(`fetches: ${JSON.stringify(await evaluate(`qa.reason.log`))}`);
    await frame();
    note(
      `picked: ${await evaluate(`[...document.querySelectorAll('.wtg-shelf-g')].filter(el=>el.getAttribute('aria-selected')==='true').map(el=>el.textContent)`)}`,
    );
    note(
      `after: desc=${await evaluate(`document.querySelector('.wtg-shelf-desc')?.textContent`)}`,
    );
    return evaluate(`(${measure})()`);
  };
  // Only-English page: the same Turkish panel now has no Turkish article.
  const englishPage = await record(
    "s3-english",
    await go("pointer-family-chips-wide", "deep", { english: "1" }),
  );
  const english = await record("s3-dance", await pick("Dance", "/dancefloor/"));
  await shot("b-s3-tanitim-en");
  note(`english page: definition=${english.description}`);

  const rects = {
    frames: Object.fromEntries(
      Object.entries(cells).map(([name, cell]) => [
        name,
        {
          state: cell.state,
          rowCount: cell.rowCount,
          withReason: cell.withReason,
          withoutReason: cell.withoutReason,
          rows: cell.rows,
          description: cell.description,
          descriptionTag: cell.descriptionTag,
          flyout: cell.flyout,
          panel: cell.panel,
          overflow: cell.overflow,
        },
      ]),
    ),
  };
  await writeFile(join(dest, "rects.json"), JSON.stringify(rects, null, 2));

  // ── (a) the label is drawn, and only where there is evidence ──────────────
  for (const cell of [open, deep]) {
    assert.ok(
      cell.withReason >= 1,
      `${cell.state}: no row draws its «why» label (${JSON.stringify(cell.rows.map((r) => [r.name, r.reason]))})`,
    );
  }
  assert.ok(
    open.withReason + deep.withReason >= 4,
    `only ${open.withReason + deep.withReason} labelled rows across S2 and S3`,
  );
  assert.ok(
    open.withoutReason + deep.withoutReason >= 1,
    "the fixture must contain a row without evidence (nothing to label)",
  );
  for (const cell of [open, deep]) {
    for (const row of cell.rows) {
      assert.equal(
        row.reason !== null,
        /— (?:neden|why): /.test(row.label ?? ""),
        `${row.name}: the label and the accessible name agree`,
      );
      if (row.reason)
        assert.match(
          row.label,
          new RegExp(
            `^${row.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} — ${row.artist.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} — (?:neden|why): `,
          ),
          `${row.name}: accessible name is «track — artist — reason»`,
        );
      else
        assert.equal(
          row.label,
          `${row.name} — ${row.artist}`,
          `${row.name}: a bare row claims only its track and artist`,
        );
    }
  }
  // The micro label's own typography (10/14 600, rgba(255,255,255,.50)).
  const labelled = open.rows.find((row) => row.reason);
  const micro = labelled.reasonStyle;
  assert.equal(micro.fontSize, "10px", "reason: 10 px");
  assert.equal(micro.lineHeight, "14px", "reason: 14 px line");
  assert.equal(micro.fontWeight, "600", "reason: 600");
  assert.equal(micro.color, "rgba(255, 255, 255, 0.5)", "reason: .50 white");
  assert.equal(micro.textTransform, "none", "reason: not uppercase");
  assert.equal(micro.textOverflow, "ellipsis", "reason: cut with an ellipsis");

  // ── (d) row height and the track name are untouched ───────────────────────
  for (const cell of [open, deep]) {
    for (const row of cell.rows) {
      assert.equal(
        row.height,
        ROW_HEIGHT,
        `${row.name}: row height stays 30 px`,
      );
      assert.ok(row.nameFits, `${row.name}: the track name is not cut`);
      if (row.reasonClipped)
        assert.ok(row.reason !== null, "only the label may be clipped");
    }
  }

  // ── (c) the definition's «EN» tag ─────────────────────────────────────────
  assert.match(
    english.description ?? "",
    /EN$/,
    `S3: the English definition ends with the tag (${english.description})`,
  );
  assert.match(
    english.description,
    /dancefloor/,
    "the fixture definition is the one drawn",
  );
  const tag = english.descriptionTag;
  assert.ok(tag, "S3: the tag element exists");
  assert.equal(tag.text, "EN");
  assert.equal(tag.style.fontSize, "10px", "tag: 10 px");
  assert.equal(tag.style.lineHeight, "16px", "tag: 16 px line");
  assert.equal(tag.style.fontWeight, "700", "tag: 700");
  assert.equal(tag.style.letterSpacing, "0.8px", "tag: .08em");
  assert.equal(tag.style.color, "rgba(255, 255, 255, 0.45)", "tag: .45 white");
  assert.equal(tag.aria, "İngilizce tanım", "the tag says what it means");
  // A Turkish definition claims nothing, and the seed's own Turkish line
  // neither (frame s2-open drew «House» from the Turkish article).
  assert.equal(
    open.descriptionTag,
    null,
    `a Turkish definition draws no tag (${open.description})`,
  );
  assert.doesNotMatch(open.description ?? "", /dancefloor/);
  assert.equal(
    englishPage.descriptionTag,
    null,
    "the same Turkish panel before the English lookup: no tag",
  );

  console.log(
    `Reason 2.73: ${open.rowCount + deep.rowCount} rows (${open.withReason + deep.withReason} labelled), heights ${[...new Set([...open.rows, ...deep.rows].map((r) => r.height))].join("/")}, tag ${english.descriptionTag?.text} (${english.state})`,
  );
  return { cells, rects };
}
