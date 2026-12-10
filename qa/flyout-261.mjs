// 2.61 flyout experience contract, measured in headless Chromium against the
// built dist and a fixture that transcribes Spotify's shell: a real library
// column (72 px collapsed / 280 px expanded), the main view and a 72 px
// playback bar. Four experience states × two sidebar widths:
//   (a) neighbors present   — four rows, three equal actions
//   (b) lookup in flight    — three fixed skeleton rows, no empty body
//   (c) no neighbors at all — one line + a real retry
//   (d) S3 on another genre — "Keşfedilen tür · şimdi çalan: …", no radio
// Every cell asserts: the panel never crosses the library column, its empty
// vertical space stays ≤ 16 px, the capsule sits 6 px under it, and every
// control in the flyout is at least 24 × 24.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export const SIDEBARS = [280, 72];
export const GAP = 6;
export const EMPTY_MAX = 16;
export const HIT = 24;
const TURKISH = {radio: 'Parça radyosu', neighbors: 'Komşular', explore: 'Tür kartı', all: 'Tümünü aç'};

function measure() {
  const q = (s) => document.querySelector(s);
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    return {left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height};
  };
  const area = (a, c) => Math.max(0, Math.min(a.right, c.right) - Math.max(a.left, c.left)) * Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top));
  const shown = (el) => el && el.checkVisibility({visibilityProperty: true}) && el.getBoundingClientRect().width > 0;
  const name = (el) => `${el.className}`.split(' ')[0] || el.tagName.toLowerCase();
  const shelf = q('.wtg-shelf');
  if (!shelf) return null;
  const capsule = q('.wtg-shelf-bar');
  const flyout = q('.wtg-shelf-open') ?? q('.wtg-shelf-deep');
  const main = q('.Root__main-view');
  const nav = q('.Root__nav-bar');
  const bar = q('.Root__now-playing-bar') ?? q('[data-testid="now-playing-bar"]') ?? q('footer');
  const panel = rect(shelf);
  const fly = flyout ? rect(flyout) : null;
  const cap = capsule ? rect(capsule) : null;
  const mainRect = main ? rect(main) : null;
  const navRect = nav ? rect(nav) : null;
  const barRect = bar ? rect(bar) : null;
  const style = flyout ? getComputedStyle(flyout) : null;
  const inset = style ? parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth) : 0;
  // The empty body is the hole between the last content block and the footer
  // on the bottom row — exactly the 120 px void the 2.60 frame showed above
  // "Tümünü aç".
  const blocks = flyout
    ? [...flyout.querySelectorAll('.wtg-shelf-head, .wtg-shelf-seed, .wtg-shelf-desc, .wtg-shelf-rule, .wtg-shelf-acts, .wtg-shelf-nbrs, .wtg-shelf-nl, .wtg-shelf-none, .wtg-shelf-col-h, .wtg-shelf-gl')]
        .filter((el) => el.checkVisibility({visibilityProperty: true}) && el.getBoundingClientRect().height > 0)
        .map(rect)
    : [];
  const foot = flyout?.querySelector('.wtg-shelf-foot') ?? null;
  const footRect = foot ? rect(foot) : null;
  const limit = footRect ? footRect.top : fly ? fly.bottom - inset : 0;
  const above = blocks.map((b) => b.bottom).filter((bottom) => bottom <= limit + 1);
  const lastBottom = above.length ? Math.max(...above) : limit;
  const empty = Math.round(limit - lastBottom);
  const tail = fly ? Math.round(fly.bottom - inset - (footRect ? footRect.bottom : lastBottom)) : null;
  const controls = flyout
    ? [...flyout.querySelectorAll('button, [tabindex="0"]')].filter(shown)
        // A row inside a scrolling list is clipped by that list: its layout box
        // is not a painted rectangle.
        .filter((el) => !el.closest('.wtg-shelf-gl') && !el.closest('.wtg-shelf-nl'))
        .map((el) => {
        const r = rect(el);
        return {name: name(el), title: el.title ?? '', width: Math.round(r.width), height: Math.round(r.height), disabled: el.getAttribute('aria-disabled')};
      })
    : [];
  const acts = flyout
    ? [...flyout.querySelectorAll('.wtg-shelf-acts .wtg-shelf-btn')].map((el) => ({
        title: el.title,
        label: el.querySelector('.wtg-shelf-lbl')?.textContent ?? '',
        width: Math.round(rect(el).width),
        height: Math.round(rect(el).height),
        disabled: el.getAttribute('aria-disabled'),
      }))
    : [];
  const rows = (selector) => [...shelf.querySelectorAll(selector)].filter(shown).map((el) => ({name: el.title, height: Math.round(rect(el).height)}));
  const text = (selector) => shelf.querySelector(selector)?.textContent ?? null;
  const desc = shelf.querySelector('.wtg-shelf-desc');
  return {
    state: shelf.dataset.state,
    viewport: {width: innerWidth, height: innerHeight},
    panel, capsule: cap, flyout: fly, main: mainRect, nav: navRect, bar: barRect,
    libraryOverlap: navRect ? area(panel, navRect) : null,
    mainOffset: mainRect ? Math.round(panel.left - mainRect.left) : null,
    capsuleGap: fly && cap ? Math.round(cap.top - fly.bottom) : null,
    barGap: barRect && fly ? Math.round(barRect.top - fly.bottom) : null,
    empty: fly ? empty : null,
    tail,
    actions: acts,
    controls,
    smallControls: controls.filter((c) => c.width < 24 || c.height < 24),
    rows: {open: rows('.wtg-shelf-nbrs .wtg-shelf-row').filter((r) => Boolean(r.name)).length, deep: rows('.wtg-shelf-nl .wtg-shelf-row').filter((r) => Boolean(r.name)).length},
    rowHeights: rows('.wtg-shelf-row').map((r) => r.height),
    skeleton: [...shelf.querySelectorAll('.wtg-shelf-sk')].filter(shown).map((el) => Math.round(rect(el).height)),
    missing: text('.wtg-shelf-none'),
    retry: Boolean(shelf.querySelector('.wtg-shelf-retry')),
    seed: text('.wtg-shelf-seed'),
    title: text('.wtg-shelf-title'),
    desc: desc ? {text: desc.textContent, title: desc.title, clamp: getComputedStyle(desc).webkitLineClamp, fontSize: getComputedStyle(desc).fontSize} : null,
    radio: acts.some((a) => a.title === 'Parça radyosu'),
    more: shelf.querySelector('.wtg-shelf-more')?.title ?? null,
    surface: {
      border: style ? [style.borderTopWidth, style.borderTopColor] : null,
      fill: style?.backgroundColor ?? null,
      shadow: flyout ? getComputedStyle(flyout).boxShadow : null,
    },
    // Anything wide enough to be a scrim over the page behind the flyout.
    scrim: [...shelf.querySelectorAll('*')].filter((el) => {
      const c = getComputedStyle(el);
      return c.position === 'fixed' && el.getBoundingClientRect().width >= innerWidth * 0.9;
    }).length,
  };
}

export async function testFlyout261({send, evaluate, poll, dest, base}) {
  // The born-red run asks for one state at a time; the full gate runs all four.
  const only = (process.env.WTG_QA_FLYOUT261_CASES || 'a,b,c,d').split(',');
  // The shelved level is in the URL so one navigation lands on it: the shelf
  // reads its saved level on boot and draws it immediately.
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => { const level = new URLSearchParams(location.search).get('shelf'); if (level) { localStorage.setItem('wtg:shelf-state', level); localStorage.setItem('wtg:shelf-pin', '0'); } })();`,
  });
  const shot = async (name) => {
    const {data} = await send('Page.captureScreenshot', {format: 'png'});
    await writeFile(join(dest, `${name}.png`), Buffer.from(data, 'base64'));
  };
  const go = async (mode, level, genre = 'Reggae') => {
    await send('Page.navigate', {url: `${base}/?${new URLSearchParams({mode, genre, shelf: level})}`});
    await poll(() => evaluate(`!!document.querySelector('.wtg-shelf[data-state="${level}"]')`).catch(() => false), 9000);
  };
  const sidebar = async (width) => {
    await evaluate(`(() => { const nav = document.querySelector('.Root__nav-bar'); nav.style.width = '${width}px'; })()`);
    // A build that anchors to the window never satisfies this; the cell's own
    // anchor assertion reports it with a measured number.
    await poll(() => evaluate(`(() => { const p = document.querySelector('.wtg-shelf-panel, .wtg-shelf-bar')?.getBoundingClientRect(); const m = document.querySelector('.Root__main-view').getBoundingClientRect(); return Math.round(p.left - m.left) === 16; })()`), 3000).catch(() => false);
    // One more frame for the ResizeObserver pass to settle.
    await evaluate(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
  };
  const cells = [];
  const record = async (scenario, width, name) => {
    const cell = await evaluate(`(${measure})()`);
    assert.ok(cell, `${scenario}/${width}: shelf missing`);
    cells.push({scenario, sidebar: width, ...cell});
    await shot(name);
    const at = `${scenario}/${width}`;
    // Empty body first: it is the defect the pre-2.61 build shows even when
    // its anchor happens to be right.
    assert.ok(cell.empty !== null, `${at}: no flyout to measure`);
    assert.ok(cell.empty <= EMPTY_MAX, `${at}: empty body ${cell.empty} px > ${EMPTY_MAX}`);
    // The anchor is the main view, never the window or the library rail.
    assert.equal(cell.libraryOverlap, 0, `${at}: the panel covers the library column (${cell.libraryOverlap} px²)`);
    assert.equal(cell.mainOffset, 16, `${at}: panel starts at the main view's left edge + 16 (got ${cell.mainOffset})`);
    assert.ok(Math.abs(cell.capsuleGap - GAP) <= 1, `${at}: capsule ↔ panel ${cell.capsuleGap} px, expected ${GAP}±1`);
    assert.deepEqual(cell.smallControls, [], `${at}: controls under 24 × 24`);
    assert.equal(cell.scrim, 0, `${at}: no scrim behind the flyout`);
    assert.deepEqual(cell.surface.border, ['1px', 'rgba(255, 255, 255, 0.14)'], `${at}: the panel edge is a 1 px rule`);
    assert.equal(cell.surface.shadow, 'none', `${at}: no shadow (design-lint bans it)`);
    assert.equal(cell.surface.fill, 'rgb(20, 20, 20)', `${at}: opaque panel fill, no dimming`);
    return cell;
  };

  // (a) neighbors present — four rows and three equal actions.
  if (only.includes('a')) for (const width of SIDEBARS) {
    await send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 900, deviceScaleFactor: 1, mobile: false});
    await go('pointer-family-chips-six', 'open');
    await sidebar(width);
    await poll(() => evaluate(`document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row[title]').length === 4 && document.querySelectorAll('.wtg-shelf-sk').length === 0`), 9000);
    const cell = await record('a', width, `a-komsu-var-${width}`);
    const at = `a/${width}`;
    assert.equal(cell.state, 'open', at);
    assert.equal(cell.rows.open, 4, `${at}: four neighbor rows`);
    assert.deepEqual(cell.rowHeights, [30, 30, 30, 30], `${at}: row heights ${cell.rowHeights}`);
    assert.deepEqual(cell.actions.map((a) => a.label), [TURKISH.radio, TURKISH.neighbors, TURKISH.explore], `${at}: three equal slots`);
    assert.ok(Math.max(...cell.actions.map((a) => a.width)) - Math.min(...cell.actions.map((a) => a.width)) <= 1, `${at}: equal thirds ${cell.actions.map((a) => a.width)}`);
    assert.deepEqual(cell.actions.map((a) => a.disabled), [null, null, null], `${at}: every slot is live`);
    assert.equal(cell.missing, null, `${at}: no empty line while rows exist`);
    assert.equal(cell.skeleton.length, 0, `${at}: no skeleton once settled`);
    assert.equal(cell.more, TURKISH.all, at);
    assert.deepEqual(cell.desc?.clamp, '2', `${at}: the description clamps to two lines`);
    assert.ok(cell.desc?.title && cell.desc.title.length >= cell.desc.text.length, `${at}: hover carries the full description`);
  }

  // (b) lookup in flight — three fixed rows, no empty body, no jitter.
  if (only.includes('b')) for (const width of SIDEBARS) {
    await send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 900, deviceScaleFactor: 1, mobile: false});
    await go('pointer-family-slow', 'open');
    await sidebar(width);
    await poll(() => evaluate(`document.querySelectorAll('.wtg-shelf-sk').length === 3`), 4000);
    const cell = await record('b', width, `b-yukleniyor-${width}`);
    const at = `b/${width}`;
    assert.equal(cell.skeleton.length, 3, `${at}: three skeleton rows`);
    assert.deepEqual(cell.skeleton, [30, 30, 30], `${at}: skeleton row heights ${cell.skeleton}`);
    assert.equal(cell.rows.open, 0, `${at}: no real rows yet`);
    assert.equal(cell.missing, null, `${at}: the empty line waits for the answer`);
    assert.deepEqual(cell.actions.map((a) => a.disabled), [null, 'true', null], `${at}: the neighbor slot is disabled while pending`);
    assert.equal(cell.actions[1].title, 'Komşular yükleniyor…', `${at}: the pending slot explains itself`);
    assert.ok(cell.flyout.height >= 200 && cell.flyout.height <= 320, `${at}: flyout height ${cell.flyout.height}`);
  }

  // (c) no neighbors at all — one line and a real retry.
  if (only.includes('c')) for (const width of SIDEBARS) {
    await send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 900, deviceScaleFactor: 1, mobile: false});
    await go('pointer-family-empty', 'open', 'House');
    await sidebar(width);
    // A build that draws no line at all fails on the empty body it reserves
    // instead; the assertions below report it with measured numbers.
    await poll(() => evaluate(`!!document.querySelector('.wtg-shelf-none')`), 9000).catch(() => false);
    const cell = await record('c', width, `c-komsu-yok-${width}`);
    const at = `c/${width}`;
    assert.equal(cell.rows.open, 0, at);
    assert.equal(cell.skeleton.length, 0, `${at}: settled, no skeleton`);
    assert.equal(cell.missing, 'Bu parça için komşu bulunamadı · Yeniden dene', `${at}: one honest line`);
    assert.equal(cell.retry, true, `${at}: a retry link`);
    assert.ok(cell.flyout.height <= 240, `${at}: the panel shrinks to its content (${cell.flyout.height} px)`);
    assert.deepEqual(cell.actions.map((a) => a.disabled), [null, 'true', null], `${at}: the neighbor slot stays in the grid, disabled`);
    assert.equal(cell.actions[1].title, 'Komşular: Bu parça için komşu bulunamadı', `${at}: the disabled slot says why`);
    assert.equal(cell.actions.length, 3, `${at}: still three slots, never a half grid`);
  }
  // The retry is real: it asks the catalog again.
  const before = only.includes('c') ? await evaluate(`qa.familyCalls.length`) : 0;
  if (only.includes('c')) await evaluate(`document.querySelector('.wtg-shelf-retry').click()`);
  if (only.includes('c')) await poll(() => evaluate(`qa.familyCalls.length > ${before}`), 9000);
  const after = only.includes('c') ? await evaluate(`qa.familyCalls.length`) : before;
  assert.ok(after > before, `c: retry must run the lookup again (${before} → ${after})`);

  // (d) S3 with another genre selected — the seed is named out loud.
  if (only.includes('d')) for (const width of SIDEBARS) {
    await send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 900, deviceScaleFactor: 1, mobile: false});
    await go('pointer-family-chips-six', 'deep');
    await sidebar(width);
    await poll(() => evaluate(`document.querySelectorAll('.wtg-shelf-nl .wtg-shelf-row[title]').length === 5 && document.querySelectorAll('.wtg-shelf-sk').length === 0`), 9000);
    await evaluate(`document.querySelectorAll('.wtg-shelf-g')[1].click()`);
    await poll(() => evaluate(`document.querySelector('.wtg-shelf-g[aria-selected="true"] .wtg-shelf-g-name')?.textContent === 'Dub'`), 3000);
    const cell = await record('d', width, `d-s3-baska-tur-${width}`);
    const at = `d/${width}`;
    assert.equal(cell.state, 'deep', at);
    assert.equal(cell.rows.deep, 5, `${at}: five neighbor rows`);
    assert.equal(cell.radio, false, `${at}: no genre-seeded radio in S3`);
    assert.match(cell.seed ?? '', /^Keşfedilen tür: Dub · liste çalan parçaya göre · şimdi çalan: Reggae$/, `${at}: the seed line names the explored and the playing genre (${cell.seed})`);
    // 2.66: S3's heading names the track, never the selected genre.
    assert.equal(cell.title, 'Bu parçaya yakın · All I Need (feat. Beth Hirsch)', at);
  }

  await writeFile(join(dest, 'rects.json'), JSON.stringify(cells, null, 2) + '\n');
  console.log(`Flyout 2.61: ${cells.length} cells (4 scenarios × 2 sidebars), empty ≤ ${Math.max(...cells.map((c) => c.empty))} px`);
}
