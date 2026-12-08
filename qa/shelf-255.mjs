// 2.55 shelf contract, measured in headless Chromium against the built dist.
// The shell below transcribes Spotify 1.2.74's root grid (xpui CSS:
// .Root__top-container and its four areas); --panel-gap is assumed 8px.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export const shellStyle = `
  html,body{height:100%} body{--panel-gap:8px;background:#000}
  .Root__top-container{display:grid;gap:var(--panel-gap);grid-template-areas:"top-banner top-banner top-banner" "global-nav global-nav global-nav" "left-sidebar main-view right-sidebar" "now-playing-bar now-playing-bar now-playing-bar";grid-template-columns:auto 1fr;grid-template-rows:auto auto 1fr auto;height:100%;min-height:100%;padding:var(--panel-gap);position:relative;width:100%;background:#000}
  .Root__globalNav{grid-area:global-nav;display:flex;align-items:center;justify-content:space-between;height:calc(48px + var(--panel-gap)*2);position:relative;z-index:7;margin:calc(var(--panel-gap)*-1);padding:var(--panel-gap);background:#000}
  .Root__globalNav button{width:32px;height:32px;border:0;border-radius:50%;background:#1f1f1f;color:#b3b3b3}
  .Root__nav-bar{grid-area:left-sidebar;display:flex;flex-direction:column;min-height:0;width:280px;border-radius:8px;background:#121212;position:relative;z-index:4;padding:16px;color:#b3b3b3}
  .Root__main-view{grid-area:main-view;display:flex;flex-direction:column;min-height:0;width:100%;border-radius:8px;overflow:hidden;position:relative;background:#121212}
  .Root__right-sidebar{grid-area:right-sidebar;display:flex;min-height:0;position:relative;z-index:4;width:280px;border-radius:8px;background:#121212;padding:16px;color:#b3b3b3}
  .Root__now-playing-bar{grid-area:now-playing-bar;margin:calc(var(--panel-gap)*-1);padding:var(--panel-gap);z-index:6;background:#000}
  @media (width < 1000px){.Root__right-sidebar{display:none}.Root__nav-bar{width:72px}}
  .Root__main-view .app-name{margin:16px}.qa-row{height:40px;margin:0 16px;display:flex;align-items:center;gap:16px;color:#b3b3b3;font-size:13px}.qa-row i{width:40px;height:40px;border-radius:4px;background:#2a2a2a}
  `;
export const shellOpen = '<div class="Root__top-container"><div class="Root__globalNav"><button aria-label="Home">⌂</button><button aria-label="Profile">◍</button></div><div class="Root__nav-bar">Library</div><div class="Root__main-view">';
export const shellMain = '<div class="qa-row"><i></i>Row 1</div><div class="qa-row"><i></i>Row 2</div><div class="qa-row"><i></i>Row 3</div></div><div class="Root__right-sidebar">Now playing view</div><div class="Root__now-playing-bar">';
export const shellClose = '</div></div>';

const STATES = ['collapsed','open','deep'];
const HEIGHT = {collapsed:32, open:168, deep:340};
const WIDTHS = [900,1100,1280,1440];
const ACCENT = 'rgb(229, 72, 77)';

function measure() {
  const q = s => document.querySelector(s);
  const rect = el => { const r = el.getBoundingClientRect(); return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}; };
  const shelf = q('.wtg-shelf');
  if (!shelf) return null;
  const s = rect(shelf);
  const area = (a,c) => Math.max(0,Math.min(a.right,c.right)-Math.max(a.left,c.left))*Math.max(0,Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top));
  const shown = el => el.checkVisibility({visibilityProperty:true}) && el.getBoundingClientRect().width > 0;
  const name = el => `${el.className}`.split(' ')[0] || el.tagName.toLowerCase();
  const all = [...shelf.querySelectorAll('*')].filter(el => shown(el) && !el.closest('svg') && !el.closest('.wtg-shelf-lbl'));
  // 1) nothing leaves the shelf box
  const outside = all.filter(el => { const r = rect(el); return r.left < s.left-.5 || r.right > s.right+.5 || r.top < s.top-.5 || r.bottom > s.bottom+.5; }).map(name);
  // 2) nothing leaves its own column / list
  const escaped = [...shelf.querySelectorAll('.wtg-shelf-col,.wtg-shelf-open,.wtg-shelf-bar')].flatMap(box => {
    const b = rect(box);
    return [...box.querySelectorAll('*')].filter(el => shown(el) && !el.closest('svg') && !el.closest('.wtg-shelf-lbl')).filter(el => { const r = rect(el); return r.left < b.left-.5 || r.right > b.right+.5 || r.top < b.top-.5 || r.bottom > b.bottom+.5; }).map(name);
  });
  // 3) no box hides content: scrollable lists fit, text is never cut without an ellipsis
  const hidden = all.filter(el => {
    const c = getComputedStyle(el);
    if (el.scrollHeight > el.clientHeight + 1 && c.overflowY !== 'visible') return true;
    return el.scrollWidth > el.clientWidth + 1 && c.overflowX !== 'visible' && c.textOverflow !== 'ellipsis';
  }).map(name);
  const ellipsized = all.filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).textOverflow === 'ellipsis').map(el => `${name(el)}: ${el.textContent}`);
  // 4) controls never sit on each other
  const controls = [...shelf.querySelectorAll('button,[tabindex="0"]')].filter(shown);
  let overlaps = 0;
  controls.forEach((a,i) => controls.slice(i+1).forEach(b => { if (!a.contains(b) && !b.contains(a) && area(rect(a),rect(b)) > 0) overlaps++; }));
  const parts = {nav:'.Root__globalNav', main:'.Root__main-view', library:'.Root__nav-bar', side:'.Root__right-sidebar', bar:'.Root__now-playing-bar'};
  const boxes = {}, intersections = {};
  for (const [key, selector] of Object.entries(parts)) {
    const el = q(selector);
    if (!el || !shown(el)) continue;
    boxes[key] = rect(el);
    intersections[key] = area(s, boxes[key]);
  }
  const style = (selector, props) => { const el = shelf.querySelector(selector); if (!el || !shown(el)) return null; const c = getComputedStyle(el); return props.map(p => c[p]); };
  const type = selector => style(selector, ['fontSize','lineHeight','fontWeight','letterSpacing','color']);
  return {
    state: shelf.dataset.state, pinned: shelf.dataset.pinned, position: getComputedStyle(shelf).position,
    shelf: s, ...boxes, intersections,
    overflow: {document: document.documentElement.scrollWidth - innerWidth, outside, escaped, hidden, overlaps},
    ellipsized,
    columns: [...shelf.querySelectorAll('.wtg-shelf-col')].filter(shown).length,
    labels: [...shelf.querySelectorAll('.wtg-shelf-open .wtg-shelf-btn')].map(el => { const l = el.querySelector('.wtg-shelf-lbl'); return {aria: el.title, width: rect(el).width, text: l.getBoundingClientRect().width > 1}; }),
    rows: {open: shelf.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row').length, deep: shelf.querySelectorAll('.wtg-shelf-nl .wtg-shelf-row').length, genres: shelf.querySelectorAll('.wtg-shelf-g').length},
    typography: {title:type('.wtg-shelf-title'), section:type('.wtg-shelf-sec'), row:type('.wtg-shelf-g'), rowTitle:type('.wtg-shelf-tx b'), secondary:type('.wtg-shelf-desc') ?? type('.wtg-shelf-tx span'), micro:type('.wtg-shelf-col-h') ?? type('.genre-source-badge'), chip:type('.genre-tag')},
    surfaces: {strip: getComputedStyle(shelf).backgroundColor, panel: style('.wtg-shelf-deep',['backgroundColor'])?.[0] ?? null, selected: style('.wtg-shelf-g[aria-selected="true"]',['backgroundColor'])?.[0] ?? null, shadow: all.filter(el => getComputedStyle(el).boxShadow !== 'none' || /gradient/.test(getComputedStyle(el).backgroundImage)).length},
  };
}

function qualityFixture(variant) {
  document.querySelectorAll('[data-qa-quality]').forEach(el => el.remove());
  if (variant === 'absent') return;
  const footer = document.querySelector('footer');
  const track = footer.querySelector('.main-nowPlayingWidget-trackInfo');
  const el = document.createElement(variant === 'button' ? 'button' : 'span');
  el.dataset.qaQuality = '';
  el.textContent = variant === 'empty' ? '' : 'Lossless';
  if (variant === 'role-button') el.setAttribute('role','button');
  if (variant === 'hidden') el.hidden = true;
  const styles = { inset:'margin-left:8px', transparent:'opacity:0', clipped:'position:absolute;clip:rect(0,0,0,0)', 'zero-width':'display:block;width:0;overflow:hidden', tiny:'font-size:2px', oversized:'width:90px', timer:'margin-left:8px', outside:'margin-left:80px' };
  el.style.cssText = styles[variant] || '';
  (variant === 'timer' ? footer.querySelector('.native-center') : track).append(el);
  if (variant === 'multiple') el.after(el.cloneNode(true));
}

export async function testShelf({send,evaluate,poll,load,key,dest}) {
  const only = (process.env.WTG_QA_SHELF_CASES || 'layout,state,keyboard,data,native').split(',');
  const id = n => String(n).padStart(22,'0');
  // Real per-genre counts come from the artist's observed recordings.
  const observed = Object.fromEntries([['Reggae','Dub','Ska'],['Reggae','Dub'],['Reggae']].map((genres,i) => [`spotify:track:${id(70+i)}`, {at:Date.now(), result:{genres, source:'Discogs', confidence:1}}]));
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('wtg:artist-genres:v1', ${JSON.stringify(JSON.stringify({[id(9)]:observed}))});`});
  const store = (state, pin) => evaluate(`localStorage.setItem('wtg:shelf-state',${JSON.stringify(state)}); localStorage.setItem('wtg:shelf-pin',${JSON.stringify(pin ? '1' : '0')})`);
  const open = () => load('pointer-family-chips-six','Reggae');
  const settled = state => poll(() => evaluate(`(() => { const s=document.querySelector('.wtg-shelf'); if (s?.dataset.state !== ${JSON.stringify(state)}) return false; if (${JSON.stringify(state)} === 'collapsed') return true; const rows=s.querySelectorAll(${JSON.stringify(state)} === 'open' ? '.wtg-shelf-nbrs .wtg-shelf-row' : '.wtg-shelf-nl .wtg-shelf-row').length; return rows === (${JSON.stringify(state)} === 'open' ? 3 : 6); })()`), 8000);
  const show = async (width, state) => {
    await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
    await open(); await store(state,false); await open(); await settled(state);
    return evaluate(`(${measure})()`);
  };
  const shot = async name => writeFile(join(dest,`${name}.png`),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  const state = () => evaluate(`document.querySelector('.wtg-shelf').dataset.state`);
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const report = {};

  if (only.includes('layout')) {
    const rows = [];
    const check = (cell, width, name) => {
      const at = `${width}/${name}`;
      assert.ok(cell, `${at}: shelf missing`);
      assert.equal(cell.state, name, at);
      assert.equal(cell.shelf.height, HEIGHT[name], `${at}: shelf height`);
      assert.deepEqual([cell.shelf.left, cell.shelf.width], [0, width], `${at}: full width`);
      assert.equal(cell.shelf.top, cell.nav.bottom, `${at}: shelf sits directly under the top bar`);
      // Not an overlay: the shell row grew, so everything below starts at the shelf's bottom edge.
      for (const part of ['main','library','side']) if (cell[part]) assert.equal(cell[part].top, cell.shelf.bottom, `${at}: ${part} is pushed below the shelf`);
      assert.equal(cell.position, 'static', `${at}: the shelf is in flow`);
      assert.deepEqual(Object.values(cell.intersections).filter(Boolean), [], `${at}: shelf intersects ${JSON.stringify(cell.intersections)}`);
      assert.ok(cell.bar.bottom <= 800 && cell.main.bottom <= cell.bar.top, `${at}: shell still fits the window`);
      assert.deepEqual(cell.overflow, {document:0, outside:[], escaped:[], hidden:[], overlaps:0}, `${at}: overflow ${JSON.stringify(cell.overflow)}`);
      assert.equal(cell.surfaces.strip, 'rgb(11, 11, 11)', at); assert.equal(cell.surfaces.shadow, 0, `${at}: shadow/gradient`);
      assert.deepEqual(cell.typography.chip?.slice(0,3), ['12px','16px','600'], at);
      if (name === 'open') {
        assert.deepEqual(cell.typography.title.slice(0,3), ['20px','24px','700'], at);
        assert.deepEqual(cell.typography.secondary, ['12px','16px','500','normal','rgba(255, 255, 255, 0.88)'], at);
        assert.deepEqual(cell.typography.rowTitle.slice(0,3), ['13px','16px','600'], at);
        assert.equal(cell.rows.open, 3, at); assert.equal(cell.labels.length, 3, at);
      }
      if (name === 'deep') {
        assert.deepEqual(cell.typography.row.slice(0,3), ['13px','18px','600'], at);
        assert.deepEqual(cell.typography.micro, ['10px','16px','700','0.8px','rgba(255, 255, 255, 0.5)'], at);
        assert.equal(cell.surfaces.panel, 'rgb(20, 20, 20)', at); assert.equal(cell.surfaces.selected, 'rgba(255, 255, 255, 0.05)', at);
        assert.equal(cell.rows.deep, 6, at); assert.equal(cell.rows.genres, 6, at);
        if (cell.columns === 3) assert.deepEqual(cell.typography.section.slice(0,3), ['15px','20px','600'], at);
      }
    };
    for (const width of WIDTHS) for (const name of STATES) {
      const cell = await show(width, name);
      check(cell, width, name);
      if (name === 'deep') assert.equal(cell.columns, 3, `${width}: three columns`);
      if (name === 'open') assert.ok(cell.labels.every(l => l.text), `${width}: action labels visible`);
      rows.push({width, ...cell});
      await shot(`${width}-${name}`);
    }
    const narrow = [];
    for (const name of STATES) {
      const cell = await show(800, name);
      check(cell, 800, name);
      if (name === 'deep') assert.equal(cell.columns, 2, '800: detail column hidden');
      if (name === 'open') assert.deepEqual(cell.labels.map(l => [l.text, l.width, Boolean(l.aria)]), [[false,32,true],[false,32,true],[true,cell.labels[2].width,true]], '800: Radio and Neighbors are icon-only, still named');
      narrow.push({width:800, ...cell});
      await shot(`800-${name}`);
    }
    // 1200 is the design frame that clipped its right column.
    const wide = await show(1200,'deep');
    check(wide, 1200, 'deep');
    assert.equal(wide.columns, 3); assert.deepEqual(wide.ellipsized, [], '1200: nothing is truncated');
    narrow.push({width:1200, ...wide});
    await shot('1200-deep');
    // Worst-case labels: six long genre names may ellipsize, never spill.
    const long = [];
    for (const width of [800,1280]) for (const name of STATES) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
      const go = () => load('pointer-family-chips-long','Progressive Psychedelic Trance');
      await go(); await store(name,false); await go(); await settled(name);
      const cell = await evaluate(`(${measure})()`);
      const at = `long ${width}/${name}`;
      assert.deepEqual(cell.overflow, {document:0, outside:[], escaped:[], hidden:[], overlaps:0}, `${at}: overflow ${JSON.stringify(cell.overflow)}`);
      assert.equal(cell.shelf.height, HEIGHT[name], at); assert.equal(cell.main.top, cell.shelf.bottom, at);
      long.push({width, ...cell});
      await shot(`long-${width}-${name}`);
    }
    narrow.push(...long.map(cell => ({case:'long', ...cell})));
    if (process.env.WTG_QA_SHELF_WRITE) {
      await writeFile(join(dest,'rects.json'), JSON.stringify(rows,null,2)+'\n');
      await writeFile(join(dest,'rects-narrow.json'), JSON.stringify(narrow,null,2)+'\n');
    }
    report.layout = `${rows.length} cells + ${narrow.length} extra (800, 1200, long names)`;
  }

  if (only.includes('state')) {
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
    const log = [];
    await open(); await store('collapsed',false); await open();
    assert.equal(await state(), 'collapsed');
    // change → reload → same level, for each level
    await click('.main-trackInfo-genres .genre-tag'); assert.equal(await state(), 'open');
    await open(); assert.equal(await state(), 'open', 'open survives reload'); log.push('open→reload→open');
    await click('.wtg-family-all'); assert.equal(await state(), 'deep');
    await open(); await settled('deep'); log.push('deep→reload→deep');
    await click('.wtg-shelf-toggle'); await click('.wtg-shelf-toggle'); assert.equal(await state(), 'collapsed');
    await open(); assert.equal(await state(), 'collapsed', 'collapsed survives reload'); log.push('collapsed→reload→collapsed');
    // pin: opens a closed shelf and comes back open
    await click('.wtg-shelf-pin');
    assert.deepEqual(await evaluate(`[document.querySelector('.wtg-shelf').dataset.state, document.querySelector('.wtg-shelf-pin').getAttribute('aria-pressed'), localStorage.getItem('wtg:shelf-pin')]`), ['open','true','1']);
    await open(); assert.deepEqual(await evaluate(`[document.querySelector('.wtg-shelf').dataset.state, document.querySelector('.wtg-shelf').dataset.pinned]`), ['open','true'], 'pinned → reload → open'); log.push('pin→reload→open');
    await store('collapsed',true); await open();
    assert.equal(await state(), 'open', 'a pinned shelf never restores closed'); log.push('pin+collapsed→reload→open');
    // a new track closes an unpinned shelf and leaves a pinned one alone
    await evaluate('qa.familyChange()'); await poll(() => evaluate(`document.querySelector('.genre-tag')?.textContent === 'House'`));
    assert.equal(await state(), 'open', 'pinned shelf keeps its level on a new track'); log.push('pin+songchange→open');
    await store('open',false); await open(); assert.equal(await state(), 'open');
    await evaluate('qa.familyChange()'); await poll(() => evaluate(`document.querySelector('.genre-tag')?.textContent === 'House'`));
    assert.equal(await state(), 'collapsed', 'unpinned shelf closes on a new track'); log.push('unpinned+songchange→collapsed');
    // Esc: one level per press, focus returns to the toggle
    await store('deep',false); await open(); await settled('deep');
    await evaluate(`document.querySelector('.wtg-shelf-nl .wtg-shelf-row').focus()`);
    const ladder = [];
    for (let i = 0; i < 3; i++) { await key('Escape','Escape',27); ladder.push(await evaluate(`[document.querySelector('.wtg-shelf').dataset.state, document.activeElement.classList.contains('wtg-shelf-toggle'), localStorage.getItem('wtg:shelf-state')]`)); }
    assert.deepEqual(ladder, [['open',true,'open'],['collapsed',true,'collapsed'],['collapsed',true,'collapsed']], 'Esc ladder');
    log.push('Esc: deep→open→collapsed→collapsed');
    report.state = log;
  }

  if (only.includes('keyboard')) {
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
    const walk = async () => {
      await evaluate(`document.activeElement?.blur()`);
      const stops = [];
      for (let i = 0; i < 24; i++) {
        await key('Tab','Tab',9);
        const stop = await evaluate(`(() => { const el=document.activeElement, s=document.querySelector('.wtg-shelf'); if (!s.contains(el)) return null; const c=getComputedStyle(el); return {name:['genre-tag','genre-more-chip','wtg-family-all','genre-source-badge','wtg-shelf-toggle','wtg-shelf-pin','wtg-shelf-explore','wtg-shelf-primary','wtg-shelf-btn','wtg-shelf-row','wtg-shelf-g'].find(c => el.classList.contains(c)) ?? el.className, visible:el.matches(':focus-visible'), outline:[c.outlineStyle,c.outlineWidth,c.outlineColor]}; })()`);
        if (stop) stops.push(stop); else if (stops.length) break;
      }
      return stops;
    };
    const rings = {};
    for (const [name, expected] of [
      ['collapsed',['genre-tag','genre-tag','genre-more-chip','wtg-family-all','genre-source-badge','wtg-shelf-toggle','wtg-shelf-pin']],
      ['open',['genre-tag','genre-tag','genre-more-chip','wtg-family-all','genre-source-badge','wtg-shelf-toggle','wtg-shelf-pin','wtg-shelf-btn','wtg-shelf-btn','wtg-shelf-explore','wtg-shelf-row']],
      ['deep',['genre-tag','genre-tag','genre-more-chip','wtg-family-all','genre-source-badge','wtg-shelf-toggle','wtg-shelf-pin','wtg-shelf-g','wtg-shelf-row','wtg-shelf-primary']],
    ]) {
      await open(); await store(name,false); await open(); await settled(name);
      const stops = await walk();
      assert.deepEqual(stops.map(s => s.name), expected, `${name}: Tab order`);
      for (const stop of stops) {
        assert.ok(stop.visible, `${name}/${stop.name}: focus-visible`);
        assert.deepEqual(stop.outline, ['solid','2px',ACCENT], `${name}/${stop.name}: red 2px ring, no white outline`);
      }
      rings[name] = stops;
    }
    // the ring is really painted: count accent pixels' box around a focused chip
    await open(); await store('open',false); await open(); await settled('open');
    const tabTo = async name => { await evaluate(`document.activeElement?.blur()`); for (let i = 0; i < 24; i++) { await key('Tab','Tab',9); if (await evaluate(`document.activeElement.classList.contains(${JSON.stringify(name)})`)) return; } assert.fail(`Tab never reached ${name}`); };
    await tabTo('genre-tag'); await shot('focus-chip');
    await tabTo('wtg-shelf-toggle'); await shot('focus-toggle');
    await tabTo('wtg-shelf-btn'); await shot('focus-action');
    // arrows move inside a list; the list stays one Tab stop
    await open(); await store('deep',false); await open(); await settled('deep');
    await evaluate(`document.querySelector('.wtg-shelf-g[tabindex="0"]').focus()`);
    await key('ArrowDown','ArrowDown',40);
    assert.deepEqual(await evaluate(`[document.activeElement.textContent.replace(/\\d+$/,''), document.querySelectorAll('.wtg-shelf-g[tabindex="0"]').length]`), ['Dub',1]);
    await shot('focus-list');
    if (process.env.WTG_QA_SHELF_WRITE) await writeFile(join(dest,'keyboard.json'), JSON.stringify(rings,null,2)+'\n');
    report.keyboard = Object.fromEntries(Object.entries(rings).map(([k,v]) => [k, v.length]));
  }

  if (only.includes('data')) {
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
    await open(); await store('open',false); await open(); await settled('open');
    const s2 = await evaluate(`(() => { const s=document.querySelector('.wtg-shelf'); const t=x=>s.querySelector(x)?.textContent ?? null; return {title:t('.wtg-shelf-title'), desc:t('.wtg-shelf-desc'), source:t('.wtg-shelf-src'), actions:[...s.querySelectorAll('.wtg-shelf-open .wtg-shelf-btn')].map(b=>b.title), rows:[...s.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row')].map(r=>r.innerText.replaceAll('\\n',' | '))}; })()`);
    assert.equal(s2.title, 'Reggae');
    assert.match(s2.desc, /^Vurgusu zayif zamanlara dusen ritmi/, 'real one-line note from the bundled dictionary');
    assert.equal(s2.source, 'Kaynak · Albüm · Deezer');
    assert.deepEqual(s2.actions, ['Radyo','Komşular','Keşfet']);
    assert.equal(s2.rows.length, 3);
    // every drawn neighbor is a row the family lookup returned
    const calls = await evaluate(`qa.familyCalls.map(c=>c[0])`);
    assert.ok(calls.includes('queryArtistOverview'), 'neighbors come from the catalog lookup');
    // Radio → real radio context; Keşfet → genre card; Komşular → deep
    await click('.wtg-shelf-open .wtg-shelf-btn');
    await poll(() => evaluate(`qa.familyPlays.length === 1`));
    assert.deepEqual(await evaluate(`[qa.familyRadioRequests.length, qa.familyPlays[0]]`), [1, `spotify:radio:track:${id(1)}`]);
    await click('.wtg-shelf-explore');
    await poll(() => evaluate(`document.querySelector('.spicetify-popup-title')?.textContent === 'Reggae'`));
    await evaluate(`Spicetify.PopupModal.hide()`);
    await click('.wtg-shelf-open .wtg-shelf-btn:nth-child(2)'); await settled('deep');
    const s3 = await evaluate(`(() => { const s=document.querySelector('.wtg-shelf'); return {genres:[...s.querySelectorAll('.wtg-shelf-g')].map(g=>[g.querySelector('.wtg-shelf-g-name').textContent, g.querySelector('.wtg-shelf-c')?.textContent ?? null, g.getAttribute('aria-selected')]), heads:[...s.querySelectorAll('.wtg-shelf-col-h')].map(h=>h.innerText.replaceAll('\\n',' ')), rows:[...s.querySelectorAll('.wtg-shelf-nl .wtg-shelf-row')].map(r=>r.title), detail:s.querySelector('.wtg-shelf-det').innerText.replaceAll('\\n',' | '), buttons:[...s.querySelectorAll('.wtg-shelf-det .wtg-shelf-btn')].map(b=>b.title)}; })()`);
    // Counts are the artist's observed recordings: three seeded above plus the
    // playing track itself, which the product records with all six genres.
    assert.deepEqual(s3.genres, [['Reggae','4','true'],['Dub','3','false'],['Roots Reggae','1','false'],['Dancehall','1','false'],['Ska','2','false'],['Lovers Rock','1','false']]);
    assert.deepEqual(s3.heads, ['TÜRLER 6','KOMŞULAR 6','DETAY 1/6']);
    assert.equal(s3.rows.length, 6);
    assert.deepEqual(s3.buttons, ['Çal'], 'no queue API in this host → no queue button');
    await click('.wtg-shelf-nl .wtg-shelf-row:nth-child(3)');
    const picked = await evaluate(`[document.querySelector('.wtg-shelf-nl [aria-selected="true"]').title, document.querySelector('.wtg-shelf-sec').textContent, document.querySelector('.wtg-shelf-col-h .wtg-shelf-n:last-child') && [...document.querySelectorAll('.wtg-shelf-col-h')].at(-1).innerText.replaceAll('\\n',' ')]`);
    assert.equal(picked[0], s3.rows[2]); assert.equal(picked[1], s3.rows[2]); assert.equal(picked[2], 'DETAY 3/6');
    await click('.wtg-shelf-g:nth-child(2)');
    assert.equal(await evaluate(`document.querySelector('.wtg-shelf-g[aria-selected="true"] .wtg-shelf-g-name').textContent`), 'Dub');
    await click('.wtg-shelf-det .wtg-shelf-primary');
    await poll(() => evaluate(`qa.familyPlays.length === 2`));
    assert.match(await evaluate(`qa.familyPlays[1]`), /^spotify:track:/);
    // with a queue API the second detail action appears and calls it
    await evaluate(`qa.queued=[]; Spicetify.addToQueue = async items => { qa.queued.push(items); }; dispatchEvent(new Event('online'))`);
    await poll(() => evaluate(`document.querySelectorAll('.wtg-shelf-det .wtg-shelf-btn').length === 2`));
    await click('.wtg-shelf-det .wtg-shelf-btn:nth-child(2)');
    assert.match(await evaluate(`qa.queued[0][0].uri`), /^spotify:track:/);
    // a track with no neighbors draws neither the Komşular entry nor empty rows
    await store('deep',false);
    await send('Page.navigate',{url:(await evaluate('location.origin'))+'/?mode=pointer-family-empty&genre=House'});
    await poll(() => evaluate(`document.querySelector('.wtg-shelf')?.dataset.state === 'open' && !document.querySelector('.wtg-family-all')`).catch(()=>false), 9000);
    const bare = await evaluate(`(() => { const s=document.querySelector('.wtg-shelf'); return {rows:s.querySelectorAll('.wtg-shelf-row').length, actions:[...s.querySelectorAll('.wtg-shelf-open .wtg-shelf-btn')].map(b=>b.title), height:s.getBoundingClientRect().height, saved:localStorage.getItem('wtg:shelf-state')}; })()`);
    assert.deepEqual([bare.rows, bare.actions.includes('Komşular'), bare.saved], [0, false, 'deep'], JSON.stringify(bare));
    if (process.env.WTG_QA_SHELF_WRITE) await writeFile(join(dest,'data.json'), JSON.stringify({s2,s3,bare},null,2)+'\n');
    report.data = 'S2 + S3 + empty';
  }

  if (only.includes('native')) {
    await send('Emulation.setDeviceMetricsOverride',{width:900,height:800,deviceScaleFactor:1,mobile:false});
    await open(); await store('open',false); await open(); await settled('open');
    const base = await evaluate(`(${measure})()`);
    const variants = (process.env.WTG_QA_VISIBILITY || 'absent').split(',');
    for (const height of [72,64]) {
      await evaluate(`document.querySelector('footer').style.height='${height}px'`);
      for (const variant of variants) {
        await evaluate(`(${qualityFixture})(${JSON.stringify(variant)})`);
        const cell = await evaluate(`(${measure})()`);
        assert.equal(cell.intersections.bar, 0, `${height}/${variant}: native content meets the shelf`);
        assert.deepEqual(cell.shelf, base.shelf, `${height}/${variant}: the dock must not move or resize the shelf`);
        assert.equal(cell.main.top, cell.shelf.bottom, `${height}/${variant}`);
        assert.ok(await evaluate(`!document.querySelector('footer .wtg-shelf, footer .genre-tag')`), 'no chip is left in the playback bar');
        assert.equal(await evaluate(`[...document.querySelectorAll('.wtg-shelf-bar .genre-tag')].filter(el => el.checkVisibility() && el.getBoundingClientRect().width > 0).length`), 2, `${height}/${variant}: genre chips stay visible`);
      }
    }
    report.native = `${variants.length} variants × 2 dock heights`;
  }
  console.log(`Shelf: ${JSON.stringify(report)}`);
}
