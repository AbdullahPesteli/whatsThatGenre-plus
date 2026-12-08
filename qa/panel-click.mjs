import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export async function testPanelClick({send,evaluate:ev,poll,load,tag,dest}) {
  const card = '.wtg-info-card';
  const panel = '.wtg-info-artist-panel:not([hidden])';
  const title = `${panel} .wtg-artist-name`;
  const row = `${panel} .wtg-info-related-artist`;
  // 2.55: the Komşular chip opens the shelf; the family panel's entry is the
  // first item of the cover menu.
  const cover = '[data-testid^="CoverSlot"]';
  const entry = '.wtg-cover-menu button';
  const menu = async () => {
    await poll(() => exists(cover));
    const [x,y] = await ev(`(() => { const r=${one(cover)}.getBoundingClientRect(); return [r.x+r.width/2,r.y+r.height/2]; })()`);
    for (const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent',{type,button:'right',clickCount:1,x,y});
    await poll(() => exists(entry));
    return ev(`[...document.querySelectorAll(${JSON.stringify(entry)})].map(b => b.textContent)`);
  };
  const one = sel => `document.querySelector(${JSON.stringify(sel)})`;
  const exists = sel => ev(`!!${one(sel)}`);
  const modes = ['steady','clone','click-detach','failure','sample','family','family-empty','family-disabled','family-display-failed'];
  const results = {};
  const errors = [];
  const wait = ms => ev(`new Promise(r => setTimeout(r, ${ms}))`);
  async function click(sel) {
    await poll(() => exists(sel));
    const hit = await ev(`(() => {
      const el = ${one(sel)};
      el.scrollIntoView({block:'nearest'});
      const r=el.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
      qa.trusted=false;
      document.addEventListener('click', e => { qa.trusted=e.isTrusted && e.composedPath().includes(el); }, {capture:true,once:true});
      return {x,y,hit:el.contains(document.elementFromPoint(x,y))};
    })()`);
    assert.ok(hit.hit, `Hedef açık ve tıklanabilir: ${sel}`);
    const {x,y} = hit;
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});
    assert.equal(await ev('qa.trusted'),true,`Gerçek pointer: ${sel}`);
  }
  async function shot(name) {
    if (process.env.WTG_QA_CLICK_NO_IMAGES) return;
    await ev('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
    const {data} = await send('Page.captureScreenshot',{format:'png'});
    await writeFile(join(dest,`${name}.png`),Buffer.from(data,'base64'));
  }
  async function open(mode) {
    await load(mode);
    await ev("localStorage.setItem('wtg:debug','1')");
  }
  const debug = () => ev('window.__wtgPanelDebug');
  for (const mode of modes) {
    if (process.env.WTG_QA_CLICK_CASE && process.env.WTG_QA_CLICK_CASE !== mode) continue;
    try {
      if (mode.startsWith('family')) {
        await open(`pointer-family-${mode === 'family-empty' ? 'empty' : 'entry'}`);
        if (mode === 'family-disabled') await ev('Spicetify.PopupModal.display = undefined');
        if (mode === 'family-display-failed') await ev('Spicetify.PopupModal.display = () => {}');
        const labels = await menu();
        if (mode === 'family-disabled') {
          // Without a modal host the entry is not offered at all, so there is
          // no dead control to click (the chip used to answer with a notice).
          assert.deepEqual(labels,['Radyo başlat']);
          results[mode] = {labels, entry:(await debug())?.family ?? null, errors:await ev('qa.errors')};
          assert.deepEqual(results[mode].errors,[]);
          continue;
        }
        assert.equal(labels[0],'Parçanın ailesi');
        await click(entry);
        if (mode === 'family') await poll(() => exists('.wtg-family-track'));
        else if (mode === 'family-empty' || mode === 'family-display-failed') await poll(() => ev('qa.familyNotices.length === 1'),7000);
        const trace = await ev(`({trusted:qa.trusted, panel:!!${one(panel)}, graphqlCalls:qa.familyCalls.length, notices:qa.familyNotices, entry:window.__wtgPanelDebug?.family ?? null, routes:qa.routes, errors:qa.errors})`);
        results[mode] = trace;
        assert.equal(trace.panel, mode === 'family');
        assert.deepEqual(trace.routes,[]);
        assert.deepEqual(trace.errors,[]);
        assert.equal(trace.entry?.calls,1,'Komşular işleyicisi bir çağrı kaydetmeli');
        assert.equal(trace.entry?.last, {family:'opened','family-empty':'empty','family-disabled':'disabled','family-display-failed':'error'}[mode]);
        continue;
      }
      await open(mode === 'failure' ? 'pointer-panel-churn-error' : 'pointer-panel-history');
      if (mode === 'sample') await ev(`(() => {
        const set = window.setInterval;
        qa.samples = 0;
        window.setInterval = (fn, ms, ...args) => set(ms === 500 ? (...rest) => {
          fn(...rest);
          qa.samples++;
        } : fn, ms, ...args);
      })()`);
      await click(tag);
      await click(`${card} .wtg-info-artist`);
      await poll(() => exists(row));
      assert.equal(await ev(`${one(title)}.textContent`),'Midnight Circuit');
      assert.equal(await ev(`${one(panel)}.getBoundingClientRect().left > ${one(`${card} .wtg-info-main`)}.getBoundingClientRect().left`),true,'Sağ kolon');
      await ev(`qa.panel=${one(panel)}; qa.card=${one(card)}; qa.root=document.querySelector('generic-modal'); qa.overlay=[];`);
      if (mode === 'sample') {
        const before = await debug();
        await ev('qa.root.remove(); qa.nextSample=qa.samples+1');
        await poll(() => ev('qa.samples === qa.nextSample'));
        const oneSample = await ev('qa.panel.hidden');
        await ev('document.body.append(qa.root); qa.nextSample=qa.samples+1');
        assert.equal(oneSample,false,'Tek kopuk ölçüm paneli kapattı');
        await poll(() => ev('qa.samples === qa.nextSample'));
        assert.deepEqual((await debug()).dismiss,before.dismiss);
        await ev('qa.root.remove()');
        await poll(() => ev('qa.panel.hidden'),1600);
        results[mode]={oneSample,afterTwo:(await debug()).dismiss};
        assert.equal(results[mode].afterTwo['popup-detached'],1);
        continue;
      }
      if (mode === 'clone') {
        await ev('qa.card.replaceWith(qa.card.cloneNode(true))');
        assert.equal(await ev(`qa.card === ${one(card)} && qa.panel === ${one(panel)}`),true);
      }
      // Spicetify CLI v2.46.7 popup.js: bubble-time containment, not composedPath.
      // The panel synchronously removes the clicked row when drawing the skeleton.
      await ev(`qa.root.querySelector('.GenericModal__overlay').addEventListener('click', e => {
        const inside=qa.root.querySelector('.GenericModal').contains(e.target);
        qa.overlay.push({inside, defaultPrevented:e.defaultPrevented});
        if (!inside) Spicetify.PopupModal.hide();
      });`);
      if (mode === 'click-detach') await ev(`document.addEventListener('click', () => {
        qa.root.remove();
        setTimeout(() => document.body.append(qa.root), 50);
      }, {capture:true,once:true});`);
      if (mode === 'steady') await shot('01-once');
      const before = await debug();
      await click(row);
      if (mode === 'failure' && await exists(panel)) {
        assert.equal(await ev(`${one(`${panel} .wtg-artist-content`)}.getAttribute('aria-busy')`),'true');
        assert.equal(await ev(`document.querySelectorAll('${panel} .wtg-info-artist-skeleton').length`),3);
        await poll(() => ev('typeof qa.releasePanelError === "function"'));
        await ev('qa.releasePanelError()');
        await poll(() => exists(`${panel} .wtg-info-artists-retry`));
      }
      await wait(1120);
      const after = await debug();
      const state = await ev(`({title:${one(title)}?.textContent ?? null, open:qa.panel.isConnected && !qa.panel.hidden, retry:${one(`${panel} .wtg-info-artists-retry`)}?.textContent ?? null, overlay:qa.overlay, hides:qa.hides, requests:qa.panelCalls.map(x=>x.uri.slice(-3)), errors:qa.errors})`);
      results[mode] = {...state, click:after.click-before.click, select:after.select-before.select, dismiss:after.dismiss};
      assert.equal(results[mode].click,1,'Benzer satır işleyicisi bir kez çağrılmalı');
      assert.equal(state.open,true,'Benzer satır paneli kapattı');
      assert.equal(state.title,'The Mothers Of Invention','Benzer satır yeni başlığı çizmedi');
      assert.deepEqual(state.overlay,[],'Benzer satır host overlay dinleyicisine kabardı');
      assert.deepEqual(after.dismiss,before.dismiss,'Benzer satır dismiss çağırdı');
      assert.deepEqual(state.errors,[]);
      if (mode === 'failure') {
        assert.equal(state.retry,'Yeniden dene');
        await shot('03-hata');
        await click(`${panel} .wtg-info-artists-retry`);
        await poll(() => exists(`${panel} .wtg-artist-bio`));
        const retried=await debug();
        assert.equal(retried.refetch,after.refetch+1);
        assert.deepEqual(retried.dismiss,before.dismiss);
        results[mode].refetch = retried.refetch-after.refetch;
      }
      if (mode === 'steady') await shot('02-sonra');
    } catch (error) {
      errors.push(error);
      console.error(`FAIL ${mode}: ${error.message}`);
    }
  }
  console.log(JSON.stringify(results,null,2));
  await writeFile(join(dest,'panel-click.json'),JSON.stringify(results,null,2)+'\n');
  if (errors.length) throw new AggregateError(errors,'Yan panel / Komşular kabulü');
}
