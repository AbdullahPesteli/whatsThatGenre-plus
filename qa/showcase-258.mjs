// 2.58.0 showcase frames: four real screenshots of the built dist, captured
// headlessly at 1280 CSS px with deviceScaleFactor 2 (the CLI equivalent of
// --force-device-scale-factor=2). Nothing here touches the product bundle; the
// host chrome around Spotify's own areas is a fixture, the surfaces inside the
// frames are the extension's real DOM.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const SHELL_COPY = `(() => {
  const name = document.querySelector('.Root__main-view .app-name');
  if (name) name.textContent = 'İyi akşamlar';
  const nav = document.querySelector('.Root__nav-bar');
  if (nav) nav.textContent = 'Kitaplığın';
  const side = document.querySelector('.Root__right-sidebar');
  if (side) side.textContent = 'Şimdi çalıyor';
  // The QA shell's placeholder rows read as skeletons in a screenshot; the
  // product surfaces are what the frame is about.
  document.querySelectorAll('.qa-row').forEach((row) => row.remove());
})()`;

export async function testShowcase({ send, evaluate, poll, load, dest }) {
  await mkdir(dest, { recursive: true });
  const shot = async (file, clip) => {
    const { data } = await send('Page.captureScreenshot', clip ? { format: 'png', clip } : { format: 'png' });
    const bytes = Buffer.from(data, 'base64');
    await writeFile(join(dest, file), bytes);
    return bytes.length;
  };

  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  await load('pointer-family-chips-showcase', 'Dance');
  await poll(() => evaluate(`document.querySelector('.wtg-shelf')?.dataset.state === 'collapsed' && document.querySelectorAll('.wtg-shelf-bar .genre-tag').length === 1`), 8000);
  await evaluate(SHELL_COPY);
  await poll(() => evaluate(`document.querySelector('.wtg-shelf-bar')?.getBoundingClientRect().height === 32`), 4000);

  const row = await evaluate(`(() => {
    const text = (q) => document.querySelector(q)?.textContent.trim() ?? null;
    const box = (q) => document.querySelector(q)?.getBoundingClientRect();
    const more = text('.wtg-shelf-bar .genre-more-chip');
    return {
      state: document.querySelector('.wtg-shelf').dataset.state,
      genre: text('.wtg-shelf-bar .genre-tag'),
      neighbors: text('.wtg-shelf-bar .wtg-family-all'),
      source: text('.wtg-shelf-bar .genre-source-badge'),
      sourceUpper: (() => { const el = document.querySelector('.wtg-shelf-bar .genre-source-badge'); return el ? getComputedStyle(el).textTransform : null; })(),
      moreVisible: (() => { const el = document.querySelector('.wtg-shelf-bar .genre-more-chip'); return Boolean(el) && el.checkVisibility() && el.getBoundingClientRect().width > 0; })(),
      bar: box('.wtg-shelf-bar') && { top: box('.wtg-shelf-bar').top, height: box('.wtg-shelf-bar').height, width: box('.wtg-shelf-bar').width },
      dpr: devicePixelRatio,
    };
  })()`);
  assert.equal(row.state, 'collapsed', '01: the shelf must rest collapsed');
  assert.equal(row.genre, 'Dance', '01: genre pill');
  assert.equal(row.neighbors, 'Komşular', '01: neighbours pill');
  assert.equal(row.source.toLowerCase(), 'itunes', '01: micro source');
  assert.equal(row.sourceUpper, 'uppercase', '01: the source is drawn uppercase');
  assert.equal(row.moreVisible, false, '01: the single genre needs no +N chip');
  assert.equal(row.dpr, 2, '01: deviceScaleFactor 2');
  const collapsedBytes = await shot('01-shelf-collapsed.png', { x: 0, y: row.bar.top - 8, width: 1280, height: 120, scale: 1 });

  // S2: the pill opens the shelf — description, three actions, three neighbours.
  await evaluate(`document.querySelector('.wtg-shelf-bar .genre-tag').click()`);
  await poll(() => evaluate(`document.querySelector('.wtg-shelf')?.dataset.state === 'open'`), 8000);
  await poll(() => evaluate(`document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row').length === 3 && !document.querySelector('.wtg-shelf-nbrs[aria-busy]')`), 8000);
  const open = await evaluate(`(() => {
    const text = (q) => document.querySelector(q)?.textContent.trim() ?? null;
    return {
      state: document.querySelector('.wtg-shelf').dataset.state,
      title: text('.wtg-shelf-title'),
      desc: text('.wtg-shelf-desc'),
      src: text('.wtg-shelf-src'),
      actions: [...document.querySelectorAll('.wtg-shelf-acts .wtg-shelf-btn .wtg-shelf-lbl')].map((el) => el.textContent.trim()),
      neighbours: [...document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row')].map((el) => el.querySelector('.wtg-shelf-tx b')?.textContent.trim()),
      height: document.querySelector('.wtg-shelf').getBoundingClientRect().height,
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  })()`);
  assert.equal(open.state, 'open', '02: the shelf is open');
  assert.equal(open.title, 'Dance', '02: the open head names the genre');
  assert.ok(open.desc && open.desc.length > 20, '02: the definition is drawn');
  assert.match(open.src, /Kaynak · iTunes/, '02: the source line is drawn');
  assert.deepEqual(open.actions, ['Radyo', 'Komşular', 'Keşfet'], '02: three actions');
  assert.equal(open.neighbours.length, 3, '02: three neighbours');
  assert.equal(open.overflow, 0, '02: the shelf never pushes the page sideways');
  const openBytes = await shot('02-shelf-open.png', { x: 0, y: row.bar.top - 8, width: 1280, height: 200, scale: 1 });
  // The social card needs the shelf without the sliver of host content under it.
  const socialBytes = await shot('social-shelf.png', { x: 0, y: row.bar.top - 8, width: 1280, height: 176, scale: 1 });

  // S3: Keşfet opens the genre card built from the same fixture data.
  await evaluate(`document.querySelector('.wtg-shelf-explore').click()`);
  await poll(() => evaluate(`Boolean(document.querySelector('generic-modal .wtg-info-card'))`), 8000);
  await poll(() => evaluate(`(() => {
    const card = document.querySelector('generic-modal .wtg-info-card');
    return card && !card.querySelector('[aria-busy]') && card.querySelectorAll('.wtg-info-artist').length > 0;
  })()`), 12000);
  await poll(() => evaluate(`[...document.querySelectorAll('generic-modal .wtg-info-card img')].every((img) => img.complete && img.naturalWidth > 0)`), 8000);
  const card = await evaluate(`(() => {
    const el = document.querySelector('generic-modal .wtg-info-card');
    return {
      title: el.querySelector('h2')?.textContent.trim(),
      artists: el.querySelectorAll('.wtg-info-artist').length,
      playlists: el.querySelectorAll('.wtg-info-playlist').length,
      summary: el.querySelector('.wtg-design-summary')?.textContent.trim().slice(0, 80),
      media: document.querySelectorAll('audio,video').length,
    };
  })()`);
  assert.equal(card.title, 'Dance', '03: the card names the genre');
  assert.ok(card.artists >= 6, '03: the artist grid is filled from real results');
  assert.ok(card.playlists >= 1, '03: the playlist section is filled');
  assert.equal(card.media, 0, '03: the card plays no audio');
  const cardBox = await evaluate(`(() => { const r = document.querySelector('generic-modal .spicetify-popup-container').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, scale: 1 }; })()`);
  const cardBytes = await shot('03-genre-card.png', cardBox);

  // 04: the artist line opens the side panel inside the same card.
  await evaluate(`document.querySelector('generic-modal .wtg-info-artist').click()`);
  await poll(() => evaluate(`(() => {
    const panel = document.querySelector('.wtg-info-artist-panel:not([hidden])');
    return Boolean(panel) && panel.querySelectorAll('.wtg-info-related-artist').length > 0 && !panel.textContent.match(/yükleniyor|loading/i);
  })()`), 12000);
  await poll(() => evaluate(`[...document.querySelectorAll('.wtg-info-artist-panel img')].every((img) => img.complete && img.naturalWidth > 0)`), 8000);
  const panel = await evaluate(`(() => {
    const el = document.querySelector('.wtg-info-artist-panel:not([hidden])');
    return {
      name: document.querySelector('generic-modal .wtg-artist-heading')?.textContent.trim(),
      tracks: el.querySelectorAll('.wtg-artist-track').length,
      related: el.querySelectorAll('.wtg-info-related-artist').length,
      overflowing: [...el.querySelectorAll('*')].filter((node) => node.getBoundingClientRect().right > el.getBoundingClientRect().right + 1).length,
    };
  })()`);
  assert.ok(panel.tracks >= 2, '04: the panel lists top tracks');
  assert.ok(panel.related >= 4, '04: the panel lists similar artists');
  assert.equal(panel.overflowing, 0, '04: nothing escapes the panel');
  const panelBox = await evaluate(`(() => { const r = document.querySelector('generic-modal .spicetify-popup-container').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, scale: 1 }; })()`);
  const panelBytes = await shot('04-artist-panel.png', panelBox);

  const report = {
    version: '2.58.0',
    dist: 'dist/whatsThatGenre-plus.js',
    viewport: { width: 1280, height: 800, deviceScaleFactor: 2 },
    frames: {
      '01-shelf-collapsed.png': { bytes: collapsedBytes, row },
      '02-shelf-open.png': { bytes: openBytes, open },
      'social-shelf.png': { bytes: socialBytes },
      '03-genre-card.png': { bytes: cardBytes, card },
      '04-artist-panel.png': { bytes: panelBytes, panel },
    },
  };
  await writeFile(join(dest, 'showcase.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`Showcase: 4 frames ${JSON.stringify({ row, open, card, panel })}`);
}
