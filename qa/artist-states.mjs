import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { labels, lists } from './discovery-fixture.mjs';

export async function testArtistStates({send, evaluate: ev, poll, load, tag, dest, mouse}) {
  const only = process.env.WTG_QA_ARTIST_CASE;
  const run = (name) => !only || only === name;
  const group = '.wtg-info-main > section:first-of-type';
  const retry = `${group} .wtg-info-artists-retry`;
  const $ = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
  const state = () => ev(`(() => {
    const group = ${$(group)}, heading = group?.querySelector('h3');
    return {
      heading: heading?.getBoundingClientRect().height > 0 ? heading.innerText : null,
      busy: group?.getAttribute('aria-busy') ?? null,
      cells: [...(group?.querySelectorAll('.wtg-info-artist-skeleton') ?? [])].map(cell => {
        const [circle, bar] = cell.children;
        return [circle.offsetWidth, circle.offsetHeight, bar.offsetHeight, getComputedStyle(cell).animationName];
      }),
      message: group?.querySelector('[role=status]')?.innerText ?? null,
      retry: ${$(retry)}?.innerText ?? null,
      artists: [...document.querySelectorAll('.wtg-info-artist')].map(a=>a.ariaLabel),
      lists: [...document.querySelectorAll('section .wtg-info-playlist')].map(a=>a.ariaLabel),
      calls: qa.calls.filter(c=>c.name === 'searchArtists').length,
    };
  })()`);
  const open = async (name) => { await load(`artist-state-${name}`); await mouse(tag); };
  const shot = async (name) => {
    const {data} = await send('Page.captureScreenshot', {format:'png'});
    await writeFile(join(dest, `${name}.png`), Buffer.from(data,'base64'));
  };
  const loading = (s) => {
    assert.equal(s.heading, 'ÖNE ÇIKAN SANATÇILAR', 'visible heading while loading');
    assert.equal(s.busy, 'true');
    assert.deepEqual(s.cells.map(c=>c.slice(0,3)), [[40,40,12],[40,40,12],[40,40,12]], 'three visible skeletons');
    assert.deepEqual(s.artists, []);
  };
  const error = (s, text) => {
    assert.equal(s.heading, 'ÖNE ÇIKAN SANATÇILAR', 'artist section retained after failure');
    assert.equal(s.message, text);
    assert.equal(s.retry, 'Yeniden dene');
    assert.equal(s.busy, null);
    assert.deepEqual(s.cells, []);
    assert.deepEqual(s.artists, []);
    assert.deepEqual(s.lists, lists, 'playlists survive artist failure');
  };
  const measurements = {};
  if (run('loading')) {
    await open('timeout');
    loading(await state());
    await poll(async () => (await state()).lists.length === lists.length);
    const pending = await state();
    assert.ok(pending.cells.every(c=>c[3] !== 'none'));
    await shot('01-iskelet');
    await send('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion', value:'reduce'}]});
    const still = await state();
    loading(still);
    assert.ok(still.cells.every(c=>c[3] === 'none'));
    await send('Emulation.setEmulatedMedia', {features:[]});
    measurements.loading = pending;
  }
  for (const name of ['timeout','reject','graphql','empty']) {
    if (!run(name) && !(name === 'reject' && run('retry'))) continue;
    await open(name);
    await poll(async () => {
      const s = await state();
      return s.calls === 1 && s.busy !== 'true' && s.lists.length === lists.length;
    }, 10000);
    const failed = await state();
    error(failed, name === 'empty' ? 'Bu türde sanatçı bulunamadı' : 'Sanatçılar yüklenemedi');
    const ms = await ev('performance.now() - qa.opened');
    if (name === 'timeout') {
      assert.ok(ms >= 7950 && ms < 9200, `8 s budget: ${ms} ms`);
      await shot('02-hata-yeniden-dene');
    }
    await ev(`document.addEventListener('click', e => {
      if (e.target.matches(${JSON.stringify(retry)})) qa.trustedRetry = e.isTrusted;
    }, {capture:true})`);
    const playlistCalls = () => ev("qa.calls.filter(c=>c.name === 'searchPlaylists').length");
    const before = await playlistCalls();
    await mouse(retry);
    assert.equal(await ev('qa.trustedRetry'), true);
    await poll(() => ev('typeof qa.releaseRetry === "function"').catch(()=>false), 1800)
      .catch(() => assert.fail('retry did not issue a new artist request'));
    const retrying = await state();
    assert.equal(retrying.calls, failed.calls + 1);
    loading(retrying);
    if (name === 'timeout') {
      await ev('qa.releaseLateArtist(); new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
      loading(await state());
    }
    await ev('qa.releaseRetry()');
    await poll(async () => (await state()).artists.length === labels.length);
    const done = await state();
    assert.deepEqual(done.artists, labels);
    assert.deepEqual(done.cells, []);
    assert.equal(done.retry, null);
    assert.equal(done.busy, null);
    assert.deepEqual(done.lists, lists);
    assert.equal(await playlistCalls(), before);
    assert.deepEqual(await ev('qa.errors'), []);
    if (name === 'timeout') {
      await poll(() => ev("[...document.querySelectorAll('.wtg-info-artist img')].every(img=>img.complete && img.naturalWidth>0)"));
      await shot('03-dolu');
    }
    measurements[name] = {ms, before:failed.calls, after:done.calls, playlistsBefore:before, playlistsAfter:await playlistCalls()};
  }
  if (run('playlist-error')) {
    await open('playlist-error');
    await poll(async () => (await state()).artists.length === labels.length);
    assert.deepEqual((await state()).artists, labels);
    assert.deepEqual((await state()).lists, []);
    assert.deepEqual(await ev('qa.errors'), []);
    measurements.playlistError = true;
  }
  if (run('contrast')) {
    await open('reject');
    await poll(() => ev(`Boolean(${$('.wtg-info-attribution')})`));
    const colors = await ev(`(() => {
      const read = (el) => {
        if (!el) return null;
        const color = getComputedStyle(el).color;
        for (let bg = el; bg; bg = bg.parentElement) {
          const background = getComputedStyle(bg).backgroundColor;
          if (background.startsWith('rgb(')) return {color, background};
        }
      };
      return {source:read(${$('.wtg-info-attribution')}), status:read(${$(`${group} [role=status]`)}), retry:read(${$(retry)})};
    })()`);
    const number = (s) => s.match(/[\d.]+/g).map(Number);
    const luminance = (rgb) => rgb.map(x => x / 255).map(x => x <= 0.04045 ? x / 12.92 : ((x+0.055)/1.055)**2.4).reduce((sum,x,i) => sum+x*[0.2126,0.7152,0.0722][i],0);
    for (const [role, entry] of Object.entries(colors)) {
      // The baseline still has a source line, but no status or retry.
      if (!entry && role !== 'source') continue;
      const [r,g,b,alpha=1] = number(entry.color);
      const bg = number(entry.background);
      const fg = [r,g,b].map((c,i) => c*alpha+bg[i]*(1-alpha));
      entry.ratio = (luminance(fg)+0.05)/(luminance(bg)+0.05);
      assert.ok(entry.ratio >= 7, `${role} contrast ${entry.ratio.toFixed(2)} < 7:1`);
      if (role === 'source') assert.ok(alpha >= 0.65);
    }
    measurements.contrast = colors;
  }
  await writeFile(join(dest,'artist-states.json'), JSON.stringify(measurements,null,2)+'\n');
  console.log(JSON.stringify(measurements));
}
