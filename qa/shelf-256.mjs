// 2.56 shelf ROW contract: filled genre pill / bordered "Komşular" pill /
// micro source, measured in headless Chromium against the built dist.
// Three tiers, one system: 12/16 600 .96 filled pill, 12/16 500 .88 bordered
// pill, 10/16 700 .08em uppercase .50 micro text. Gaps 8 / 8 / 10, inset 16.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

const LEVEL = {
  type: { size: 12, line: 16, weight: 600, alpha: 0.96 },
  neighbors: { size: 12, line: 16, weight: 500, alpha: 0.88 },
  source: { size: 10, line: 16, weight: 700, alpha: 0.5, spacing: 0.8 },
};
const GAPS = { tagToDot: 8, dotToNeighbors: 8, neighborsToSource: 10, left: 16 };
const SURFACE = { strip: 'rgb(11, 11, 11)', edge: 0.08 };

/** Alpha channel of an `rgba()` / `rgb()` computed colour. */
const alphaOf = (value) => {
  const match = /^rgba?\(([^)]+)\)$/.exec(String(value).trim());
  assert.ok(match, `unreadable colour: ${value}`);
  const parts = match[1].split(/[,/]/).map((x) => x.trim());
  return parts.length > 3 ? Number(parts[3]) : 1;
};

/** Minimal 8-bit PNG reader (Chrome screenshots are RGB or RGBA, no interlace). */
function decodePng(buffer) {
  assert.equal(buffer.toString('ascii', 1, 4), 'PNG', 'screenshot is not a PNG');
  let at = 8;
  let width = 0;
  let height = 0;
  let depth = 8;
  let type = 6;
  const chunks = [];
  while (at < buffer.length) {
    const length = buffer.readUInt32BE(at);
    const name = buffer.toString('ascii', at + 4, at + 8);
    const data = buffer.subarray(at + 8, at + 8 + length);
    if (name === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      depth = data[8];
      type = data[9];
      assert.equal(data[12], 0, 'interlaced PNG is not supported');
    }
    if (name === 'IDAT') chunks.push(data);
    at += 12 + length;
    if (name === 'IEND') break;
  }
  assert.equal(depth, 8, `PNG bit depth ${depth}`);
  const channels = type === 6 ? 4 : type === 2 ? 3 : type === 0 ? 1 : 0;
  assert.ok(channels, `PNG colour type ${type}`);
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = width * channels;
  const out = Buffer.alloc(width * height * 4);
  const previous = Buffer.alloc(stride);
  let src = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[src++];
    const line = raw.subarray(src, src + stride);
    src += stride;
    const row = Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? row[x - channels] : 0;
      const b = previous[x];
      const c = x >= channels ? previous[x - channels] : 0;
      let value = line[x];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      row[x] = value & 0xff;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const i = x * channels;
      out[o] = row[i];
      out[o + 1] = channels > 1 ? row[i + 1] : row[i];
      out[o + 2] = channels > 2 ? row[i + 2] : row[i];
      out[o + 3] = channels === 4 ? row[i + 3] : 255;
    }
    row.copy(previous);
  }
  return {
    width,
    height,
    pixel: (x, y) => {
      const cx = Math.min(width - 1, Math.max(0, Math.round(x)));
      const cy = Math.min(height - 1, Math.max(0, Math.round(y)));
      const o = (cy * width + cx) * 4;
      return [out[o], out[o + 1], out[o + 2]];
    },
  };
}

/** Runs in the page: the row as the browser lays it out, and the strip under it. */
function measureRow() {
  const q = (selector) => document.querySelector(selector);
  const shelf = q('.wtg-shelf');
  const bar = q('.wtg-shelf-bar');
  const tags = [...document.querySelectorAll('.wtg-shelf-bar .genre-tag')];
  const shown = (el) => el.checkVisibility() && el.getBoundingClientRect().width > 0;
  const tag = tags.find(shown);
  const neighbors = q('.wtg-shelf-bar .wtg-family-all');
  const source = q('.wtg-shelf-bar .genre-source-badge');
  const more = q('.wtg-shelf-bar .genre-more-chip');
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  };
  const text = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    return { left: r.left, right: r.right, width: r.width, cy: r.top + r.height / 2 };
  };
  const style = (el, props) => {
    const c = getComputedStyle(el);
    return Object.fromEntries(props.map((p) => [p, c[p]]));
  };
  if (!shelf || !bar || !tag || !neighbors || !source) return null;
  const barBox = box(bar);
  const tagBox = box(tag);
  const nBox = box(neighbors);
  const sBox = box(source);
  const barStyle = style(bar, ['height', 'paddingLeft', 'paddingRight', 'borderBottomWidth', 'borderBottomColor', 'columnGap']);
  const edge = Number.parseFloat(barStyle.borderBottomWidth) || 0;
  const tagStyle = style(tag, ['backgroundColor', 'color', 'fontSize', 'lineHeight', 'fontWeight', 'borderRadius', 'paddingLeft', 'borderTopWidth']);
  const nStyle = style(neighbors, ['backgroundColor', 'color', 'fontSize', 'lineHeight', 'fontWeight', 'borderRadius', 'paddingLeft', 'borderTopWidth', 'borderTopStyle', 'borderTopColor']);
  const sStyle = style(source, ['color', 'fontSize', 'lineHeight', 'fontWeight', 'letterSpacing', 'textTransform']);
  const dot = getComputedStyle(neighbors, '::before');
  const border = Number.parseFloat(nStyle.borderTopWidth) || 0;
  // The dot is the ::before of the bordered pill: 12px left of its padding
  // box, which is 1px inside the 1px border.
  const dotBox = {
    left: nBox.left + border - 12,
    width: Number.parseFloat(dot.width),
    height: Number.parseFloat(dot.height),
    cy: nBox.cy,
  };
  dotBox.right = dotBox.left + dotBox.width;
  const shownTags = tags.filter(shown).map(box);
  return {
    state: shelf.dataset.state,
    bar: { ...barBox, ...barStyle, inner: { top: barBox.top, bottom: barBox.bottom - edge } },
    strip: style(shelf, ['backgroundColor', 'borderBottomWidth', 'backgroundImage']),
    tag: { ...tagBox, ...tagStyle, text: text(tag) },
    neighbors: { ...nBox, ...nStyle, text: text(neighbors) },
    source: { ...sBox, ...sStyle, text: text(source) },
    more: more && shown(more) ? { ...box(more), text: text(more).width } : null,
    tags: shownTags,
    dot: { ...dotBox, position: dot.position, borderRadius: dot.borderRadius, backgroundColor: dot.backgroundColor },
    count: shownTags.length,
  };
}

const near = (actual, expected, tolerance, label) => {
  const ok = Math.abs(actual - expected) <= tolerance;
  assert.ok(ok, `${label}: ${actual} vs ${expected} (±${tolerance})`);
};

/** The whole 2.56 row contract; every message names what a mutant broke. */
function checkRow(row, computed, gaps) {
  assert.ok(row, 'shelf row is missing');

  // Strip + edge.
  assert.equal(row.strip.backgroundColor, SURFACE.strip, 'the strip is not #0b0b0b');
  assert.equal(row.strip.backgroundImage, 'none', 'the strip carries an image');
  assert.equal(row.bar.borderBottomWidth, '1px', 'the strip has no 1px bottom edge');
  near(alphaOf(row.bar.borderBottomColor), SURFACE.edge, 0.02, 'strip bottom edge alpha');
  assert.equal(row.strip.borderBottomWidth, '0px', 'the shelf root draws a second edge under the panel');
  near(Number.parseFloat(row.bar.height), 32, 0.5, 'the strip is not 32px');

  // Tier 1: filled genre pill.
  near(alphaOf(row.tag.backgroundColor), 0.1, 0.01, 'genre pill background alpha');
  near(alphaOf(row.tag.color), LEVEL.type.alpha, 0.04, 'genre pill text alpha');
  assert.equal(row.tag.fontSize, `${LEVEL.type.size}px`, 'genre pill font-size');
  assert.equal(row.tag.lineHeight, `${LEVEL.type.line}px`, 'genre pill line-height');
  assert.equal(row.tag.fontWeight, String(LEVEL.type.weight), 'genre pill font-weight');
  assert.equal(row.tag.borderRadius, '999px', 'genre pill radius');
  near(row.tag.height, 20, 0.5, 'genre pill height');
  assert.equal(row.tag.paddingLeft, '9px', 'genre pill horizontal padding');
  assert.equal(row.tag.borderTopWidth, '0px', 'genre pill carries a border');

  // Tier 2: bordered "Komşular" pill.
  near(alphaOf(row.neighbors.backgroundColor), 0, 0.01, 'Komşular background is not transparent');
  assert.equal(row.neighbors.borderTopWidth, '1px', 'Komşular has no 1px border');
  near(alphaOf(row.neighbors.borderTopColor), 0.16, 0.02, 'Komşular border alpha');
  near(alphaOf(row.neighbors.color), LEVEL.neighbors.alpha, 0.04, 'Komşular text alpha');
  assert.equal(row.neighbors.fontSize, `${LEVEL.neighbors.size}px`, 'Komşular font-size');
  assert.equal(row.neighbors.lineHeight, `${LEVEL.neighbors.line}px`, 'Komşular line-height');
  assert.equal(row.neighbors.fontWeight, String(LEVEL.neighbors.weight), 'Komşular font-weight');
  assert.equal(row.neighbors.borderRadius, '999px', 'Komşular radius');
  near(row.neighbors.height, 20, 0.5, 'Komşular height');
  assert.equal(row.neighbors.paddingLeft, '9px', 'Komşular horizontal padding');

  // Tier 3: micro source.
  assert.equal(row.source.fontSize, `${LEVEL.source.size}px`, 'source font-size');
  assert.equal(row.source.lineHeight, `${LEVEL.source.line}px`, 'source line-height');
  assert.equal(row.source.fontWeight, String(LEVEL.source.weight), 'source font-weight');
  assert.equal(row.source.textTransform, 'uppercase', 'source is not uppercase');
  near(Number.parseFloat(row.source.letterSpacing), LEVEL.source.spacing, 0.05, 'source letter-spacing');
  near(alphaOf(row.source.color), LEVEL.source.alpha, 0.05, 'source text alpha');

  // The dot between tier 1 and tier 2.
  assert.equal(row.dot.position, 'absolute', 'the separator is not a positioned dot');
  near(row.dot.width, 3, 0.5, 'separator width');
  near(row.dot.height, 3, 0.5, 'separator height');
  near(alphaOf(row.dot.backgroundColor), 0.25, 0.05, 'separator alpha');

  // Gaps: 8 / 8 / 10, inset 16.
  const gapTagDot = row.dot.left - row.tag.right;
  const gapDotNeighbors = row.neighbors.left - row.dot.right;
  const gapNeighborsSource = row.source.left - row.neighbors.right;
  near(gapTagDot, GAPS.tagToDot, 1, 'genre → dot gap');
  near(gapDotNeighbors, GAPS.dotToNeighbors, 1, 'dot → Komşular gap');
  near(gapNeighborsSource, GAPS.neighborsToSource, 1, 'Komşular → source gap');
  near(row.tag.left, GAPS.left, 1, 'row left inset');
  gaps.push({ state: row.state, tagToDot: gapTagDot, dotToNeighbors: gapDotNeighbors, neighborsToSource: gapNeighborsSource, left: row.tag.left });

  // Vertical: every item sits in the middle of the 32px band.
  const center = (row.bar.top + row.bar.inner.bottom) / 2;
  for (const [name, el] of [['genre', row.tag], ['Komşular', row.neighbors], ['source', row.source]]) {
    near(el.cy, center, 1, `${name} is not centred in the band`);
    near(el.text.cy, center, 1, `${name} text is not centred in the band`);
  }
  near(row.dot.cy, center, 1, 'separator is not centred in the band');

  computed.push({
    state: row.state,
    strip: { background: row.strip.backgroundColor, edge: row.bar.borderBottomColor },
    genre: { background: row.tag.backgroundColor, color: row.tag.color, fontSize: row.tag.fontSize, lineHeight: row.tag.lineHeight, fontWeight: row.tag.fontWeight, radius: row.tag.borderRadius, height: row.tag.height, paddingX: row.tag.paddingLeft },
    komsular: { background: row.neighbors.backgroundColor, borderWidth: row.neighbors.borderTopWidth, borderColor: row.neighbors.borderTopColor, color: row.neighbors.color, fontSize: row.neighbors.fontSize, lineHeight: row.neighbors.lineHeight, fontWeight: row.neighbors.fontWeight, radius: row.neighbors.borderRadius, height: row.neighbors.height, paddingX: row.neighbors.paddingLeft },
    source: { color: row.source.color, fontSize: row.source.fontSize, lineHeight: row.source.lineHeight, fontWeight: row.source.fontWeight, letterSpacing: row.source.letterSpacing, textTransform: row.source.textTransform },
    separator: { width: row.dot.width, height: row.dot.height, radius: row.dot.borderRadius, background: row.dot.backgroundColor },
    centers: { band: center, genre: row.tag.cy, komsular: row.neighbors.cy, source: row.source.cy, genreText: row.tag.text.cy, komsularText: row.neighbors.text.cy, sourceText: row.source.text.cy },
  });
}

/** The measured pixels must show three surfaces, not one. */
function checkPixels(png, row, crop) {
  const mean = ([r, g, b]) => (r + g + b) / 3;
  const strip = png.pixel(4, 8);
  const pill = png.pixel(row.tag.left - crop.x + 4, row.tag.cy - crop.y);
  const edgeColumn = [];
  for (let dx = -2; dx <= 3; dx += 1) edgeColumn.push(png.pixel(row.neighbors.left - crop.x + dx, row.neighbors.cy - crop.y));
  const brightest = edgeColumn.map(mean).sort((a, b) => b - a)[0];
  const borderRow = png.pixel(row.tag.cx - crop.x, row.bar.inner.bottom - crop.y);
  const dot = png.pixel(row.dot.left + 1 - crop.x, row.dot.cy - crop.y);
  assert.ok(Math.abs(mean(pill) - mean(strip)) >= 12, `the genre pill fill is not distinguishable from the strip: pill ${pill} vs strip ${strip}`);
  assert.ok(brightest - mean(strip) >= 12, `the Komşular border is not visible against the strip: edge ${brightest} vs strip ${mean(strip)}`);
  assert.ok(mean(dot) - mean(strip) >= 6, `the separator dot is not visible: dot ${dot} vs strip ${strip}`);
  assert.ok(mean(borderRow) - mean(strip) >= 5, `the strip's bottom edge is not painted: ${borderRow} vs ${strip}`);
  return { strip, pill, komsularBorder: Math.round(brightest), dot, edge: borderRow };
}

const SETTLE = (evaluate, poll) => async (state) =>
  poll(() => evaluate(`document.querySelector('.wtg-shelf')?.dataset.state === ${JSON.stringify(state)}`), 8000);

export async function testShelfRow({ send, evaluate, poll, load, dest }) {
  const shotOnly = Boolean(process.env.WTG_QA_SHELF_ROW_SHOT_ONLY);
  const prefix = process.env.WTG_QA_SHELF_ROW_SHOT ?? 'after';
  const settle = SETTLE(evaluate, poll);
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  // One genre + Komşular + an Apple Music source: Jack's live frame.
  await load('pointer-family-chips-itunes', 'Electronic');
  await poll(() => evaluate(`document.querySelector('.wtg-shelf')?.dataset.state === 'collapsed' && Boolean(document.querySelector('.wtg-shelf-bar .wtg-family-all'))`), 8000);
  const row = await evaluate(`(${measureRow})()`);
  assert.ok(row, 'shelf row is missing');
  assert.equal(row.state, 'collapsed', 'the row is measured on the resting shelf');
  assert.equal(row.count, 1, 'the measured row must show exactly one genre pill');

  const crop = { x: Math.round(row.tag.left) - GAPS.left, y: Math.round(row.bar.top), width: 700, height: 44 };
  const shot = await send('Page.captureScreenshot', { format: 'png', clip: { ...crop, scale: 1 } });
  const png = decodePng(Buffer.from(shot.data, 'base64'));
  assert.equal(png.width, 700, 'crop width');
  assert.equal(png.height, 44, 'crop height');
  await writeFile(join(dest, `${prefix}-700x44.png`), Buffer.from(shot.data, 'base64'));
  const full = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(dest, `${prefix}-1280-row.png`), Buffer.from(full.data, 'base64'));

  if (shotOnly) {
    await writeFile(join(dest, `${prefix}-row.json`), JSON.stringify(row, null, 2) + '\n');
    console.log(`Row crop: ${prefix}-700x44.png`);
    return;
  }

  const computed = [];
  const gaps = [];
  checkRow(row, computed, gaps);
  const pixels = checkPixels(png, row, crop);

  // Two genres keep the rhythm: pill → pill 8, pill → +N 8, +N → Komşular 8.
  await load('pointer-family-chips-six', 'Reggae');
  await poll(() => evaluate(`document.querySelector('.wtg-shelf')?.dataset.state === 'collapsed' && document.querySelectorAll('.wtg-shelf-bar .genre-tag').length === 6`), 8000);
  const pair = await evaluate(`(${measureRow})()`);
  assert.equal(pair.count, 2, 'two genre pills are drawn');
  assert.ok(pair.more, 'the +N chip is missing next to two pills');
  near(pair.more.height, 20, 0.5, '+N chip height');
  near(pair.tags[1].left - pair.tags[0].right, 8, 1, 'genre → genre gap');
  near(pair.more.left - pair.tags[1].right, 8, 1, 'genre → +N gap');
  near(pair.dot.left - pair.more.right, 8, 1, '+N → dot gap');
  near(pair.neighbors.left - pair.dot.right, 8, 1, 'dot → Komşular gap');
  await writeFile(join(dest, 'row-eight.json'), JSON.stringify(pair, null, 2) + '\n');

  // The same three tiers sit in the S2 and S3 header rows.
  await evaluate(`document.querySelector('.wtg-shelf-bar .genre-tag').click()`);
  await settle('open');
  await poll(() => evaluate(`Boolean(document.querySelector('.wtg-shelf-src') && document.querySelector('.wtg-shelf-desc'))`), 8000);
  const s2 = await evaluate(`(() => { const c = el => { const s = getComputedStyle(el); return [s.fontSize, s.lineHeight, s.fontWeight, s.letterSpacing, s.color, s.textTransform]; };
    return { source: c(document.querySelector('.wtg-shelf-src')), desc: c(document.querySelector('.wtg-shelf-desc')) }; })()`);

  await evaluate(`document.querySelector('.wtg-shelf-bar .wtg-family-all').click()`);
  await settle('deep');
  await poll(() => evaluate(`Boolean(document.querySelector('.wtg-shelf-col-h') && document.querySelector('.wtg-shelf-sec') && document.querySelector('.wtg-shelf-2nd'))`), 8000);
  const deepShot = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(dest, `${prefix}-deep-six-1280.png`), Buffer.from(deepShot.data, 'base64'));
  const s3 = await evaluate(`(() => { const c = el => { const s = getComputedStyle(el); return [s.fontSize, s.lineHeight, s.fontWeight, s.letterSpacing, s.color, s.textTransform]; };
    return { head: c(document.querySelector('.wtg-shelf-col-h')), section: c(document.querySelector('.wtg-shelf-sec')), secondary: c(document.querySelector('.wtg-shelf-2nd')) }; })()`);

  // Level 2 in the S2 header, level 3 in both header rows.
  assert.deepEqual(s2.desc.slice(0, 3), ['12px', '16px', '500'], 'S2 header second line is not tier 2');
  near(alphaOf(s2.desc[4]), 0.88, 0.04, 'S2 header second line alpha');
  assert.deepEqual(s2.source.slice(0, 4), ['10px', '16px', '700', '0.8px'], 'S2 micro source is not tier 3');
  near(alphaOf(s2.source[4]), 0.5, 0.05, 'S2 micro source alpha');
  assert.equal(s2.source[5], 'uppercase', 'S2 micro source is not uppercase');
  assert.deepEqual(s3.head.slice(0, 4), ['10px', '16px', '700', '0.8px'], 'S3 column head is not tier 3');
  near(alphaOf(s3.head[4]), 0.5, 0.05, 'S3 column head alpha');
  assert.equal(s3.head[5], 'uppercase', 'S3 column head is not uppercase');
  assert.deepEqual(s3.secondary.slice(0, 3), ['12px', '16px', '500'], 'S3 secondary line is not tier 2');
  near(alphaOf(s3.secondary[4]), 0.88, 0.04, 'S3 secondary line alpha');

  // The row is the same bar at every level: one pill keeps 8 / 8 / 10 / 16.
  for (const level of ['open', 'deep']) {
    await load('pointer-family-chips-itunes', 'Electronic');
    await evaluate(`localStorage.setItem('wtg:shelf-state', ${JSON.stringify(level)}); localStorage.setItem('wtg:shelf-pin', '1')`);
    await load('pointer-family-chips-itunes', 'Electronic');
    await settle(level);
    checkRow(await evaluate(`(${measureRow})()`), computed, gaps);
    const panel = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(dest, `${prefix}-${level}-1280.png`), Buffer.from(panel.data, 'base64'));
  }

  await writeFile(join(dest, 'computed-style.json'), JSON.stringify({ version: '2.56.0', rows: computed }, null, 2) + '\n');
  await writeFile(join(dest, 'gaps.json'), JSON.stringify({ spec: GAPS, measured: gaps }, null, 2) + '\n');
  await writeFile(join(dest, 'pixels.json'), JSON.stringify(pixels, null, 2) + '\n');
  await writeFile(join(dest, 'headers.json'), JSON.stringify({ s2, s3 }, null, 2) + '\n');
  console.log(`Row: ${gaps.length} levels measured ${JSON.stringify(gaps)} pixels ${JSON.stringify(pixels)}`);
}
