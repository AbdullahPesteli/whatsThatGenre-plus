import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {id} from './discovery-fixture.mjs';

export async function testArtistSidebar({send, evaluate: ev, poll, load, tag, dest, key, opened}) {
  const shell = '.spicetify-popup-container';
  const card = '.wtg-info-card';
  const left = '.wtg-info-main';
  const panel = '.wtg-info-artist-panel:not([hidden])';
  const body = `${panel} .wtg-artist-scroll`;
  const backdrop = '.wtg-artist-backdrop';
  const artist = '.wtg-info-artist-tile:first-child .wtg-info-artist';
  const track = `${panel} .wtg-artist-track`;
  const related = `${panel} .wtg-info-related-artist`;
  const close = `${panel} .wtg-artist-close`;
  const profile = `${panel} .wtg-info-related-profile`;
  const q = JSON.stringify;
  const count = sel => ev(`document.querySelectorAll(${q(sel)}).length`);
  const focus = sel => ev(`document.activeElement.matches(${q(sel)})`);
  const box = sel => ev(`document.querySelector(${q(sel)})?.getBoundingClientRect().toJSON()`);
  const near = (a,b,label) => assert.ok(Math.abs(a-b) < 1, `${label}: ${a} ≠ ${b}`);
  const capture = async name => {
    const {data} = await send('Page.captureScreenshot',{format:'png'});
    await writeFile(join(dest,`${name}.png`),Buffer.from(data,'base64'));
  };
  const click = async (sel, xFraction = .5) => {
    const {x,y,hit} = await ev(`(() => {
      const e = document.querySelector(${q(sel)});
      e.scrollIntoView({block:'nearest'});
      const r = e.getBoundingClientRect(), x = r.left + r.width * ${xFraction}, y = r.top + r.height/2;
      window.sidebarTrusted = false;
      document.addEventListener('click', evt => { window.sidebarTrusted = evt.isTrusted && e.contains(evt.target); }, {capture:true,once:true});
      return {x,y,hit:e.contains(document.elementFromPoint(x,y)), actual:document.elementFromPoint(x,y)?.className};
    })()`);
    assert.ok(hit, `pointer hit ${sel}: ${await ev('[innerWidth,innerHeight]')} @ ${x},${y}`);
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});
    assert.equal(await ev('window.sidebarTrusted'),true,`trusted click ${sel}`);
  };
  const wheel = async (sel, deltaY) => {
    const r = await box(sel);
    await ev(`window.sidebarWheel = false; document.querySelector(${q(sel)}).addEventListener('wheel', e => {window.sidebarWheel=e.isTrusted}, {once:true})`);
    await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:r.x+r.width/2,y:r.y+r.height/2,deltaY,deltaX:0});
    await poll(() => ev('window.sidebarWheel'));
  };
  const resize = (width,height) => send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  const setup = async (width,height) => {
    await resize(width,height);
    await load('pointer-full');
    await click(tag);
    await poll(async () => await count(artist) && !(await count(`${card} [aria-busy]`)));
    await ev(`document.querySelector(${q(artist)}).scrollIntoView({block:'nearest'})`);
    const before = await box(shell);
    const beforeCard = await box(card);
    await click(artist);
    await poll(async () => await count(track) === 5);
    return {before,beforeCard,after:await box(shell)};
  };
  const scenario = process.env.WTG_QA_SIDEBAR;
  if (scenario !== 'drawer') {
    const {before,beforeCard,after} = await setup(900,800);
    console.log('900×800 / kart önce, sonra:',before.width,before.height,after.width,after.height);
    near(after.height,before.height,'Sabit kart yüksekliği');
    near((await box(card)).height,beforeCard.height,'İç kart yüksekliği');
    near(after.height,752,'Viewport yükseklik tavanı');
    const c = await box(card), p = await box(panel), l = await box(left);
    assert.ok(l && p && p.left >= l.right - .5 && Math.abs(p.top-l.top)<1,'Panel alt değil, sağ kolon');
    const style = (sel, prop) => ev(`getComputedStyle(document.querySelector(${q(sel)}))[${q(prop)}]`);
    assert.equal(await ev(`(() => {let e=document.querySelector(${q(left)});while(e){const bg=getComputedStyle(e).backgroundColor;if(bg !== 'rgba(0, 0, 0, 0)')return bg;e=e.parentElement;}})()`),'rgb(24, 24, 24)','Sol yüzeyin görünür zemini');
    assert.equal(await style(panel,'backgroundColor'),'rgb(32, 32, 32)','Sağ yüzey');
    assert.equal(p.left-l.right,12,'Gutter: DOM kenarları');
    near(p.width,340,'Sağ kolon'); near(l.width,420,'Sol kolon (900px viewport, doğal kart genişliği)');
    near(after.width,772,'Geniş kart'); near(p.height,c.height,'Sağ kolon kart yüksekliği');
    assert.equal(await style(panel,'borderLeft'),'1px solid rgba(255, 255, 255, 0.12)');
    assert.equal(await style(body,'paddingInlineStart'),'16px');
    assert.equal(await style(`${panel} .wtg-artist-header`,'position'),'sticky');
    assert.equal(await style(`${panel} .wtg-artist-header`,'boxShadow'),'none');
    assert.equal(await ev(`document.querySelector(${q(panel)}).getAttribute('role')`),'complementary');
    assert.equal(await ev(`document.querySelector(${q(panel)}).getAttribute('aria-label')`),'Midnight Circuit paneli');
    if (scenario === 'geometry') return;
    await capture('01-genis');
    if (scenario === 'focus' || scenario === 'all') {
      // Header heading is intentionally focused on entry. Follow the native Tab order through a full loop.
      const sequence = [...Array(5).fill(track), ...Array(6).fill(related), `${panel} .wtg-info-related-more`, `${panel} .wtg-artist-radio`, profile, close, track];
      for (const sel of sequence) {
        await key('Tab','Tab',9);
        assert.equal(await focus(sel),true,`Tab panel içinde: ${sel}`);
      }
      for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key:'Tab',code:'Tab',windowsVirtualKeyCode:9,modifiers:8});
      assert.equal(await focus(close),true,'Shift+Tab ters yönde sarar');
      await click(`${shell} .spicetify-popup-title`);
      await key('Tab','Tab',9);
      assert.equal(await focus(track),true,'Kart başlığına tıklama Tab odağını panel dışına kaçırmaz');
      if (scenario === 'focus') return;
    }
    await click(`${track}:first-of-type`);
    assert.deepEqual(await ev('qa.fullPlayback'),[[`spotify:artist:${id(101)}`,`spotify:track:${id(501)}`]]);
    assert.deepEqual(await ev('qa.routes'),[]);
    assert.equal(await ev(`document.querySelector(${q(track)}).getAttribute('aria-pressed')`),'true');
    await capture('04-calan-satir');
    await click(`${track}:first-of-type`);
    assert.deepEqual(await ev('qa.playback'),[['pause']]);
    const list = `${panel} .wtg-info-artist-related-list`;
    assert.ok(/^\d+(\.\d+)?px$/.test(await ev(`getComputedStyle(document.querySelector(${q(list)})).gridTemplateColumns`)),'Tek sütun');
    await click(`${panel} .wtg-info-related-more`);
    assert.equal(await count(related),40);
    const head = `${panel} .wtg-artist-header`, foot = `${panel} .wtg-artist-actions`;
    const h = await box(head), f = await box(foot), b = await box(body);
    assert.ok(f.bottom <= after.bottom + .5 && b.height > 0, `Panel eylemleri ve kaydırma alanı kartın içinde: ${q({after,c,p,h,f,b})}`);
    const scroll = sel => ev(`document.querySelector(${q(sel)}).scrollTop`);
    const leftTop = await scroll(left), beforeScroll = await scroll(body);
    await wheel(body,340);
    await poll(async () => await scroll(body) > beforeScroll);
    assert.equal(await scroll(left),leftTop);
    assert.equal(await ev('scrollY'),0);
    near((await box(shell)).top,after.top,'Kart konumu sabit');
    near((await box(body)).top,b.top,'Kaydırma alanı sabit');
    near((await box(head)).top,h.top,'Başlık sabit'); near((await box(foot)).top,f.top,'Eylemler sabit');
    await poll(() => ev(`getComputedStyle(document.querySelector(${q(head)})).borderBottomColor === 'rgba(255, 255, 255, 0.12)'`));
    assert.equal(await style(head,'borderBottomWidth'),'1px');
    assert.equal(await style(head,'boxShadow'),'none');
    await capture('03-kaydirilmis');
    await writeFile(join(dest,'panel-measurements.json'),JSON.stringify({gutter:p.left-l.right,left:[Math.floor(l.left+3),Math.floor(l.top+3)],right:[Math.floor(p.right-3),Math.floor(p.top+3)],scroll:[beforeScroll,await scroll(body)],headerHairline:await style(head,'borderBottomColor')},null,2)+'\n');
    await click(`${panel} .wtg-info-related-more`);
    assert.equal(await count(related),6);
    await ev(`window.sidebarBefore = document.querySelector(${q(panel)})`);
    await click(related);
    await poll(() => ev(`document.querySelector(${q(panel)}).getAttribute('aria-label') === 'The Mothers Of Invention paneli'`));
    assert.equal(await ev(`window.sidebarBefore === document.querySelector(${q(panel)})`),true);
    assert.deepEqual(await ev('qa.routes'),[]);
    await key('Escape','Escape',27);
    assert.equal(await count(panel),0);
    assert.equal(await focus(artist),true);
    near((await box(shell)).width,before.width,'Kapanınca tek kolon');
    assert.equal(await count('audio,video'),0);
    assert.equal(opened.length,0);
  }
  if (scenario === 'all' || scenario === 'drawer') {
    const {before,after} = await setup(420,800);
    const p = await box(panel), c = await box(card);
    near(before.height,after.height,'Drawer kartı uzatmıyor');
    near(before.width,after.width,'Drawer kartı genişletmiyor');
    await poll(async () => Math.abs((await box(panel)).right-c.right)<.1);
    near((await box(panel)).right,c.right,'Drawer sağ kenar'); near(p.width,Math.min(340,c.width*.92),'Drawer genişliği');
    near(p.height,c.height,'Drawer yüksekliği');
    const drawerStyle = await ev(`(() => {const p=getComputedStyle(document.querySelector(${q(panel)})); return [p.borderLeft,p.animationDuration,p.animationTimingFunction]})()`);
    assert.deepEqual(drawerStyle,['1px solid rgba(255, 255, 255, 0.12)','0.16s','ease-out']);
    assert.equal(await ev(`getComputedStyle(document.querySelector(${q(backdrop)})).backgroundColor`),'rgba(0, 0, 0, 0.45)','Drawer karartması');
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    assert.equal(await ev(`getComputedStyle(document.querySelector(${q(panel)})).animationName`),'none');
    await send('Emulation.setEmulatedMedia',{features:[]});
    await poll(async () => Math.abs((await box(panel)).right-c.right)<.1);
    await capture('02-dar');
    await click(`${panel} .wtg-info-related-more`);
    const scroll = sel => ev(`document.querySelector(${q(sel)}).scrollTop`);
    const drawerTop = await scroll(body), mainTop = await scroll(left);
    assert.deepEqual(await ev('[scrollY, document.documentElement.scrollHeight, innerHeight]'),[0,800,800],'Drawer tekerleğinden önce sayfa geometrisi');
    await wheel(body,300);
    await poll(async () => await scroll(body) > drawerTop);
    assert.equal(await scroll(left),mainTop,'Drawer kaydırması sol içeriğe geçmez');
    assert.equal(await ev('scrollY'),0);
    await click(backdrop,.025);
    await poll(async () => await count(panel) === 0);
    assert.equal(await focus(artist),true);
    for (const width of [759,760,320]) {
      const {before: old,after: next} = await setup(width,420);
      near(next.height,372,'Kısa viewport kart sınırı');
      near(next.height,old.height,'Kısa viewport kart yüksekliği sabit');
      assert.equal(await ev(`getComputedStyle(document.querySelector(${q(backdrop)})).display !== 'none'`),width<760);
      if (width === 760) near(next.width,712,'760px kırılımı');
      await poll(async () => Math.abs((await box(panel)).right-(await box(card)).right)<.1);
      await click(close);
      assert.equal(await focus(artist),true);
    }
    assert.equal(await count('audio,video'),0);
    assert.equal(opened.length,0);
  }
  console.log('Sanatçı yan paneli CDP kabulü geçti:', scenario, '· görünür pencere 0 (headless) / ses 0 (mute, medya öğesi 0)');
}
