import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function testAuditVisual({send, evaluate, poll, load, mouse, tag, dest}) {
  const shot = async name => {
    const {data} = await send('Page.captureScreenshot', {format:'png'});
    await writeFile(join(dest, `${process.env.WTG_VISUAL_LABEL ?? 'aday'}-${name}.png`), Buffer.from(data, 'base64'));
  };
  await load('pointer-badge');
  await shot('bar');
  const badge = await evaluate(`(() => {
    const el = document.querySelector('.genre-source-badge');
    return [getComputedStyle(el).color, getComputedStyle(el,'::before').backgroundColor];
  })()`);
  await load('pointer-full');
  await mouse(tag);
  await poll(() => evaluate(`!!document.querySelector('.wtg-info-playlist-meta') && !!document.querySelector('.wtg-info-artist')`));
  await shot('kart');
  await evaluate(`document.querySelector('.wtg-info-artist').scrollIntoView({block:'center'})`);
  await mouse('.wtg-info-artist');
  await poll(() => evaluate(`!!document.querySelector('.wtg-artist-track')`));
  await mouse('.wtg-artist-track');
  await poll(() => evaluate(`document.querySelector('.wtg-artist-track')?.getAttribute('aria-pressed') === 'true'`));
  await shot('panel');
  const measures = await evaluate(`(() => {
    const style = s => getComputedStyle(document.querySelector(s));
    const section = style('.wtg-info-card section');
    return {
      playing: [style('.wtg-artist-track .wtg-info-related-name').color, style('.wtg-artist-track .wtg-artist-rank').borderInlineStartColor],
      surfaces: [section.backgroundColor, section.borderTopColor, style('.wtg-info-artist-panel').backgroundColor],
      rhythm: [section.paddingTop, style('.wtg-info-playlist').gap, style('.wtg-info-playlist-meta').fontVariantNumeric, style('.wtg-artist-listeners').fontVariantNumeric],
    };
  })()`);
  console.log(JSON.stringify({badge, ...measures}));
  const tests = {
    accent: () => assert.deepEqual([...badge, ...measures.playing], ['rgb(255, 255, 255)','rgb(229, 72, 77)','rgb(255, 255, 255)','rgb(229, 72, 77)']),
    surfaces: () => assert.deepEqual(measures.surfaces,['rgb(30, 30, 30)','rgba(255, 255, 255, 0.12)','rgb(28, 28, 28)']),
    rhythm: () => assert.deepEqual(measures.rhythm,['8px','8px','tabular-nums','tabular-nums']),
  };
  const failures = [];
  for (const [name, check] of Object.entries(tests)) {
    try { check(); console.log(`PASS ${name}`); }
    catch (error) { failures.push(name); console.error(`FAIL ${name}: ${error.message}`); }
  }
  assert.deepEqual(failures, []);
}
