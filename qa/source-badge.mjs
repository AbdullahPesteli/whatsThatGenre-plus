import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const rgb = css => {
  assert.match(css, /^rgba?\(/);
  return css.match(/[\d.]+/g).map(Number);
};
const composite = ([r, g, b, alpha = 1], background, opacity = 1) =>
  [r, g, b].map((value, i) => value * alpha * opacity + background[i] * (1 - alpha * opacity));
const luminance = color => color.map(channel => {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}).reduce((sum, channel, i) => sum + channel * [0.2126, 0.7152, 0.0722][i], 0);

export async function testSourceBadge({send, evaluate, load, dest}) {
  await send('Emulation.setDeviceMetricsOverride', {width: 1000, height: 600, deviceScaleFactor: 3, mobile: false});
  await load('pointer-badge');
  const samples = await evaluate(`(() => {
    const row = document.querySelector('.main-trackInfo-genres');
    const nodes = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    const result = [];
    while (nodes.nextNode()) {
      const text = nodes.currentNode.textContent.trim();
      const el = nodes.currentNode.parentElement;
      if (!text || el.closest('[aria-hidden="true"]') || !el.checkVisibility()) continue;
      const style = getComputedStyle(el);
      const backgroundLayers = [];
      let opacity = 1;
      for (let node = el; node; node = node.parentElement) {
        const computed = getComputedStyle(node);
        opacity *= Number(computed.opacity);
        backgroundLayers.push(computed.backgroundColor);
      }
      result.push({text, badge: el.matches('.genre-source-badge'), color: style.color,
        opacity, size: parseFloat(style.fontSize), weight: Number(style.fontWeight),
        spacing: parseFloat(style.letterSpacing), backgroundLayers});
    }
    return result;
  })()`);
  for (const sample of samples) {
    sample.background = sample.backgroundLayers.map(rgb).reverse().reduce((base, color) => composite(color, base), [255, 255, 255]);
    sample.effective = composite(rgb(sample.color), sample.background, sample.opacity);
    const [low, high] = [luminance(sample.effective), luminance(sample.background)].sort((a,b) => a-b);
    sample.contrast = (high + 0.05) / (low + 0.05);
  }
  const badges = samples.filter(sample => sample.badge);
  assert.equal(badges.length, 1, 'Bir görünür kaynak rozeti bekleniyor');
  const [badge] = badges;
  assert.deepEqual(badge.background, [24, 24, 24], 'Spotify varsayılan oynatıcı zemini');
  const violations = samples.flatMap(({text, size, contrast}) => [
    ...(size >= 10 ? [] : [`${text}: ${size}px < 10px`]),
    ...(contrast >= 7 ? [] : [`${text}: ${contrast.toFixed(2)}:1 < 7:1`]),
  ]);
  await writeFile(join(dest, 'source-badge.json'), JSON.stringify({samples, violations}, null, 2) + '\n');
  assert.deepEqual(violations, [], 'Alt çubuk metinleri: en az 10 px ve 7:1');
  assert.deepEqual([badge.size, badge.color, badge.opacity, badge.weight, badge.spacing],
    [10, 'rgb(255, 255, 255)', 1, 600, 0.2], 'Kaynak rozetinin 10 px / beyaz / tam opak / 600 / .02em sözleşmesi');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.genre-source-badge'),'::before').backgroundColor`), 'rgb(229, 72, 77)', 'Kaynak rozetinde kırmızı aksan noktası');
  const clip = await evaluate(`(() => {
    const el = document.querySelector('.genre-source-badge');
    const r = el.getBoundingClientRect(), row = el.parentElement.getBoundingClientRect();
    return {geometry: {badge: r.toJSON(), row: row.toJSON(), viewport: [innerWidth, innerHeight]},
      visible: r.width > 0 && r.height > 0 && r.left >= row.left && r.right <= row.right &&
      r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
      x: Math.floor(r.left) - 12, y: Math.floor(r.top) - 8,
      width: Math.ceil(r.width) + 25, height: Math.ceil(r.height) + 17, scale: 1};
  })()`);
  const {visible, geometry, ...bounds} = clip;
  assert.ok(visible, `Rozet kırpılmadan görünür: ${JSON.stringify(geometry)}`);
  const {data} = await send('Page.captureScreenshot', {format: 'png', clip: bounds});
  await writeFile(join(dest, 'source-badge.png'), Buffer.from(data, 'base64'));
  console.log(`${badge.text}: ${badge.size}px · ${badge.contrast.toFixed(2)}:1`);
}
