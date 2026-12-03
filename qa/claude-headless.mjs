import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const measures = [
  [1, '.gcard', 'width', '.spicetify-popup-container', 696],
  [1, '.sec h2', 'fontSize', '.wtg-design-artists h3', 11],
  [1, '.ghead h1', 'lineHeight', '.wtg-design-head h2', 28],
  [1, '.agrid', 'columnGap', '.wtg-info-artists', 16],
  [1, '.acell .av', 'width', '.wtg-info-artist .wtg-info-avatar', 32],
  [1, '.acell .row-title', 'fontSize', '.wtg-info-artist .wtg-design-name', 13],
  [1, '.lcell', 'height', '.wtg-design-playlists .wtg-info-playlist', 52],
  [2, '.phead .av', 'width', '.wtg-artist-header > .wtg-info-related-avatar', 40],
  [2, '.sgrid', 'columnGap', '.wtg-info-artist-related-list', 8],
  [3, '.trow', 'height', '.wtg-family-track', 52],
];

export async function testClaude({ send, evaluate, poll, load, mouse, tag, dest, key, base }) {
  const call = (fn, ...args) => evaluate(`(${fn})(${args.map(x => JSON.stringify(x)).join(',')})`);
  const css = (selector, prop) => call((sel, p) => parseFloat(getComputedStyle(document.querySelector(sel))[p]), selector, prop);
  const ready = selector => poll(() => call(sel => !!document.querySelector(sel), selector));
  const evidence = [];
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  for (const width of [900, 1280]) {
    const height = 800;
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const board = new Map();
    for (const n of [1, 2, 3]) {
      await send('Page.navigate', { url: `${base}/artboard/${n}` });
      await ready('.artboard');
      for (const row of measures.filter(m => m[0] === n)) board.set(row, await css(row[1],row[2]));
    }
    async function capture(name, root, boardId) {
      const geometry = await call(selector => {
        const root = document.querySelector(selector);
        const bounds = root.getBoundingClientRect().toJSON();
        const boundsOK = bounds.x >= 0 && bounds.y >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight;
        const scroll = [root, ...root.querySelectorAll('.wtg-info-main, .wtg-artist-scroll, .wtg-family-body')].filter(x => x.clientWidth).map(x => ({ name: x.className, client: x.clientWidth, scroll: x.scrollWidth }));
        return { bounds, boundsOK, scroll, errors: qa.errors };
      }, root);
      assert.ok(geometry.boundsOK, JSON.stringify(geometry));
      assert.deepEqual(geometry.errors, []);
      assert.deepEqual(geometry.scroll.filter(x => x.scroll > x.client + 1), []);
      const measured = [];
      for (const row of measures.filter(m => m[0] === boardId)) {
        const [, selector, property, product, specified] = row;
        const actual = await css(product, property);
        assert.ok(Math.abs(actual - specified) <= 1, `${product} ${property}: ${actual} vs ${specified}`);
        measured.push({ selector, property, design: board.get(row), product, actual, specified });
      }
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(dest, `${width}x${height}-${name}.png`), Buffer.from(data, 'base64'));
      evidence.push({ width, height, name, geometry, measured });
    }
    await load('pointer-badge');
    await capture('cip-satiri', '.scene', 0);
    await load('pointer-cila');
    await mouse(tag);
    await ready('.wtg-design-playlists .wtg-info-playlist');
    await ready('.wtg-design-artists .wtg-design-name');
    await ready('.wtg-design-tastes .wtg-artist-track');
    await mouse('.wtg-design-tastes .wtg-artist-track');
    await ready('.wtg-design-tastes [aria-pressed="true"]');
    assert.equal(await call(() => {
      const name = document.querySelector('.wtg-design-name');
      const s = getComputedStyle(name);
      return s.whiteSpace === 'nowrap' && s.textOverflow === 'ellipsis' && name.scrollWidth > name.clientWidth;
    }), true, 'long artist should ellipsize');
    await capture('tur-karti', '.spicetify-popup-container', 1);
    await mouse('.wtg-design-tastes .wtg-artist-track');
    await call(() => {
      const list = document.querySelector('.wtg-design-playlists');
      document.querySelector('.wtg-info-main').scrollTop = list.offsetTop;
    });
    assert.match(await evaluate(`document.querySelector('.wtg-design-playlists .wtg-info-playlist-meta').textContent`), /Spotify · 64 parça/);
    const lists = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(dest, `${width}x${height}-topluluk-ayrinti.png`), Buffer.from(lists.data, 'base64'));
    await call(() => { document.querySelector('.wtg-info-main').scrollTop = 0; });
    await mouse('.wtg-info-artist');
    await ready('.wtg-info-artist-related-list');
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.wtg-design-artist-genres > div > span'), e => e.textContent)`), ['2', '1']);
    assert.equal(await evaluate("document.querySelectorAll('.wtg-artist-tracks .wtg-artist-track').length"), 5);
    await capture('sanatci-paneli', '.spicetify-popup-container', 2);
    await key('Escape', 'Escape', 27);
    assert.equal(await evaluate("!!document.querySelector('.wtg-info-artist-panel:not([hidden])')"), false);
    await load('pointer-family-full');
    await mouse('.wtg-family-all');
    await ready('.wtg-design-pagination');
    assert.equal(await evaluate("document.querySelectorAll('.wtg-family-track:not([hidden])').length"), 6);
    await capture('komsular', '.spicetify-popup-container', 3);
    const more = '.wtg-design-more';
    await call(sel => document.querySelector(sel).scrollIntoView({ block: 'nearest' }), more);
    await mouse(more);
    assert.equal(await evaluate("document.querySelectorAll('.wtg-family-track:not([hidden])').length"), 8);
  }
  await writeFile(join(dest, 'olcum.json'), JSON.stringify(evidence, null, 2) + '\n');
  console.log('8/8 yüzey; her genişlikte 10 ölçüm');
}
