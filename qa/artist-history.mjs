import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {id} from './discovery-fixture.mjs';

export async function testArtistHistory({send, evaluate: ev, poll, load, tag, dest, key, opened}) {
  const panel = '.wtg-info-artist-panel:not([hidden])';
  const heading = `${panel} .wtg-artist-heading`;
  const name = `${heading} .wtg-artist-name`;
  const back = `${panel} .wtg-artist-back`;
  const scroll = `${panel} .wtg-artist-scroll`;
  const artist = '.wtg-info-artist-tile:first-child .wtg-info-artist';
  const related = n => `${panel} .wtg-info-related-artist[data-artist-uri="spotify:artist:${id(n)}"]`;
  const q = JSON.stringify;
  const one = selector => `document.querySelector(${q(selector)})`;
  const box = selector => ev(`${one(selector)}.getBoundingClientRect().toJSON()`);
  const focused = selector => ev(`document.activeElement.matches(${q(selector)})`);
  const canBack = () => ev(`(() => { const e = ${one(back)}; return !!e && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility === 'visible'; })()`);
  const title = () => ev(`${one(name)}?.textContent`);
  const click = async selector => {
    const target = await ev(`(() => {
      const el = ${one(selector)};
      if (!el) return null;
      el.scrollIntoView({block:'nearest'});
      const b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
      window.historyTestClick = false;
      el.addEventListener('click', e => { window.historyTestClick = e.isTrusted; }, {once:true});
      return {x,y,hit:el.contains(document.elementFromPoint(x,y))};
    })()`);
    assert.ok(target?.hit, `Fare hedefi görünür olmalı: ${selector} (${q(target)})`);
    const {x,y} = target;
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});
    assert.equal(await ev('window.historyTestClick'),true,`Gerçek fare tıklaması: ${selector}`);
  };
  const capture = async file => {
    const r = await box(panel);
    const clip = {x:Math.floor(r.x),y:Math.floor(r.y),width:Math.floor(r.width),height:Math.floor(r.height),scale:1};
    const {data} = await send('Page.captureScreenshot',{format:'png',clip});
    await writeFile(join(dest,`${file}.png`),Buffer.from(data,'base64'));
  };
  const waitRelated = (n = 801) => poll(() => ev(`!!${one(related(n))}`));
  const resize = (width,height) => send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  const setup = async (width,height) => {
    await resize(width,height);
    await load('pointer-panel-history');
    await click(tag);
    await poll(() => ev(`!!${one(artist)} && !document.querySelector('.wtg-info-card [aria-busy]')`));
    await click(artist);
    await waitRelated();
  };
  const A = 'Midnight Circuit', B = 'The Mothers Of Invention';
  await setup(900,800);
  assert.equal(await title(),A);
  assert.equal(await canBack(),false,'İlk açılışta geri düğmesi yok');
  await ev(`window.historyTestPanel = ${one(panel)}`);
  await click(related(801));
  assert.equal(await title(),B);
  assert.equal(await canBack(),true,'Geçmişli gezinmede geri düğmesi var');
  assert.equal(await ev(`window.historyTestPanel === ${one(panel)}`),true,'Panel yerinde kalır');
  assert.deepEqual(await ev('qa.routes'),[],'Benzer sanatçı profil rotasına gitmez');
  assert.ok((await box(back)).right < (await box(heading)).left,'Geri düğmesi başlığın solunda');
  assert.equal(await focused(heading),true);
  await key('Tab','Tab',9);
  assert.equal(await focused(back),true,'Başlıktan sonraki ilk Tab geri düğmesi');
  await waitRelated(802);
  if (!process.env.WTG_QA_HISTORY_NO_IMAGES) await capture('01-benzer-sanatci');
  await resize(900,470);
  const r = await box(scroll);
  await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:r.left+r.width/2,y:r.top+r.height/2,deltaY:250,deltaX:0});
  await poll(() => ev(`${one(scroll)}.scrollTop > 0`));
  await click(back);
  await waitRelated();
  assert.equal(await title(),A,'Geri tıklaması önceki sanatçıya döner');
  assert.equal(await canBack(),false,'Son geri adımından sonra düğme gizli');
  assert.equal(await focused(heading),true,'Geri dönüş odağı dönülen sanatçı başlığında');
  assert.equal(await ev(`${one(scroll)}.scrollTop`),0,'Geri dönüşte kaydırma sıfır');
  await resize(900,800);
  if (!process.env.WTG_QA_HISTORY_NO_IMAGES) await capture('02-geri-donuldu');

  const beforeRepeat = await ev('qa.panelCalls.length');
  await click(artist); // Same Spotify ID, dispatched through the real grid button.
  assert.equal(await ev('qa.panelCalls.length'),beforeRepeat,'Aynı sanatçı için yeniden istek yok');
  assert.equal(await title(),A);
  assert.equal(await canBack(),false,'Aynı sanatçı art arda geçmişe eklenmez');
  assert.deepEqual(await ev(`(() => {
    const e = ${one(related(801))}, icon = e.lastElementChild, r = icon.getBoundingClientRect();
    return [e.getAttribute('aria-label'),e.title,e.tagName,e.hasAttribute('href'),icon.classList.contains('wtg-info-related-icon-panel'),icon.getAttribute('aria-hidden'),r.width > 0 && getComputedStyle(icon).visibility === 'visible'];
  })()`),[`${B} panelini aç`,`${B} panelini aç`,'BUTTON',false,true,'true',true]);

  const visited = [A];
  for (let n = 801; n <= 811; n++) {
    await waitRelated(n);
    await click(related(n));
    visited.push(await title());
  }
  assert.equal(new Set(visited).size,12);
  const returned = [];
  while (await canBack()) {
    assert.ok(returned.length < 10,'Geçmiş en çok 10 geri adımı tutar');
    await click(back);
    returned.push(await title());
  }
  assert.deepEqual(returned,visited.slice(1,-1).reverse(),'En eski sanatçı atılır; kalan 10 adım ters sırada');
  await click(`${panel} .wtg-artist-close`);
  assert.equal(await ev(`!!${one(panel)}`),false);
  assert.equal(await focused(artist),true);

  await click(artist);
  await waitRelated();
  await click(related(801));
  await click(`${panel} .wtg-artist-close`);
  await click(artist);
  assert.equal(await canBack(),true,'× yalnız görünürlüğü kapatır; geçmiş korunur');
  await click(back);
  assert.equal(await title(),B,'Izgaradan açıkça seçilen sanatçı geri alınabilir');
  assert.equal(await canBack(),true,'× öncesindeki geçmiş korunur');
  await click(back);
  assert.equal(await title(),A,'× öncesindeki geçmişe geri dönülür');
  // Start a fresh session for the independent keyboard shortcut assertions.
  await setup(900,800);
  await click(related(801));
  await waitRelated(802);
  await click(related(802));
  for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key:'ArrowLeft',code:'ArrowLeft',windowsVirtualKeyCode:37,modifiers:1});
  assert.equal(await title(),B,'Alt+Left bir adım geri');
  assert.equal(await focused(heading),true);
  await key('Backspace','Backspace',8);
  assert.equal(await title(),A,'Backspace bir adım geri');
  assert.equal(await canBack(),false);
  await key('Escape','Escape',27);
  assert.equal(await ev(`!!${one(panel)}`),false);
  assert.equal(await focused(artist),true);
  assert.deepEqual(await ev('[qa.routes, qa.errors, qa.fullPlayback]'),[[],[],[]]);

  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await setup(320,650);
  await click(related(801));
  assert.equal(await title(),B);
  assert.equal(await canBack(),true);
  const p = await box(panel), h = await box(heading), x = await box(`${panel} .wtg-artist-close`);
  assert.ok(h.left > p.left && h.right < x.left && h.width > 0,'320 px: başlık ve kontroller çakışmaz');
  await click(back);
  assert.equal(await title(),A);
  assert.equal(await canBack(),false);
  assert.equal(await focused(heading),true);
  assert.equal(opened.length,0);
  await writeFile(join(dest,'history.json'),JSON.stringify({visited,returned,dropped:visited[0],wide:true,drawer320:true,routes:0,playback:0},null,2)+'\n');
  console.log('Panel geçmişi kabulü geçti: 900 px + 320 px · 11 ileri / 10 geri · gerçek fare ve klavye · rota 0');
}
