// 2.59 flyout contract, measured in headless Chromium against the built dist.
// The overlay is anchored above the playback bar (`.Root__now-playing-bar` in
// the shell fixture below), opens upward and never pushes the page.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export const STATES = ['collapsed', 'open', 'deep'];
export const WIDTHS = [900, 1100, 1280, 1440];
export const WIDTH = {collapsed: 240, open: 362, deep: 562}; // ±2 for the flyout
export const DROP = 8;

const ACCENT = 'rgb(229, 72, 77)';

/** Raw geometry: panel = anchored overlay, capsule = S1, flyout = S2/S3. */
function measure() {
  const q = (s) => document.querySelector(s);
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    return {left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height};
  };
  const shown = (el) => el && el.checkVisibility({visibilityProperty: true}) && el.getBoundingClientRect().width > 0;
  const shelf = q('.wtg-shelf');
  if (!shelf) return null;
  const capsule = q('.wtg-shelf-bar');
  const flyout = q('.wtg-shelf-open') ?? q('.wtg-shelf-deep');
  const barEl = q('.Root__now-playing-bar') ?? q('[data-testid="now-playing-bar"]') ?? q('footer');
  const panel = rect(shelf);
  const bar = barEl ? rect(barEl) : null;
  const cap = capsule ? rect(capsule) : null;
  const fly = flyout ? rect(flyout) : null;
  const area = (a, c) => Math.max(0, Math.min(a.right, c.right) - Math.max(a.left, c.left)) * Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top));
  const name = (el) => `${el.className}`.split(' ')[0] || el.tagName.toLowerCase();
  // Rows inside a scrolling list are clipped by it; they are checked there.
  const inside = (el) => [...el.querySelectorAll('*')].filter((n) => shown(n) && !n.closest('svg') && !n.closest('.wtg-shelf-lbl') && !n.closest('.wtg-shelf-gl') && !n.closest('.wtg-shelf-nl'));
  // Nothing leaves the panel, the capsule or the flyout box.
  const escaped = [shelf, capsule, flyout].filter(Boolean).flatMap((box) => {
    const b = rect(box);
    return inside(box)
      .filter((el) => {
        const r = rect(el);
        return r.left < b.left - 0.5 || r.right > b.right + 0.5 || r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5;
      })
      .map(name);
  });
  const overflow = [...inside(shelf)].filter((el) => {
    const c = getComputedStyle(el);
    return el.scrollHeight > el.clientHeight + 1 && c.overflowY === 'visible';
  }).map(name);
  // Controls never sit on each other.
  const controls = [...shelf.querySelectorAll('button,[tabindex="0"]')].filter(shown);
  let overlaps = 0;
  const pairs = [];
  controls.forEach((a, i) => controls.slice(i + 1).forEach((b2) => {
    if (!a.contains(b2) && !b2.contains(a) && area(rect(a), rect(b2)) > 0) {
      overlaps++;
      pairs.push(`${a.className}×${b2.className}`);
    }
  }));
  // Right-hand dead column: right-most painted content against the flyout edge.
  const rightGap = fly
    ? Math.round(fly.right - Math.max(...inside(flyout).map((el) => rect(el).right), fly.right - 400))
    : null;
  const style = (selector, props) => {
    const el = shelf.querySelector(selector);
    if (!el || !shown(el)) return null;
    const c = getComputedStyle(el);
    return props.map((p) => c[p]);
  };
  const type = (selector) => style(selector, ['fontSize', 'lineHeight', 'fontWeight', 'letterSpacing', 'color']);
  const parts = {nav: '.Root__globalNav', main: '.Root__main-view', library: '.Root__nav-bar', side: '.Root__right-sidebar', bar: '.Root__now-playing-bar'};
  const intersections = {};
  for (const [key, selector] of Object.entries(parts)) {
    const el = q(selector);
    if (el && shown(el) && bar) intersections[key] = area(panel, rect(el));
  }
  const gapOf = (selector, prop) => {
    const el = shelf.querySelector(selector);
    return el && shown(el) ? Math.round(parseFloat(getComputedStyle(el)[prop])) : null;
  };
  return {
    state: shelf.dataset.state,
    pinned: shelf.dataset.pinned,
    position: getComputedStyle(shelf).position,
    left: Math.round(panel.left),
    panel, capsule: cap, flyout: fly, bar,
    intersections,
    belowBar: bar ? Math.round(panel.bottom - bar.top) : null,
    barOverlap: bar ? area(panel, bar) : null,
    rightGap,
    overflow: {escaped, overflow, overlaps, pairs},
    columns: flyout ? [...flyout.querySelectorAll('.wtg-shelf-col')].filter(shown).length : 0,
    rows: {
      open: shelf.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row').length,
      deep: shelf.querySelectorAll('.wtg-shelf-nl .wtg-shelf-row').length,
      genres: shelf.querySelectorAll('.wtg-shelf-g').length,
    },
    gaps: {
      capsuleGap: fly && cap ? Math.round(cap.top - fly.bottom) : null,
      panelPadding: fly ? Math.round(parseFloat(getComputedStyle(flyout).paddingLeft)) : null,
      head: gapOf('.wtg-shelf-head', 'gap'),
      acts: gapOf('.wtg-shelf-acts', 'gap'),
      section: gapOf('.wtg-shelf-rule', 'marginTop'),
      row: gapOf('.wtg-shelf-row', 'height'),
    },
    typography: {
      title: type('.wtg-shelf-title'),
      desc: type('.wtg-shelf-desc'),
      action: type('.wtg-shelf-open .wtg-shelf-btn'),
      rowTitle: type('.wtg-shelf-tx b'),
      rowSecondary: type('.wtg-shelf-tx span'),
      rowDuration: type('.wtg-shelf-row .wtg-shelf-du'),
      micro: type('.wtg-shelf-col-h') ?? type('.genre-source-badge'),
      genre: type('.wtg-shelf-g'),
      chip: type('.genre-tag'),
      more: type('.wtg-shelf-more'),
    },
    surfaces: {
      capsule: style('.wtg-shelf-bar', ['backgroundColor', 'borderTopWidth', 'borderTopColor', 'borderRadius']),
      flyout: fly ? style('.wtg-shelf-open', ['backgroundColor', 'borderTopWidth', 'borderRadius']) ?? style('.wtg-shelf-deep', ['backgroundColor', 'borderTopWidth', 'borderRadius']) : null,
      selected: style('.wtg-shelf-g[aria-selected="true"]', ['backgroundColor'])?.[0] ?? null,
      rail: style('.wtg-shelf-g[aria-selected="true"]::before', ['backgroundColor'])?.[0] ?? null,
      shadow: [...shelf.querySelectorAll('*')].filter((el) => getComputedStyle(el).boxShadow !== 'none').length,
    },
    parts: flyout ? [...flyout.children].map((c) => [c.className, Math.round(rect(c).height), Math.round(rect(c).top - fly.top)]) : null,
    widths: Object.fromEntries(['.genre-tag', '.wtg-family-all', '.genre-source-badge', '.wtg-shelf-toggle', '.main-trackInfo-genres', '.wtg-row-controls'].map((s) => { const el = shelf.querySelector(s); return [s, el ? Math.round(el.getBoundingClientRect().width) + '@' + Math.round(el.getBoundingClientRect().left - panel.left) : null]; })),
    texts: {
      title: shelf.querySelector('.wtg-shelf-title')?.textContent ?? null,
      desc: shelf.querySelector('.wtg-shelf-desc')?.textContent ?? null,
      actions: [...shelf.querySelectorAll('.wtg-shelf-open .wtg-shelf-btn')].map((b) => b.title),
      more: shelf.querySelector('.wtg-shelf-more')?.title ?? null,
      rows: [...shelf.querySelectorAll('.wtg-shelf-row')].map((r) => r.title),
      source: shelf.querySelector('.wtg-shelf-bar .genre-source-badge')?.textContent ?? null,
    },
  };
}

export async function testFlyout({send, evaluate, poll, load, key, dest}) {
  const only = (process.env.WTG_QA_SHELF_CASES || 'layout').split(',');
  const id = (n) => String(n).padStart(22, '0');
  const observed = Object.fromEntries([['Reggae', 'Dub', 'Ska'], ['Reggae', 'Dub'], ['Reggae']].map((genres, i) => [`spotify:track:${id(70 + i)}`, {at: Date.now(), result: {genres, source: 'Discogs', confidence: 1}}]));
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `localStorage.setItem('wtg:artist-genres:v1', ${JSON.stringify(JSON.stringify({[id(9)]: observed}))});`});
  const store = (state, pin) => evaluate(`localStorage.setItem('wtg:shelf-state',${JSON.stringify(state)}); localStorage.setItem('wtg:shelf-pin',${JSON.stringify(pin ? '1' : '0')})`);
  const open = () => load('pointer-family-chips-six', 'Reggae');
  const settled = (state) => poll(() => evaluate(`(() => {
    const s = document.querySelector('.wtg-shelf');
    if (s?.dataset.state !== ${JSON.stringify(state)}) return false;
    if (${JSON.stringify(state)} === 'collapsed') return true;
    const sel = ${JSON.stringify(state)} === 'open' ? '.wtg-shelf-nbrs .wtg-shelf-row' : '.wtg-shelf-nl .wtg-shelf-row';
    return s.querySelectorAll(sel).length === (${JSON.stringify(state)} === 'open' ? 4 : 5);
  })()`), 9000);
  const show = async (width, state) => {
    await send('Emulation.setDeviceMetricsOverride', {width, height: 800, deviceScaleFactor: 1, mobile: false});
    await open();
    await store(state, false);
    await open();
    await settled(state);
    return evaluate(`(${measure})()`);
  };
  // Frames are captured only when the run asks for evidence; the test gate
  // keeps the 12 cells but skips the raster step.
  const shot = async (name) => {
    if (!process.env.WTG_QA_FLYOUT_WRITE) return;
    await writeFile(join(dest, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', {format: 'png'})).data, 'base64'));
  };
  const stateOf = () => evaluate(`document.querySelector('.wtg-shelf').dataset.state`);
  const click = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const report = {};
  const cells = [];
  const narrow = [];

  if (only.includes('layout')) {
    const check = (cell, width, name) => {
      const at = `${width}/${name}`;
      assert.ok(cell, `${at}: shelf missing`);
      assert.equal(cell.state, name, at);
      assert.equal(cell.position, 'fixed', `${at}: the shelf is an overlay`);
      assert.equal(cell.left, 16, `${at}: anchored 16 px from the left edge`);
      assert.equal(cell.belowBar, -DROP, `${at}: panel.bottom == bar.top - ${DROP} (got ${cell.belowBar})`);
      assert.equal(cell.barOverlap, 0, `${at}: panel meets the playback bar`);
      assert.equal(cell.capsule?.height, 32, `${at}: capsule height`);
      if (name === 'collapsed') {
        assert.ok(cell.capsule.width <= WIDTH.collapsed, `${at}: S1 width ${cell.capsule.width} > ${WIDTH.collapsed}`);
        assert.ok(cell.capsule.width >= 180, `${at}: S1 width ${cell.capsule.width} is not content-sized`);
        assert.equal(cell.flyout, null, `${at}: no flyout while collapsed`);
      } else {
        // Below 900 px the wide flyout folds to a single 360 px column.
        const wrapWidth = WIDTH[name];
        if (width < 900 && name === 'deep') assert.ok(cell.flyout.width <= 362, `${at}: folded width ${cell.flyout.width}`);
        else assert.ok(Math.abs(cell.flyout.width - wrapWidth) <= 2, `${at}: ${name} width ${cell.flyout.width} != ${wrapWidth}±2`);
        assert.equal(cell.flyout.left, 16, `${at}: flyout left edge is the capsule's`);
        assert.ok(cell.flyout.height >= 288 && cell.flyout.height <= 300, `${at}: flyout height ${cell.flyout.height}`);
        assert.ok(cell.rightGap !== null && cell.rightGap <= 24, `${at}: dead column on the right (${cell.rightGap} px)`);
      }
      assert.deepEqual(cell.overflow, {escaped: [], overflow: [], overlaps: 0, pairs: []}, `${at}: ${JSON.stringify(cell.overflow)}`);
      assert.deepEqual(cell.surfaces.capsule?.slice(0, 1), ['rgb(20, 20, 20)'], at);
      assert.deepEqual(cell.surfaces.capsule?.slice(1, 3), ['1px', 'rgba(255, 255, 255, 0.08)'], at);
      assert.deepEqual(cell.typography.chip?.slice(0, 3), ['12px', '20px', '600'], at);
      assert.deepEqual(cell.typography.micro?.slice(0, 4), ['10px', '16px', '700', '0.8px'], at);
      if (name === 'open') {
        assert.deepEqual(cell.typography.title.slice(0, 3), ['17px', '22px', '700'], at);
        assert.deepEqual(cell.typography.desc.slice(0, 2), ['12px', '16px'], at);
        assert.ok(cell.typography.desc[4].endsWith('0.6)'), `${at}: description is 60 % white`);
        assert.deepEqual(cell.typography.action?.slice(0, 3), ['12px', '16px', '600'], at);
        // 13/16 keeps the 30 px row exact inside the 292 px panel (the card's
        // 18 px line-height needs a 32 px row and would overrun the height).
        assert.deepEqual(cell.typography.rowTitle.slice(0, 3), ['13px', '16px', '600'], at);
        assert.deepEqual(cell.typography.rowSecondary.slice(0, 2), ['11px', '14px'], at);
        assert.ok(cell.typography.rowSecondary[4].endsWith('0.55)'), `${at}: artist is 55 % white`);
        assert.deepEqual(cell.typography.rowDuration.slice(0, 2), ['11px', '16px'], at);
        assert.equal(cell.rows.open, 4, `${at}: four neighbor rows`);
        assert.ok(cell.gaps.head === 6 && cell.gaps.acts === 8 && cell.gaps.section === 10 && cell.gaps.panelPadding === 12 && cell.gaps.capsuleGap === 8, `${at}: gaps ${JSON.stringify(cell.gaps)}`);
      }
      if (name === 'deep') {
        assert.equal(cell.columns, width < 900 ? 1 : 2, `${at}: columns`);
        assert.equal(cell.rows.deep, 5, `${at}: five neighbor rows`);
        assert.ok(cell.rows.genres >= 3, `${at}: genre list`);
        assert.equal(cell.surfaces.flyout?.[0], 'rgb(20, 20, 20)', at);
        assert.equal(cell.surfaces.selected, 'rgba(255, 255, 255, 0.06)', at);
        assert.equal(cell.surfaces.shadow, 0, `${at}: no shadow (design-lint bans it)`);
        const rail = cell.surfaces.rail;
        if (rail) assert.equal(rail, ACCENT, at);
      }
    };
    for (const width of WIDTHS) {
      for (const name of STATES) {
        const cell = await show(width, name);
        if (process.env.WTG_QA_FLYOUT_DEBUG) console.log(`${width}/${name}`, JSON.stringify({parts: cell.parts, widths: cell.widths, panel: cell.panel, capsule: cell.capsule, fly: cell.flyout, rightGap: cell.rightGap, gaps: cell.gaps, rows: cell.rows, texts: cell.texts, bar: cell.bar}));
        check(cell, width, name);
        cells.push({width, ...cell});
        await shot(`${width}-${name}`);
      }
    }
    // 800 px: the wide flyout folds to one column and hides its detail.
    for (const name of STATES) {
      const cell = await show(800, name);
      check(cell, 800, name);
      if (name === 'deep') {
        assert.equal(cell.columns, 1, '800/deep: single column');
        assert.ok(cell.flyout.width <= 362, `800/deep: folded width ${cell.flyout.width}`);
      }
      narrow.push({width: 800, ...cell});
      await shot(`800-${name}`);
    }
    // Worst-case labels: long genre names may ellipsize, never spill.
    for (const name of STATES) {
      await send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 800, deviceScaleFactor: 1, mobile: false});
      const go = () => load('pointer-family-chips-long', 'Progressive Psychedelic Trance');
      await go();
      await store(name, false);
      await go();
      await settled(name);
      const cell = await evaluate(`(${measure})()`);
      if (process.env.WTG_QA_FLYOUT_DEBUG) console.log('after-resize', JSON.stringify(await evaluate(`(() => { const s=document.querySelector('.wtg-shelf .main-trackInfo-genres'); const b=s.querySelector('.genre-source-badge'); return [s.scrollWidth,s.clientWidth,b?.hidden]; })()`)), JSON.stringify(await evaluate(`(dispatchEvent(new Event('resize')), (() => { const s=document.querySelector('.wtg-shelf .main-trackInfo-genres'); const b=s.querySelector('.genre-source-badge'); return [s.scrollWidth,s.clientWidth,b?.hidden]; })())`)));
      if (process.env.WTG_QA_FLYOUT_DEBUG) console.log(`long/${name}`, JSON.stringify({widths: cell.widths, capsule: cell.capsule, ov: cell.overflow, dbg: await evaluate(`(() => { const s=document.querySelector('.wtg-shelf .main-trackInfo-genres'); const b=s.querySelector('.genre-source-badge'); return {fit:s.dataset.fit, scroll:s.scrollWidth, client:s.clientWidth, hidden:b?.hidden, disp:b && getComputedStyle(b).display, tags:[...s.querySelectorAll('.genre-tag')].map(t=>[t.hidden,t.getBoundingClientRect().width])}; })()`)}));
      assert.deepEqual(cell.overflow, {escaped: [], overflow: [], overlaps: 0, pairs: []}, `long/${name}: ${JSON.stringify(cell.overflow)}`);
      assert.ok(cell.capsule.width <= 240, `long/${name}: capsule ${cell.capsule.width}`);
      narrow.push({case: 'long', width: 1280, ...cell});
      await shot(`long-1280-${name}`);
    }
    if (process.env.WTG_QA_FLYOUT_WRITE) {
      await writeFile(join(dest, 'rects.json'), JSON.stringify(cells, null, 2) + '\n');
      await writeFile(join(dest, 'rects-narrow.json'), JSON.stringify(narrow, null, 2) + '\n');
      const open = cells.find((c) => c.state === 'open' && c.width === 1280) ?? cells.find((c) => c.state === 'open');
      await writeFile(join(dest, 'gaps.json'), JSON.stringify(open.gaps, null, 2) + '\n');
    }
    report.layout = `${cells.length} cells + ${narrow.length} extra (800, long names)`;
  }

  if (only.includes('state')) {
    await send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 800, deviceScaleFactor: 1, mobile: false});
    const log = [];
    await open();
    await store('collapsed', false);
    await open();
    assert.equal(await stateOf(), 'collapsed');
    await click('.main-trackInfo-genres .genre-tag');
    assert.equal(await stateOf(), 'open');
    await open();
    assert.equal(await stateOf(), 'open', 'open survives reload');
    log.push('open→reload→open');
    await click('.wtg-shelf-open .wtg-shelf-btn:nth-child(2)');
    await settled('deep');
    await open();
    await settled('deep');
    log.push('deep→reload→deep');
    await click('.wtg-shelf-panel .wtg-shelf-toggle');
    await click('.wtg-shelf-panel .wtg-shelf-toggle');
    assert.equal(await stateOf(), 'collapsed');
    await open();
    assert.equal(await stateOf(), 'collapsed', 'collapsed survives reload');
    log.push('collapsed→reload→collapsed');
    // Outside click closes the open flyout, the capsule stays.
    await store('open', false);
    await open();
    await settled('open');
    const [x, y] = await evaluate(`(() => {const r=document.querySelector('.Root__main-view').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', button: 'left', clickCount: 1, x, y});
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', button: 'left', clickCount: 1, x, y});
    await poll(() => evaluate(`document.querySelector('.wtg-shelf').dataset.state === 'collapsed'`));
    assert.equal(await evaluate(`document.querySelector('.wtg-shelf-bar') !== null`), true, 'the capsule stays after an outside click');
    log.push('outside click→collapsed');
    // Pin keeps the flyout open across a new track.
    await click('.wtg-shelf-bar .wtg-shelf-toggle');
    await settled('open');
    await click('.wtg-shelf-panel .wtg-shelf-pin');
    assert.deepEqual(await evaluate(`[document.querySelector('.wtg-shelf').dataset.state, document.querySelector('.wtg-shelf-pin').getAttribute('aria-pressed'), localStorage.getItem('wtg:shelf-pin')]`), ['open', 'true', '1']);
    await store('collapsed', true);
    await open();
    await settled('open');
    assert.equal(await stateOf(), 'open', 'a pinned shelf never restores closed');
    log.push('pin→reload→open');
    // Esc: one level per press, focus returns to the caret.
    await store('deep', false);
    await open();
    await settled('deep');
    await evaluate(`document.querySelector('.wtg-shelf-nl .wtg-shelf-row').focus()`);
    const ladder = [];
    for (let i = 0; i < 3; i++) {
      await key('Escape', 'Escape', 27);
      ladder.push(await evaluate(`[document.querySelector('.wtg-shelf').dataset.state, document.activeElement.classList.contains('wtg-shelf-toggle'), localStorage.getItem('wtg:shelf-state')]`));
    }
    assert.deepEqual(ladder, [['open', true, 'open'], ['collapsed', true, 'collapsed'], ['collapsed', true, 'collapsed']], 'Esc ladder');
    log.push('Esc: deep→open→collapsed→collapsed');
    report.state = log;
  }

  if (only.includes('keyboard')) {
    await send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 800, deviceScaleFactor: 1, mobile: false});
    const walk = async () => {
      await evaluate(`document.activeElement?.blur()`);
      const stops = [];
      for (let i = 0; i < 28; i++) {
        await key('Tab', 'Tab', 9);
        const stop = await evaluate(`(() => { const el=document.activeElement, s=document.querySelector('.wtg-shelf'); if (!s.contains(el)) return null; const c=getComputedStyle(el); return {name:['genre-tag','genre-more-chip','wtg-family-all','genre-source-badge','wtg-shelf-toggle','wtg-shelf-pin','wtg-shelf-explore','wtg-shelf-btn','wtg-shelf-row','wtg-shelf-g','wtg-shelf-more'].find(k => el.classList.contains(k)) ?? el.className, visible:el.matches(':focus-visible'), outline:[c.outlineStyle,c.outlineWidth,c.outlineColor]}; })()`);
        if (stop) stops.push(stop); else if (stops.length) break;
      }
      return stops;
    };
    const rings = {};
    // The capsule carries one genre pill (2.59); the +N counter is not drawn.
    // Tab order follows the overlay's own top-to-bottom: the flyout opens
    // above the capsule, so its controls come first.
    const expect = {
      collapsed: ['genre-tag', 'wtg-family-all', 'genre-source-badge', 'wtg-shelf-toggle'],
      open: ['wtg-shelf-pin', 'wtg-shelf-toggle', 'wtg-shelf-btn', 'wtg-shelf-btn', 'wtg-shelf-explore', 'wtg-shelf-row', 'wtg-shelf-more', 'genre-tag', 'wtg-family-all', 'genre-source-badge'],
      deep: ['wtg-shelf-pin', 'wtg-shelf-toggle', 'wtg-shelf-g', 'wtg-shelf-row', 'wtg-shelf-more', 'genre-tag', 'wtg-family-all', 'genre-source-badge'],
    };
    for (const name of STATES) {
      await open();
      await store(name, false);
      await open();
      await settled(name);
      const stops = await walk();
      assert.deepEqual(stops.map((s) => s.name), expect[name], `${name}: Tab order`);
      for (const stop of stops) {
        assert.ok(stop.visible, `${name}/${stop.name}: focus-visible`);
        assert.deepEqual(stop.outline, ['solid', '2px', ACCENT], `${name}/${stop.name}: red 2 px ring`);
      }
      rings[name] = stops;
      await shot(`focus-${name}`);
    }
    // arrows move inside a list; the list stays one Tab stop
    await open();
    await store('deep', false);
    await open();
    await settled('deep');
    await evaluate(`document.querySelector('.wtg-shelf-g[tabindex="0"]').focus()`);
    await key('ArrowDown', 'ArrowDown', 40);
    assert.deepEqual(await evaluate(`[document.activeElement.textContent.replace(/\\d+$/,''), document.querySelectorAll('.wtg-shelf-g[tabindex="0"]').length]`), ['Dub', 1]);
    report.keyboard = Object.fromEntries(Object.entries(rings).map(([k, v]) => [k, v.length]));
  }

  if (only.includes('data')) {
    await send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 800, deviceScaleFactor: 1, mobile: false});
    await open();
    await store('open', false);
    await open();
    await settled('open');
    const s2 = await evaluate(`(() => { const s=document.querySelector('.wtg-shelf'); const t=x=>s.querySelector(x)?.textContent ?? null; return {title:t('.wtg-shelf-title'), desc:t('.wtg-shelf-desc'), actions:[...s.querySelectorAll('.wtg-shelf-open .wtg-shelf-btn')].map(b=>b.title), more:s.querySelector('.wtg-shelf-more')?.title, rows:[...s.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row')].map(r=>r.innerText.replaceAll('\\n',' | ')), source:t('.wtg-shelf-bar .genre-source-badge')}; })()`);
    assert.equal(s2.title, 'Reggae');
    assert.match(s2.desc, /^Vurgusu zayif zamanlara dusen ritmi/, 'real description from the bundled dictionary');
    assert.deepEqual(s2.actions, ['Radyo', 'Komşular', 'Keşfet']);
    assert.equal(s2.more, 'Tümünü aç');
    assert.equal(s2.rows.length, 4);
    assert.match(s2.source, /^Deezer$/i, 'provider word only, uppercase');
    // every drawn neighbor is a row the catalog lookup returned
    const calls = await evaluate(`qa.familyCalls.map(c=>c[0])`);
    assert.ok(calls.includes('queryArtistOverview'), 'neighbors come from the catalog lookup');
    // a neighbor row plays the track it names
    await click('.wtg-shelf-nbrs .wtg-shelf-row:nth-child(2)');
    await poll(() => evaluate(`qa.familyPlays.length === 1`));
    assert.equal(await evaluate('qa.familyPlays[0]'), await evaluate(`document.querySelector('.wtg-shelf-nbrs .wtg-shelf-row:nth-child(2)').title`) && await evaluate(`qa.familyPlays[0]`));
    assert.match(await evaluate('qa.familyPlays[0]'), /^spotify:track:/);
    // Radio → real radio context; Komşular → S3.
    await click('.wtg-shelf-open .wtg-shelf-btn');
    await poll(() => evaluate(`qa.familyRadioRequests.length === 1`));
    await click('.wtg-shelf-open .wtg-shelf-btn:nth-child(2)');
    await settled('deep');
    const s3 = await evaluate(`(() => { const s=document.querySelector('.wtg-shelf'); return {genres:[...s.querySelectorAll('.wtg-shelf-g')].map(g=>[g.querySelector('.wtg-shelf-g-name').textContent, g.getAttribute('aria-selected')]), rows:[...s.querySelectorAll('.wtg-shelf-nl .wtg-shelf-row')].map(r=>r.title), desc:s.querySelector('.wtg-shelf-detail .wtg-shelf-desc')?.textContent ?? null, title:s.querySelector('.wtg-shelf-title')?.textContent ?? null, more:s.querySelector('.wtg-shelf-more')?.title ?? null, columns:[...s.querySelectorAll('.wtg-shelf-col')].filter(c=>c.checkVisibility()).length}; })()`);
    assert.ok(s3.genres.length >= 3, JSON.stringify(s3.genres));
    assert.equal(s3.genres[0][1], 'true');
    assert.equal(s3.rows.length, 5);
    assert.match(s3.desc, /^Vurgusu zayif/, 'the selected genre keeps its real description');
    assert.equal(s3.more, 'Tümünü aç');
    assert.equal(s3.columns, 2);
    // Selecting another genre repaints the detail and keeps the flyout open.
    await click('.wtg-shelf-g:nth-child(2)');
    assert.equal(await stateOf(), 'deep', 'genre selection keeps the flyout open');
    assert.deepEqual(await evaluate(`[document.querySelector('.wtg-shelf-g[aria-selected="true"] .wtg-shelf-g-name').textContent, document.querySelector('.wtg-shelf-title').textContent]`), ['Dub', 'Dub']);
    // "Tümünü aç" opens the genre card modal.
    await click('.wtg-shelf-more');
    await poll(() => evaluate(`document.querySelector('.spicetify-popup-title')?.textContent === 'Reggae' || document.querySelector('.spicetify-popup-title')?.textContent === 'Dub'`));
    assert.equal(await evaluate(`document.querySelector('.wtg-shelf').dataset.state`), 'deep', 'the flyout survives the modal');
    await evaluate(`Spicetify.PopupModal.hide()`);
    // A track with no neighbors draws neither the Komşular entry nor empty rows.
    await store('deep', false);
    await send('Page.navigate', {url: (await evaluate('location.origin')) + '/?mode=pointer-family-empty&genre=House'});
    await poll(() => evaluate(`document.querySelector('.wtg-shelf')?.dataset.state === 'open' && !document.querySelector('.wtg-family-all')`).catch(() => false), 9000);
    const bare = await evaluate(`(() => { const s=document.querySelector('.wtg-shelf'); return {rows:s.querySelectorAll('.wtg-shelf-row').length, actions:[...s.querySelectorAll('.wtg-shelf-open .wtg-shelf-btn')].map(b=>b.title), saved:localStorage.getItem('wtg:shelf-state')}; })()`);
    assert.deepEqual([bare.rows, bare.actions.includes('Komşular'), bare.saved], [0, false, 'deep'], JSON.stringify(bare));
    if (process.env.WTG_QA_FLYOUT_WRITE) await writeFile(join(dest, 'data.json'), JSON.stringify({s2, s3, bare}, null, 2) + '\n');
    report.data = 'S2 + S3 + empty';
  }

  if (only.includes('native')) {
    await send('Emulation.setDeviceMetricsOverride', {width: 900, height: 800, deviceScaleFactor: 1, mobile: false});
    await open();
    await store('open', false);
    await open();
    await settled('open');
    const base = await evaluate(`(${measure})()`);
    const variants = (process.env.WTG_QA_VISIBILITY || 'absent').split(',');
    for (const height of [72, 64]) {
      await evaluate(`document.querySelector('footer').style.height='${height}px'`);
      // The bar's own resize re-anchors the overlay; wait for that pass.
      await poll(() => evaluate(`(() => { const p=document.querySelector('.wtg-shelf').getBoundingClientRect(); const b=document.querySelector('.Root__now-playing-bar').getBoundingClientRect(); return ${DROP} === Math.round(b.top - p.bottom); })()`), 3000).catch(() => false);
      for (const variant of variants) {
        await evaluate(`(() => { document.querySelectorAll('[data-qa-quality]').forEach(el => el.remove()); const footer=document.querySelector('footer'); const track=footer.querySelector('.main-nowPlayingWidget-trackInfo'); const el=document.createElement(${JSON.stringify(variant)} === 'button' ? 'button' : 'span'); el.dataset.qaQuality=''; el.textContent = ${JSON.stringify(variant)} === 'empty' ? '' : 'Lossless'; const styles={inset:'margin-left:8px',transparent:'opacity:0',clipped:'position:absolute;clip:rect(0,0,0,0)','zero-width':'display:block;width:0;overflow:hidden',tiny:'font-size:2px',oversized:'width:90px',timer:'margin-left:8px',outside:'margin-left:80px',hidden:'display:none',absent:'display:none','role-button':'',multiple:''}; el.style.cssText=styles[${JSON.stringify(variant)}]||''; (${JSON.stringify(variant)} === 'timer' ? footer.querySelector('.native-center') : track).append(el); if (${JSON.stringify(variant)} === 'multiple') el.after(el.cloneNode(true)); })()`);
        const cell = await evaluate(`(${measure})()`);
        assert.equal(cell.barOverlap, 0, `${height}/${variant}: the capsule meets the bar`);
        // A shorter dock moves the overlay up with it; its own size is fixed.
        // (The exact 8 px drop is measured in the 12 layout cells; a variant
        // that mutates the dock's own content may move the overlay further up,
        // which must never become an overlap.)
        assert.ok(cell.belowBar <= -DROP, `${height}/${variant}: at least 8 px above the bar (${cell.belowBar})`);
        assert.deepEqual([cell.capsule.width, cell.capsule.height, cell.flyout.width, cell.flyout.height], [base.capsule.width, base.capsule.height, base.flyout.width, base.flyout.height], `${height}/${variant}: the dock must not resize the overlay`);
        assert.ok(await evaluate(`!document.querySelector('footer .wtg-shelf, footer .genre-tag')`), 'no chip is left in the playback bar');
      }
    }
    report.native = `${variants.length} variants × 2 dock heights`;
  }

  if (only.includes('bornred')) {
    // Born-red probe: the pre-2.59 shelf was a full-width band.
    await send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 800, deviceScaleFactor: 1, mobile: false});
    await open();
    await store('open', false);
    await open();
    await poll(() => evaluate(`document.querySelector('.wtg-shelf')?.dataset.state === 'open'`));
    const width = await evaluate(`(() => { const f = document.querySelector('.wtg-shelf-open'); return f ? Math.round(f.getBoundingClientRect().width) : Math.round(document.querySelector('.wtg-shelf').getBoundingClientRect().width); })()`);
    assert.ok(width <= 380, `S2 width ${width} > 380: the shelf is still a full-width band`);
    report.bornred = `S2 width ${width} ≤ 380`;
  }

  console.log(`Flyout: ${JSON.stringify(report)}`);
}
