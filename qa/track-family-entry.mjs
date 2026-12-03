import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function testFamilyEntry({send,evaluate:ev,poll,mouse,base,dest,key}) {
  const chip = '.wtg-family-all';
  const cover = '[data-testid="CoverSlotContainer"]';
  const menu = '.wtg-cover-menu';
  const panel = '.wtg-family-panel:not([hidden])';
  const q = JSON.stringify;
  const count = sel => ev(`document.querySelectorAll(${q(sel)}).length`);
  const selector = n => `${menu} button:nth-child(${n})`;
  const focusIs = sel => ev(`document.activeElement.matches(${q(sel)})`);
  const labels = () => ev(`[...document.querySelectorAll('${menu} [role=menuitem]')].map(x => x.textContent)`);
  const title = sel => ev(`document.querySelector(${q(sel)})?.textContent ?? null`);
  const expected = ['Parçanın ailesi','Radyo başlat','Sanatçı profili'];
  const load = async mode => {
    await send('Page.navigate',{url:`${base}/?mode=pointer-family-${mode}`});
    await poll(()=>ev(`location.search.endsWith(${q('-'+mode)}) && !!document.querySelector('.main-trackInfo-genres')`).catch(()=>false));
  };
  const right = async () => {
    const [x,y] = await ev(`(() => {const r = document.querySelector(${q(cover)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
    for (const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent',{type,button:'right',clickCount:1,x,y});
  };
  const shot = async name => {
    await ev('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
    const {data} = await send('Page.captureScreenshot',{format:'png'});
    await writeFile(join(dest,`${name}.png`),Buffer.from(data,'base64'));
  };
  const wait = async (predicate,message) => {
    await poll(predicate).catch(error => { throw new Error(message,{cause:error}); });
  };
  const cases = {
    async chip() {
      await load('entry');
      assert.equal(await title(chip),'Komşular','A: varsayılan Komşular etiketi');
      const description = 'Bu parçaya yakın sanatçı, parça ve albümler';
      assert.deepEqual(await ev(`(() => {const e = document.querySelector('${chip}'); return [e.title,e.getAttribute('aria-label')];})()`),[description,description]);
      assert.equal(await ev(`document.querySelector('${chip}').getBoundingClientRect().height`),24);
      await shot('01-komsular');
      await mouse(chip);
      await wait(()=>count(panel),'A: Komşular paneli açmadı');
      assert.deepEqual(await ev('qa.routes'),[]);
      assert.equal(await title('.spicetify-popup-title'),'After Hours çevresi');
      await key('Escape','Escape',27);
      assert.equal(await focusIs(chip),true);
      await key('Enter','Enter',13,'\r');
      await wait(()=>count(panel),'A: klavyeyle Komşular paneli açmadı');
      await load('english');
      assert.equal(await title(chip),'Neighbours');
      assert.equal(await ev(`document.querySelector('${chip}').getAttribute('aria-label')`),'Artists, tracks and albums close to this track');
    },
    async variants() {
      for (const [value,tr,en] of [['komşular','Komşular','Neighbours'],['yakini','Yakını','Nearby'],['tumturler','Tüm türler','All genres'],['invalid','Komşular','Neighbours']]) {
        await load('entry');
        await ev(`localStorage.setItem('wtg:family-label',${q(value)})`);
        await load('variant');
        assert.equal(await title(chip),tr,value);
        await load('english');
        assert.equal(await title(chip),en,value);
      }
    },
    async icon() {
      await load('entry');
      assert.equal(await count('.main-trackInfo-genres .wtg-family-trigger, .main-trackInfo-genres button[aria-haspopup=dialog] svg'),0,'B: aile ikonu DOM’da');
    },
    async targets() {
      await load('entry');
      await right();
      assert.deepEqual(await labels(),expected,'C: üç geçerli kapak eylemi');
      await shot('02-kapak-menusu');
      await mouse(selector(1));
      await wait(()=>count(panel),'C: menü aile panelini açmadı');
      assert.equal(await count(menu),0);
      assert.deepEqual(await ev('qa.routes'),[]);
      await shot('03-menuden-aile');
      await key('Escape','Escape',27);
      assert.equal(await focusIs(cover),true);
      await right();
      await mouse(selector(2));
      await wait(()=>ev('qa.familyPlays.length === 1'),'C: Radyo başlat hedefsiz');
      const trackId = '1'.padStart(22,'0');
      assert.deepEqual(await ev('qa.familyPlays'),[`spotify:radio:track:${trackId}`]);
      assert.deepEqual(await ev('qa.familyRadioRequests'),[`/seed_to_playlist/spotify:track:${trackId}`]);
      await right();
      await mouse(selector(3));
      await wait(()=>ev(`document.querySelector('.wtg-info-artist-panel:not([hidden]) .wtg-artist-name')?.textContent === 'Weekend Frequency' && !document.querySelector('.wtg-info-artist-panel [aria-busy=true]')`),'C: sanatçı paneli açılmadı');
      assert.deepEqual(await ev('qa.routes'),[]);
      assert.equal(await ev(`document.querySelector('.wtg-info-related-profile')?.getAttribute('href')`),`spotify:artist:${'9'.padStart(22,'0')}`);
    },
    async keyboard() {
      await load('entry');
      await key('Tab','Tab',9);
      assert.equal(await focusIs(cover),true,'D: kapak Tab odağı almıyor');
      for (const type of ['rawKeyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key:'F10',code:'F10',modifiers:8,windowsVirtualKeyCode:121});
      assert.deepEqual(await labels(),expected,'D: Shift+F10 menüsü');
      assert.equal(await focusIs(selector(1)),true);
      await key('Tab','Tab',9);
      assert.equal(await focusIs(selector(2)),true);
      await key('Tab','Tab',9);
      assert.equal(await focusIs(selector(3)),true);
      await key('Escape','Escape',27);
      assert.equal(await count(menu),0,'D: Esc menüyü kapatmadı');
      assert.equal(await focusIs(cover),true);
      await right();
      await mouse('.app-name');
      assert.equal(await count(menu),0,'C: dış tık menüyü kapatmadı');
      await right();
      await ev('qa.familyChange()');
      await wait(async()=>!(await count(menu)),'C: parça değişince menü kapanmadı');
    },
    async missing() {
      await load('unknown');
      await poll(()=>count('.genre-unavailable'),9500);
      assert.equal(await count(chip),0);
      await right();
      assert.deepEqual(await labels(),expected.slice(1),'E: tür yoksa aile menüde yok');
      await load('none');
      await poll(()=>count('.genre-unavailable'),9500);
      assert.equal(await count(chip),0);
      await right();
      assert.deepEqual(await labels(),[expected[1]],'E: sanatçı kimliği yoksa profil menüde yok');
      await load('invalid');
      await right();
      assert.deepEqual(await labels(),[expected[2]],'E: parça kimliği yoksa radyo ve aile menüde yok');
    },
  };
  const errors = [];
  for (const [name,test] of Object.entries(cases)) {
    if (process.env.WTG_ENTRY_CASE && process.env.WTG_ENTRY_CASE !== name) continue;
    try { await test(); assert.deepEqual(await ev('qa.errors'),[]); console.log(`PASS ${name}`); }
    catch (error) { errors.push(`${name}: ${error.message}`); }
  }
  assert.deepEqual(errors,[]);
}
