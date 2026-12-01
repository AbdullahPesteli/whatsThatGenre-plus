import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {id} from './discovery-fixture.mjs';

export async function testArtistChurn({send, evaluate: ev, poll, load, tag, dest, key}) {
  const card = '.wtg-info-card';
  const panel = '.wtg-info-artist-panel:not([hidden])';
  const grid = `${card} .wtg-info-artist`;
  const related = `${panel} .wtg-info-related-artist[data-artist-uri="spotify:artist:${id(801)}"]`;
  const close = `${panel} .wtg-artist-close`;
  const back = `${panel} .wtg-artist-back:not([hidden])`;
  const status = `${panel} .wtg-artist-content [role="status"]`;
  const retry = `${panel} .wtg-artist-content button.wtg-info-artists-retry`;
  const A = 'Midnight Circuit', B = 'The Mothers Of Invention';
  const q = JSON.stringify;
  const one = selector => `document.querySelector(${q(selector)})`;
  const exists = selector => ev(`!!${one(selector)}`);
  const title = () => ev(`${one(`${panel} .wtg-artist-name`)}?.textContent`);
  const calls = () => ev(`qa.panelCalls.map(({uri}) => uri.slice(-3))`);
  const debug = () => ev('window.__wtgPanelDebug');
  async function pointer(selector) {
    const point = await ev(`(() => {
      const el = ${one(selector)};
      if (!el) return null;
      el.scrollIntoView({block:'nearest'});
      const r = el.getBoundingClientRect(), x = r.x + r.width/2, y = r.y + r.height/2;
      qa.hit = [];
      el.addEventListener('click', e => qa.hit.push(e.isTrusted), {once:true});
      return {x,y,hit:el.contains(document.elementFromPoint(x,y))};
    })()`);
    assert.ok(point?.hit, `Görünür fare hedefi: ${selector} (${q(point)})`);
    const {x,y} = point;
    for (const type of ['mousePressed','mouseReleased'])
      await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
    assert.ok((await ev('qa.hit')).includes(true), `Gerçek fare tıklaması: ${selector}`);
  }
  async function photo(file) {
    if (process.env.WTG_QA_CHURN_NO_IMAGES) return;
    const r = await ev(`${one(panel)}.getBoundingClientRect().toJSON()`);
    const {data} = await send('Page.captureScreenshot',{format:'png',clip:{x:r.x,y:r.y,width:r.width,height:r.height,scale:1}});
    await writeFile(join(dest,`${file}.png`),Buffer.from(data,'base64'));
  }
  async function open(mode, enableDebug = true, width = 1000) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await load(mode);
    await ev(`localStorage.${enableDebug ? `setItem('wtg:debug','1')` : `removeItem('wtg:debug')`}`);
    await pointer(tag);
    await poll(() => exists(grid));
    await pointer(grid);
    await poll(() => exists(related));
    assert.equal(await title(),A);
  }
  await open('pointer-panel-history');
  const churn = await ev(`(() => {
    qa.originalCard = ${one(card)};
    qa.originalPanel = ${one(panel)};
    qa.originalCard.replaceWith(qa.originalCard.cloneNode(true));
    return {oldCardConnected:qa.originalCard.isConnected, newCard:qa.originalCard !== ${one(card)}};
  })()`);
  assert.deepEqual(churn,{oldCardConnected:false,newCard:true});
  assert.equal(await title(),A,'Yeniden çizimden sonra, tıklama öncesi seçilen sanatçı görünür');
  await photo('01-churn-oncesi-tik');
  await pointer(related);
  const outcome = await ev(`({title:${one(`${panel} .wtg-artist-name`)}?.textContent, samePanel:qa.originalPanel === ${one(panel)}, originalHidden:qa.originalPanel.hidden, trusted:qa.hit.includes(true), calls:qa.panelCalls.map(({uri}) => uri.slice(-3))})`);
  console.log('Churn ölçümü:',JSON.stringify({churn,outcome}));
  assert.equal(outcome.title,B,'Popup yeniden çiziminden sonra gerçek tıklama başlığı değiştirmeli');
  assert.equal(outcome.samePanel,true,'Kopya değil asıl panel aynı yerde açık');
  assert.equal(await exists(back),true);
  await poll(() => exists(`${panel} .wtg-artist-bio`));
  await photo('02-churn-sonrasi-tik');
  if (process.env.WTG_QA_CHURN_ONLY) return;

  await pointer(back);
  await poll(() => exists(related));
  // Also exercise a redraw of the contents without replacing the card itself.
  await ev(`(() => {
    const c = ${one(card)};
    c.replaceChildren(...Array.from(c.childNodes, n => n.cloneNode(true)));
  })()`);
  assert.equal(await ev(`qa.originalPanel === ${one(panel)}`),true,'Kart içi yeniden çizimde de asıl panel korunmalı');
  const afterBack = await calls();
  await ev(`(() => {
    const row = ${one(related)};
    qa.repeatedRow = row.cloneNode(true);
    row.replaceWith(row.cloneNode(true));
  })()`);
  await pointer(related);
  assert.equal(await title(),B,'Klonlanan benzer satırda delegasyon çalışmalı');
  await poll(() => exists(`${panel} .wtg-info-artist-related-list`));
  // A stale row can be replayed by the host between the two native clicks.
  await ev(`${one(`${panel} .wtg-info-artist-related-list`)}.prepend(qa.repeatedRow)`);
  await pointer(related);
  assert.deepEqual(await calls(),[...afterBack,'801'],'Aynı sanatçıya iki gerçek tıklama tek istek');
  await pointer(back);
  assert.equal(await title(),A);
  assert.equal(await exists(back),false,'Aynı sanatçı için tek geçmiş adımı');
  assert.equal((await debug()).click,3,'Sayaç, yinelenen gerçek tıklamayı da kaydeder');
  await pointer('.spicetify-popup-title');
  assert.equal(await title(),A,'Panel dışı tıklama paneli açık bırakır');
  assert.equal(await ev('qa.hides'),0);
  await ev(`document.addEventListener('keydown', e => { if(e.key === 'Escape') qa.escTrusted=e.isTrusted; },{capture:true,once:true})`);
  await key('Escape','Escape',27);
  assert.equal(await exists(panel),false);
  assert.equal(await ev('qa.escTrusted'),true);
  assert.equal((await debug()).dismiss.escape,1);
  assert.equal(await ev(`document.activeElement === ${one(grid)}`),true,'Churn sonrası odak canlı açıcıya döner');
  await pointer(grid);
  await pointer(close);
  assert.equal(await exists(panel),false);
  assert.equal((await debug()).dismiss.close,1);
  const navigation = await debug();

  await open('pointer-panel-churn-error');
  await pointer(related);
  assert.equal(await title(),B);
  assert.equal(await ev(`${one(`${panel} .wtg-artist-content`)}?.getAttribute('aria-busy')`),'true');
  assert.equal(await ev(`document.querySelectorAll('${panel} .wtg-info-artist-skeleton').length`),3);
  await ev('qa.releasePanelError()');
  const failure = await ev(`({message:${one(status)}?.textContent, retry:${one(retry)}?.textContent, open:!!${one(panel)}})`);
  assert.deepEqual(failure,{message:'Sanatçı bilgisi yüklenemedi · ',retry:'Yeniden dene',open:true},'Veri hatası panelde görünür ve yeniden denenebilir olmalı');
  await photo('03-panel-hatasi');
  await pointer(retry);
  await poll(() => exists(`${panel} .wtg-artist-bio`));
  assert.deepEqual(await calls(),['101','801','801']);
  assert.equal(await title(),B);
  assert.equal((await debug()).refetch,1);
  assert.equal(await exists(back),true);
  const retryDebug = await debug();

  // Removal and reinsertion across one sample cannot dismiss. Removal after
  // that really detaches the popup; inspect the retained node, not a query
  // whose result is already empty just because the host was detached.
  await open('pointer-panel-history');
  await ev(`(() => {qa.root=document.querySelector('generic-modal'); qa.panel=${one(panel)}; qa.root.remove(); })()`);
  await ev(`new Promise(resolve => setTimeout(resolve, 525))`);
  assert.equal(await ev('qa.panel.hidden'),false,'Bir kopuk ölçüm paneli kapatmaz');
  await ev('document.body.append(qa.root)');
  assert.equal(await title(),A);
  await ev(`new Promise(resolve => setTimeout(resolve, 525))`);
  await pointer('.spicetify-popup-closeBtn');
  await poll(() => ev('qa.panel.hidden'));
  assert.equal((await debug()).dismiss['popup-detached'],1);
  const finish = await debug();

  await open('pointer-panel-history',false,600);
  assert.equal(await debug(),undefined,'Üretimde debug kapalı');
  const shade = `${card} .wtg-artist-backdrop:not([hidden])`;
  // Drawer leaves only a narrow strip exposed; click near the left edge.
  const r = await ev(`${one(shade)}.getBoundingClientRect().toJSON()`);
  const x = r.left + 3, y = r.top + r.height/2;
  assert.equal(await ev(`document.elementFromPoint(${x},${y}) === ${one(shade)}`),true);
  for (const type of ['mousePressed','mouseReleased'])
    await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
  assert.equal(await exists(panel),false);
  assert.deepEqual(await ev('[qa.routes,qa.errors,qa.fullPlayback]'),[[],[],[]]);
  await writeFile(join(dest,'artist-churn.json'),JSON.stringify({churn,outcome,navigation,failure,retry:retryDebug,detached:finish},null,2)+'\n');
  console.log('Panel churn kabulü geçti: gerçek fare, Esc, ×, backdrop, çift niyet, yeniden deneme ve iki kopuk ölçüm.');
}
