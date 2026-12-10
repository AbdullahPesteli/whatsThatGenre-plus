// 2.60.0 showcase frames: four real screenshots of the built dist, captured
// headlessly at 1280 CSS px with deviceScaleFactor 2 (the CLI equivalent of
// --force-device-scale-factor=2). Nothing here touches the product bundle; the
// host chrome around Spotify's own areas is a fixture, while the surfaces inside
// the frames are the extension's real DOM and the genre copy / neighbour rows
// come from the same fixture catalog the dist reads through its source chain.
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

  await load('pointer-family-chips-wide', 'Dance');
  await poll(() => evaluate(`document.querySelector('.wtg-shelf')?.dataset.state === 'collapsed' && document.querySelectorAll('.wtg-shelf-bar .genre-tag').length >= 1`), 8000);
  await evaluate(SHELL_COPY);
  await poll(() => evaluate(`document.querySelector('.wtg-shelf-bar')?.getBoundingClientRect().height === 32`), 4000);

  const capsule = await evaluate(`(() => {
    const text = (q) => document.querySelector(q)?.textContent.trim() ?? null;
    const box = (q) => document.querySelector(q)?.getBoundingClientRect();
    const bar = box('.wtg-shelf-bar');
    const panel = box('.wtg-shelf');
    const playbar = box('.Root__now-playing-bar');
    return {
      state: document.querySelector('.wtg-shelf').dataset.state,
      genre: text('.wtg-shelf-bar .genre-tag'),
      genreTitle: document.querySelector('.wtg-shelf-bar .genre-tag')?.title ?? null,
      neighbors: text('.wtg-shelf-bar .wtg-family-all'),
      source: text('.wtg-shelf-bar .genre-source-badge'),
      toggle: document.querySelector('.wtg-shelf-bar .wtg-shelf-toggle')?.getAttribute('aria-label') ?? null,
      bar: bar && { left: Math.round(bar.left), top: bar.top, width: Math.round(bar.width * 10) / 10, height: bar.height },
      panelBottom: panel?.bottom,
      playbarTop: playbar?.top,
      dpr: devicePixelRatio,
    };
  })()`);
  assert.equal(capsule.state, 'collapsed', '01: the flyout must rest collapsed');
  assert.equal(capsule.genre, 'Dance', '01: genre pill');
  assert.match(capsule.genreTitle, /Source: /, '01: the pill carries the provider title');
  assert.equal(capsule.neighbors, 'Komşular', '01: neighbours pill');
  assert.ok(capsule.source && capsule.source.length > 2, '01: micro source');
  assert.ok(capsule.bar.width <= 240, `01: the capsule stays <= 240 px (${capsule.bar.width})`);
  assert.equal(capsule.bar.height, 32, '01: capsule height');
  assert.equal(capsule.bar.left, 16, '01: left anchor 16 px');
  assert.equal(capsule.dpr, 2, '01: deviceScaleFactor 2');
  assert.equal(Math.round(capsule.panelBottom - capsule.playbarTop), -8, '01: the panel rests 8 px above the bar');
  const capCrop = { x: 0, y: Math.round(capsule.bar.top - 52), width: 420, height: 180, scale: 1 };
  const capsuleBytes = await shot('01-flyout-capsule.png', capCrop);

  // S2: the pill opens the flyout — definition, three actions, four neighbours.
  await evaluate(`document.querySelector('.wtg-shelf-bar .genre-tag').click()`);
  await poll(() => evaluate(`document.querySelector('.wtg-shelf')?.dataset.state === 'open'`), 8000);
  await poll(() => evaluate(`document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row').length === 4 && !document.querySelector('.wtg-shelf-nbrs[aria-busy]')`), 8000);
  await poll(() => evaluate(`Boolean(document.querySelector('.wtg-shelf-desc')?.textContent.trim())`), 8000);
  const open = await evaluate(`(() => {
    const text = (q) => document.querySelector(q)?.textContent.trim() ?? null;
    const box = (q) => document.querySelector(q)?.getBoundingClientRect();
    const fly = box('.wtg-shelf-open');
    const cap = box('.wtg-shelf-bar');
    const panel = box('.wtg-shelf');
    return {
      state: document.querySelector('.wtg-shelf').dataset.state,
      title: text('.wtg-shelf-title'),
      desc: text('.wtg-shelf-desc'),
      micro: text('.wtg-shelf-bar .genre-source-badge'),
      actions: [...document.querySelectorAll('.wtg-shelf-acts .wtg-shelf-btn .wtg-shelf-lbl')].map((el) => el.textContent.trim()),
      neighbours: [...document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row')].map((el) => el.title),
      foot: text('.wtg-shelf-more'),
      flyout: fly && { left: Math.round(fly.left), top: fly.top, width: Math.round(fly.width), height: Math.round(fly.height), bottom: fly.bottom },
      capsuleTop: cap?.top,
      panelBottom: panel?.bottom,
      playbarTop: box('.Root__now-playing-bar')?.top,
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  })()`);
  assert.equal(open.state, 'open', '02: the flyout is open');
  assert.equal(open.title, 'Dance', '02: the open head names the genre');
  assert.ok(open.desc && open.desc.length > 20, '02: the definition is drawn');
  assert.deepEqual(open.actions, ['Radyo', 'Komşular', 'Keşfet'], '02: three actions');
  assert.equal(open.neighbours.length, 4, '02: four neighbours');
  assert.equal(open.foot, 'Tümünü aç', '02: the footer opens the genre card');
  assert.equal(open.flyout.width, 360, '02: S2 is 360 px');
  assert.equal(open.flyout.left, 16, '02: S2 keeps the 16 px left anchor');
  assert.equal(Math.round(open.capsuleTop - open.flyout.bottom), 8, '02: the flyout sits 8 px above the capsule');
  assert.equal(Math.round(open.panelBottom - open.playbarTop), -8, '02: the panel rests 8 px above the bar');
  assert.equal(open.overflow, 0, '02: the flyout never pushes the page sideways');

  const openCrop = { x: 0, y: Math.round(open.flyout.top - 24), width: 560, height: 456, scale: 1 };
  const openBytes = await shot('02-flyout-open.png', openCrop);
  // The social card takes the same state as a full-width band.
  const socialClip = { x: 0, y: Math.round(open.flyout.top - 16), width: 720, height: 800 - Math.round(open.flyout.top - 16), scale: 1 };
  const socialBytes = await shot('social-flyout.png', socialClip);

  // S3: Komşular grows the same flyout right; the genre list sits on the left.
  await evaluate(`document.querySelector('.wtg-shelf-acts .wtg-shelf-btn:nth-child(2)').click()`);
  await poll(() => evaluate(`document.querySelector('.wtg-shelf')?.dataset.state === 'deep'`), 8000);
  await poll(() => evaluate(`document.querySelectorAll('.wtg-shelf-nl .wtg-shelf-row').length === 5 && !document.querySelector('.wtg-shelf-nl[aria-busy]')`), 8000);
  await poll(() => evaluate(`document.querySelectorAll('.wtg-shelf-g').length > 1`), 8000);
  const deep = await evaluate(`(() => {
    const text = (q) => document.querySelector(q)?.textContent.trim() ?? null;
    const box = (q) => document.querySelector(q)?.getBoundingClientRect();
    const fly = box('.wtg-shelf-deep');
    const cap = box('.wtg-shelf-bar');
    const panel = box('.wtg-shelf');
    const cols = [...document.querySelectorAll('.wtg-shelf-deep .wtg-shelf-col')].filter((c) => c.getBoundingClientRect().width > 0);
    return {
      state: document.querySelector('.wtg-shelf').dataset.state,
      title: text('.wtg-shelf-title'),
      flyout: fly && { left: Math.round(fly.left), top: fly.top, width: Math.round(fly.width), height: Math.round(fly.height), bottom: fly.bottom },
      columns: cols.map((c) => Math.round(c.getBoundingClientRect().width)),
      listHead: text('.wtg-shelf-genres .wtg-shelf-col-h'),
      listHeadTransform: (() => { const el = document.querySelector('.wtg-shelf-genres .wtg-shelf-col-h'); return el ? getComputedStyle(el).textTransform : null; })(),
      genres: [...document.querySelectorAll('.wtg-shelf-g')].map((el) => el.querySelector('.wtg-shelf-g-name')?.textContent.trim()),
      selected: text('.wtg-shelf-g[aria-selected="true"] .wtg-shelf-g-name'),
      rows: [...document.querySelectorAll('.wtg-shelf-nl .wtg-shelf-row')].map((el) => el.title),
      capsuleTop: cap?.top,
      panelBottom: panel?.bottom,
      playbarTop: box('.Root__now-playing-bar')?.top,
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  })()`);
  assert.equal(deep.state, 'deep', '03: the flyout is wide');
  assert.equal(deep.flyout.width, 560, '03: S3 is 560 px');
  assert.equal(deep.flyout.left, 16, '03: S3 grows right from the same left edge');
  assert.equal(deep.columns.length, 2, '03: two columns');
  assert.match(deep.listHead, /^Türler\d+$/, '03: the left column is headed Türler + count');
  assert.equal(deep.listHeadTransform, 'uppercase', '03: the heading is drawn TÜRLER');
  assert.ok(deep.genres.length > 1 && deep.selected === deep.title, '03: the selected genre is listed');
  assert.equal(deep.rows.length, 5, '03: five neighbours');
  assert.equal(Math.round(deep.capsuleTop - deep.flyout.bottom), 8, '03: the flyout sits 8 px above the capsule');
  assert.equal(Math.round(deep.panelBottom - deep.playbarTop), -8, '03: the panel rests 8 px above the bar');
  assert.equal(deep.overflow, 0, '03: no sideways push');
  const deepCrop = { x: 0, y: Math.round(deep.flyout.top - 24), width: 760, height: 456, scale: 1 };
  const deepBytes = await shot('03-flyout-wide.png', deepCrop);

  // 04: the genre column's «Tür kartı →» opens the card built from the same
  // fixture data (2.77: the footer's «Tümünü aç» grows a column, not a modal).
  await evaluate(`document.querySelector('.wtg-shelf-more').click()`);
  await poll(() => evaluate(`!!document.querySelector('.wtg-col[data-kind="genre"]')`), 8000);
  assert.equal(await evaluate(`document.querySelectorAll('generic-modal').length`), 0, '04: no modal from the footer');
  await poll(() => evaluate(`[...document.querySelectorAll('.wtg-col-btn')].some((b) => b.title === 'Tür kartı')`), 8000);
  await evaluate(`[...document.querySelectorAll('.wtg-col-btn')].find((b) => b.title === 'Tür kartı').click()`);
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
      media: document.querySelectorAll('audio,video').length,
      flyoutState: document.querySelector('.wtg-shelf')?.dataset.state,
    };
  })()`);
  assert.equal(card.title, 'Dance', '04: the card names the genre');
  assert.ok(card.artists >= 6, '04: the artist grid is filled from real results');
  assert.ok(card.playlists >= 1, '04: the playlist section is filled');
  assert.equal(card.media, 0, '04: the card plays no audio');
  assert.equal(card.flyoutState, 'deep', '04: the flyout survives under the modal');
  const cardBox = await evaluate(`(() => { const r = document.querySelector('generic-modal .spicetify-popup-container').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, scale: 1 }; })()`);
  const cardBytes = await shot('04-genre-card.png', cardBox);

  const report = {
    version: '2.60.0',
    dist: 'dist/whatsThatGenre-plus.js',
    viewport: { width: 1280, height: 800, deviceScaleFactor: 2 },
    frames: {
      '01-flyout-capsule.png': { bytes: capsuleBytes, capsule, crop: capCrop },
      '02-flyout-open.png': { bytes: openBytes, open, crop: openCrop },
      'social-flyout.png': { bytes: socialBytes, crop: socialClip },
      '03-flyout-wide.png': { bytes: deepBytes, deep, crop: deepCrop },
      '04-genre-card.png': { bytes: cardBytes, card, crop: cardBox },
    },
  };
  await writeFile(join(dest, 'showcase.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`Showcase: 4 frames ${JSON.stringify({ capsule, open, deep, card })}`);
}
