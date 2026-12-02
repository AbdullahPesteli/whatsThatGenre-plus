import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {id} from './discovery-fixture.mjs';

export async function testPanelState({send,evaluate: ev,poll,load,tag,dest,key}) {
  const q = JSON.stringify;
  const card = '.wtg-info-card';
  const panel = '.wtg-info-artist-panel:not([hidden])';
  const selected = `${panel} .wtg-artist-name`;
  const grid = `${card} .wtg-info-artist`;
  const back = `${panel} .wtg-artist-back:not([hidden])`;
  const scroll = `${panel} .wtg-artist-scroll`;
  const track = `${panel} .wtg-artist-track`;
  const B = 'The Mothers Of Invention';
  const one = css => `document.querySelector(${q(css)})`;
  const title = () => ev(`${one(selected)}?.textContent`);
  const report = {};
  const failures = [];
  async function check(name, run) {
    try { report[name] = await run(); console.log(`PASS ${name}`); }
    catch (error) { failures.push(name); console.error(`FAIL ${name}: ${error.message}`); }
  }
  async function click(css) {
    const point = await ev(`(() => {
      const e=${one(css)}; if (!e) return;
      e.scrollIntoView({block:'nearest'});
      const r=e.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
      qa.trusted=false;
      e.addEventListener('click',event=>{qa.trusted=event.isTrusted},{once:true});
      return {x,y,hit:e.contains(document.elementFromPoint(x,y))};
    })()`);
    assert.ok(point?.hit,`Görünür hedef: ${css}`);
    for (const type of ['mousePressed','mouseReleased'])
      await send('Input.dispatchMouseEvent',{type,x:point.x,y:point.y,button:'left',clickCount:1});
    assert.equal(await ev('qa.trusted'),true,`Gerçek tıklama: ${css}`);
  }
  async function photo(name) {
    if (process.env.WTG_QA_STATE_NO_IMAGES) return;
    await ev('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const {x,y,width,height} = await ev(`${one('.spicetify-popup-container')}.getBoundingClientRect().toJSON()`);
    assert.ok(width > 0 && height > 0);
    const {data} = await send('Page.captureScreenshot',{format:'png',clip:{x,y,width,height,scale:1}});
    await writeFile(join(dest,`${name}.png`),Buffer.from(data,'base64'));
  }
  async function ready() {
    await poll(() => ev(`!!${one(grid)} && !${one(`${card} section[aria-busy]`)}`));
  }
  async function setup() {
    await send('Emulation.setDeviceMetricsOverride',{width:1000,height:590,deviceScaleFactor:1,mobile:false});
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await load('pointer-panel-state');
    await ev(`localStorage.setItem('wtg:debug','1')`);
    await click(tag);
    await ready();
    await click(grid);
    const sib = `${panel} [data-artist-id="${id(801)}"]`;
    await poll(() => ev(`!!${one(sib)}`));
    await click(sib);
    await poll(() => ev(`!!${one(track)}`));
    assert.equal(await title(),B);
  }
  async function closeCard() { await click('.spicetify-popup-closeBtn'); }
  async function reopen() { await click(tag); await ready(); }
  async function scrollDown() {
    // Ensure the wheel has real overflow even with a short artist profile.
    await send('Emulation.setDeviceMetricsOverride',{width:1000,height:380,deviceScaleFactor:1,mobile:false});
    const {x,y,width,height} = await ev(`${one(scroll)}.getBoundingClientRect().toJSON()`);
    assert.ok(await ev(`${one(scroll)}.scrollHeight > ${one(scroll)}.clientHeight`),'Kaydırılabilir panel içeriği');
    await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:x+width/2,y:y+height/2,deltaX:0,deltaY:155});
    return poll(() => ev(`${one(scroll)}.scrollTop`));
  }

  await check('A1 same genre restores artist, back and scroll',async () => {
    await setup();
    const before = await scrollDown();
    await closeCard();
    await reopen();
    assert.equal(await title(),B,'A1: same genre must restore artist');
    await poll(() => ev(`!!${one(track)}`));
    assert.equal(await ev(`${one(scroll)}.scrollTop`),before,'A1: restore scroll after content');
    assert.equal(await ev(`!!${one(back)}`),true);
    const debug = await ev('window.__wtgPanel');
    assert.deepEqual(debug,{open:true,genreId:'house-fixture',artistId:id(801),history:[id(101)]});
    await photo('01-ayni-tur');
    await key('Escape','Escape',27);
    assert.deepEqual(await ev('window.__wtgPanel'),{...debug,open:false});
    await click(grid);
    assert.equal(await title(),'Midnight Circuit');
    await click(`${panel} .wtg-artist-close`);
    assert.deepEqual(await ev('window.__wtgPanel'),{open:false,genreId:'house-fixture',artistId:id(101),history:[id(101),id(801)]});
    return {debug,scrollTop:before};
  });
  await check('A2 different genre removes retained old card and starts closed',async () => {
    await setup();
    await ev(`(() => {
      const display=Spicetify.PopupModal.display;
      qa.retained=${one(card)};
      Spicetify.PopupModal.display=options=>{
        display(options);
        ${one(card)}.after(qa.retained);
      };
    })()`);
    await click('.wtg-info-related button');
    await ready();
    assert.equal(await ev(`document.querySelectorAll('${card}').length`),1,'A2: old genre card must be removed');
    assert.equal(await ev('qa.retained.isConnected'),false);
    assert.equal(await ev(`!!${one(panel)}`),false);
    const debug = await ev('window.__wtgPanel');
    assert.deepEqual(debug,{open:false,genreId:'deep-house-fixture',artistId:null,history:[]});
    await photo('02-farkli-tur');
    return debug;
  });
  await check('B/C playback, blank replacement, retained clone and scroll',async () => {
    await setup();
    const playing = `${track}:last-of-type`;
    await click(playing);
    await poll(() => ev(`${one(playing)}.getAttribute('aria-pressed')==='true'`));
    const before = await scrollDown();
    await ev(`(() => {
      const old=${one(card)}, clone=old.cloneNode(true);
      clone.querySelector('.wtg-artist-name').textContent='STALE DOM';
      old.after(clone);
      qa.staleClone=clone;
      ${one(selected)}.textContent='STALE LIVE DOM';
      ${one(back)}.hidden=true;
      // Replace the host contents entirely, without leaving a request marker.
      old.closest('.spicetify-popup-content').replaceChildren(document.createElement('main'));
    })()`);
    assert.equal(await title(),B,'B/C: blank host content must be rebuilt from model');
    assert.equal(await ev(`${one(scroll)}.scrollTop`),before);
    assert.equal(await ev(`!!${one(back)}`),true);
    assert.equal(await ev(`${one(playing)}.getAttribute('aria-pressed')`),'true');
    await ev(`${one(card)}.after(qa.staleClone)`);
    assert.equal(await ev('qa.staleClone.isConnected'),false,'B: retained clone must be removed');
    const counts = await ev(`['${card}','.wtg-info-artist-panel','${panel}'].map(s=>document.querySelectorAll(s).length)`);
    assert.deepEqual(counts,[1,1,1]);
    const played = await ev('qa.fullPlayback');
    assert.deepEqual(played,[[`spotify:artist:${id(801)}`,`spotify:track:${id(1601)}`]]);
    assert.deepEqual(await ev('[qa.playback,qa.errors,qa.routes]'),[[],[],[]]);
    await photo('03-yeniden-cizim');
    return {counts,played,scrollTop:before};
  });
  await check('TTL: one millisecond before valid, exact expiry closed',async () => {
    await setup();
    await ev(`qa.now=Date.now(); Date.now=()=>qa.now;`);
    // A real navigation refreshes the model's last-use timestamp at fixed time.
    await click(back);
    await poll(() => ev(`!!${one(track)}`));
    await closeCard();
    await ev('qa.now += 1800000 - 1');
    await reopen();
    assert.equal(await title(),'Midnight Circuit','TTL: still valid at 29:59.999');
    await closeCard();
    await ev('qa.now += 1');
    await reopen();
    assert.equal(await ev(`!!${one(panel)}`),false,'TTL: restore must not refresh timestamp');
    return await ev('window.__wtgPanel');
  });
  await writeFile(join(dest,'panel-state.json'),JSON.stringify({report,failures},null,2)+'\n');
  assert.deepEqual(failures,[]);
}
