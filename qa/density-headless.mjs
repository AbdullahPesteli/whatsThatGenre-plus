import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const measures = [
  [1, '.gcard', 'maxHeight', '.spicetify-popup-container'],
  [1, '.acell', 'height', '.wtg-info-artist'],
  [1, '.acell .av', 'width', '.wtg-info-artist .wtg-info-avatar'],
  [1, '.acell .meta', 'fontSize', '.wtg-info-artist .wtg-design-meta'],
  [1, '.acell .meta', 'lineHeight', '.wtg-info-artist .wtg-design-meta'],
  [1, '.trow', 'height', '.wtg-design-tastes .wtg-artist-track'],
  [1, '.pcell', 'height', '.wtg-design-playlists .wtg-info-playlist'],
  [1, '.sec-head', 'marginBottom', '.wtg-design-section-head'],
  [2, '.panel .sec .trow', 'height', '.wtg-artist-tracks .wtg-artist-track'],
  [3, '.trow.nbr', 'height', '.wtg-family-track'],
];

export async function testDensity({ send, evaluate, poll, load, mouse, tag, dest, base }) {
  const run = (fn, ...args) => evaluate(`(${fn})(${args.map(x => JSON.stringify(x)).join(',')})`);
  const viewport = width => send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
  const ready = sel => poll(() => run(s => !!document.querySelector(s), sel));
  const css = (sel, prop) => run((s,p) => parseFloat(getComputedStyle(document.querySelector(s))[p]), sel, prop);
  const root = '.spicetify-popup-container';
  const open = async (mode, populated = true) => {
    await load(mode);
    await mouse(tag);
    await poll(() => evaluate(`!!document.querySelector('.wtg-info-attribution') && !document.querySelector('.wtg-info-card [aria-busy]')`));
    if (populated) await ready('.wtg-design-tastes .wtg-artist-track');
  };
  const panel = async () => {
    await mouse('.wtg-info-artist');
    await ready('.wtg-info-artist-related-list');
  };
  const box = sel => run(s => document.querySelector(s).getBoundingClientRect().toJSON(), sel);
  const bands = [];
  async function narrowBand(width) {
    const band = await run(() => {
      const footer = document.querySelector('.wtg-design-footer');
      const strip = footer.querySelector('.wtg-design-related-strip');
      const first = strip.firstElementChild;
      const last = strip.lastElementChild;
      const button = footer.querySelector('summary');
      const top = el => el.getBoundingClientRect().top;
      const style = getComputedStyle(footer);
      const scrollable = strip.scrollWidth > strip.clientWidth;
      strip.scrollLeft = strip.scrollWidth;
      const scrolled = strip.scrollLeft > 0;
      strip.scrollLeft = 0;
      const result = { height: footer.offsetHeight, padding: style.padding, scrollable, scrolled, tops: [top(first),top(last),top(button)], chips: strip.children.length };
      // Stress natural overflow without changing the strip's layout rules.
      const extra = Array.from({length:4}, () => last.cloneNode(true));
      strip.append(...extra);
      strip.scrollLeft = strip.scrollWidth;
      result.stress = { height:footer.offsetHeight, scrollLeft:strip.scrollLeft, lastTop:top(extra.at(-1)) };
      extra.forEach(el => el.remove());
      strip.scrollLeft = 0;
      return result;
    });
    assert.ok(band.height <= 56 && band.height > 0, JSON.stringify(band));
    assert.equal(band.padding,'12px 16px');
    assert.ok(Math.max(...band.tops) - Math.min(...band.tops) <= 1, JSON.stringify(band));
    if (band.scrollable) assert.ok(band.scrolled);
    assert.ok(band.chips > 1);
    assert.ok(band.stress.scrollLeft > 0 && band.stress.height === band.height && band.stress.lastTop === band.tops[0]);
    bands.push({ width, ...band });
  }
  const results = [];
  await send('Emulation.setEmulatedMedia', {features:[{ name:'prefers-reduced-motion', value:'reduce' }]});
  for (const width of [900,1280]) {
    await viewport(width);
    const design = new Map();
    for (const n of [1,2,3]) {
      await send('Page.navigate',{url:`${base}/artboard/${n}`});
      await ready('#a .card');
      for (const row of measures.filter(m => m[0] === n)) {
        const slot = width === 900 ? '#a' : '#b';
        design.set(row, await css(`${slot} ${row[1]}`,row[2]));
      }
    }
    const measured = [];
    async function capture(name, id, selector = root) {
      const bounds = await box(selector);
      assert.ok(bounds.x >= -1 && bounds.y >= -1 && bounds.right <= width + 1 && bounds.bottom <= 801, JSON.stringify(bounds));
      assert.deepEqual(await evaluate('qa.errors'), []);
      const horizontal = await run(() => [...document.querySelectorAll('.wtg-info-main,.wtg-artist-scroll')].filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map(el => el.className));
      assert.deepEqual(horizontal, []);
      for (const row of measures.filter(m => m[0] === id)) {
        const [, html, property, product] = row;
        const actual = await css(product,property);
        const expected = design.get(row);
        assert.ok(Math.abs(expected-actual) <= 1, `${product} ${property}: HTML ${expected}, product ${actual}`);
        measured.push({ html, property, product, expected, actual });
      }
      const {data} = await send('Page.captureScreenshot',{format:'png'});
      await writeFile(join(dest,`${width}x800-${name}.png`),Buffer.from(data,'base64'));
    }
    await load('pointer-badge');
    await capture('cip-satiri',0,'.scene');
    await open('empty',false);
    const sparse = (await box(root)).height;
    await open('pointer-density');
    const full = (await box(root)).height;
    assert.ok(sparse < full && full <= 752, JSON.stringify({sparse,full}));
    const cells = await run(() => [...document.querySelectorAll('.wtg-info-artist')].map(cell => {
      const name = cell.querySelector('.wtg-design-name');
      const listener = cell.querySelector('.wtg-design-meta');
      const cs = listener && getComputedStyle(listener);
      return { name:name.textContent, nameWidth:name.clientWidth, nameScroll:name.scrollWidth, nowrap:getComputedStyle(name).whiteSpace, ellipsis:getComputedStyle(name).textOverflow, height:cell.offsetHeight, listener:listener?.textContent, visible:!!(listener?.checkVisibility({opacityProperty:true,visibilityProperty:true}) && listener.offsetHeight && cs?.color === 'rgba(255, 255, 255, 0.65)'), fits:listener?.scrollWidth <= listener?.clientWidth };
    }));
    assert.equal(cells.length,6);
    assert.equal(cells.filter(c => c.visible && c.fits && /\d.*dinleyici/.test(c.listener)).length,6,`6 visible listener rows required: ${JSON.stringify(cells)}`);
    assert.ok(cells.every(c => c.nowrap === 'nowrap' && c.ellipsis === 'ellipsis' && c.height === 48));
    assert.ok(cells[0].nameScroll > cells[0].nameWidth && cells[3].nameScroll <= cells[3].nameWidth);
    assert.equal(await evaluate(`document.querySelectorAll('.wtg-info-artist-tile .wtg-info-radio, .wtg-info-artist-tile [aria-label^="Radyo"], .wtg-info-artist-tile button:not(.wtg-info-artist):not(.wtg-tasting)').length`),0,'no Radio node inside artist tile');
    assert.equal(await evaluate(`document.querySelectorAll('.wtg-design-artists .wtg-design-section-head > button.wtg-info-radio').length`),1);
    const layout = await run(() => {
      const artists = document.querySelector('.wtg-design-artists');
      const tracks = document.querySelector('.wtg-design-tastes');
      const playlists = document.querySelector('.wtg-design-playlists');
      const grid = playlists.querySelector('.wtg-info-playlists');
      return { columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length, gap:getComputedStyle(artists.parentElement).rowGap, actualGap:tracks.getBoundingClientRect().top-artists.getBoundingClientRect().bottom, lists:[...grid.querySelectorAll('a')].map(el => [el.ariaLabel,el.querySelector('small')?.textContent]) };
    });
    assert.equal(layout.columns,width === 900 ? 2 : 3);
    assert.equal(layout.gap,'20px');
    assert.equal(layout.actualGap,20);
    assert.equal(layout.lists[0][0],'The Sound of House');
    assert.equal(layout.lists[1][1],'Spotify · 64 parça');
    await mouse('.wtg-design-tastes .wtg-artist-track');
    await ready('.wtg-design-tastes [aria-pressed="true"]');
    assert.equal(await run(() => { const row=document.querySelector('.wtg-design-tastes [aria-pressed="true"]'); return getComputedStyle(row,'::before').width; }), '2px');
    assert.equal(await css('.wtg-design-tastes [aria-pressed="true"] .wtg-artist-duration','fontSize'),12);
    assert.match(await evaluate(`document.querySelector('.wtg-design-tastes [aria-pressed="true"] .wtg-artist-duration').textContent`),/^0:\d\d \/ 0:30$/);
    await capture('tur-karti',1);
    await mouse('.wtg-design-tastes .wtg-artist-track');
    const overflow = await run(() => {
      const body = document.querySelector('.wtg-info-main');
      const footer = document.querySelector('.wtg-design-footer');
      const list = document.querySelector('.wtg-design-playlists');
      const card = body.closest('.spicetify-popup-container');
      const bottom = el => el.getBoundingClientRect().bottom;
      const natural = card.offsetHeight;
      // Extend real list rows by exactly the deficit to a 12px overrun.
      list.style.paddingBottom = `${Math.max(0,752-natural+12)}px`;
      const before = bottom(footer);
      body.scrollTop = 12;
      const after = bottom(footer);
      const value = { height:card.offsetHeight, delta:body.scrollHeight-body.clientHeight, scrollTop:body.scrollTop, footerBefore:before, footerAfter:after };
      list.style.removeProperty('padding-bottom');
      body.scrollTop = 0;
      return value;
    });
    assert.deepEqual([overflow.height,overflow.delta,overflow.scrollTop],[752,12,12],JSON.stringify(overflow));
    assert.equal(overflow.footerBefore,overflow.footerAfter);
    await panel();
    const units = await evaluate(`Array.from(document.querySelectorAll('.wtg-design-artist-genres > div > span'), e => e.textContent)`);
    assert.deepEqual(units,['2 parça','1 parça']);
    await capture('sanatci-paneli',2);
    if (width === 900) await narrowBand(width);
    await load('pointer-family-full');
    // 2.55: the bar's Komşular entry opens the shelf; the panel is in the cover menu.
    const [cx,cy] = await evaluate(`(() => { const r=document.querySelector('[data-testid^="CoverSlot"]').getBoundingClientRect(); return [r.x+r.width/2,r.y+r.height/2]; })()`);
    for (const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent',{type,button:'right',clickCount:1,x:cx,y:cy});
    await ready('.wtg-cover-menu button');
    await mouse('.wtg-cover-menu button');
    await ready('.wtg-design-pagination');
    assert.equal(await evaluate(`document.querySelectorAll('.wtg-family-track:not([hidden])').length`),6);
    await capture('komsular',3);
    const neighborColumns = await run(() => getComputedStyle(document.querySelector('.wtg-family-artist').parentElement).gridTemplateColumns.split(' ').length);
    assert.equal(neighborColumns,width === 900 ? 3 : 4);
    await run(() => document.querySelector('.wtg-design-more').scrollIntoView({block:'nearest'}));
    await mouse('.wtg-design-more');
    assert.equal(await evaluate("document.querySelectorAll('.wtg-family-track:not([hidden])').length"),8);
    results.push({width,sparse,full,overflow,cells,units,layout,neighborColumns,measured});
  }
  await viewport(760);
  await open('pointer-density-partial');
  const absent = await run(() => { const cell = [...document.querySelectorAll('.wtg-info-artist')].find(e => e.title==='Narrow Groove'); return {listeners:cell.querySelectorAll('.wtg-design-meta').length,height:cell.offsetHeight,visible:[...document.querySelectorAll('.wtg-info-artist .wtg-design-meta')].filter(e=>e.checkVisibility()).length}; });
  assert.deepEqual(absent,{listeners:0,height:48,visible:5});
  await panel();
  await narrowBand(760);
  await writeFile(join(dest,'olcum.json'),JSON.stringify({results,bands,absent},null,2)+'\n');
  console.log('8/8 kare; iki genişlikte 10 HTML ölçüsü; 6/6 dinleyici; 760/900 px alt bant');
}
