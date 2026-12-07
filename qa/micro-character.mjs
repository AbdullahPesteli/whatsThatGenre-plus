import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function testMicroCharacter({send,evaluate:ev,poll,mouse,base,dest,key}) {
  const entry = '.wtg-family-all', card = '.wtg-info-card', panel = '.wtg-info-artist-panel:not([hidden])';
  const row = '.wtg-family-track', pill = '.wtg-family-chip', header = `${panel} .wtg-artist-header`;
  const accent = 'rgb(229, 72, 77)', q = JSON.stringify;
  const dom = (sel, expr) => ev(`(() => {const e=document.querySelector(${q(sel)}),s=getComputedStyle(e),rect=e.getBoundingClientRect();return ${expr};})()`);
  const load = async mode => {
    await send('Page.navigate',{url:`${base}/?mode=${mode}`});
    await poll(()=>ev(`location.search.endsWith(${q(mode)}) && !!document.querySelector('.main-trackInfo-genres')`).catch(()=>false));
  };
  const move = async sel => {
    const [x,y] = await dom(sel,'[rect.x+rect.width/2,rect.y+rect.height/2]');
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
    return {x,y};
  };
  const park = () => send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
  const shot = async (name,sel,crop) => {
    const bounds = await dom(sel,'[rect.x,rect.y,rect.width,rect.height]');
    const [x,y,width,height] = crop ? crop(bounds) : bounds;
    assert.ok(x>=0 && y>=0 && width>0 && height>0, `${name}: invalid clip`);
    const {data} = await send('Page.captureScreenshot',{format:'png',clip:{x,y,width,height,scale:1}});
    await writeFile(join(dest,`${name}.png`),Buffer.from(data,'base64'));
  };
  const hover = async (sel,border) => {
    const y = await dom(sel,'rect.y');
    const point = await move(sel);
    await poll(()=>dom(sel,'s.transform === "matrix(1, 0, 0, 1, 0, -1)"'));
    assert.deepEqual(await dom(sel,'[rect.y,s.borderTopColor,s.transitionDuration,s.transitionTimingFunction,s.boxShadow,s.filter]'),[y-1,border,'0.14s, 0.14s','ease-out, ease-out','none','none'],'D: hover 1 px, doğru kenar ve gölge yok');
    return point;
  };
  const cases = {
    async motion() {
      await send('Emulation.setDeviceMetricsOverride',{width:1000,height:900,deviceScaleFactor:2,mobile:false});
      await load('pointer-family-entry');
      await park();
      assert.equal(await dom(entry,'e.textContent'),'Komşular');
      await shot('01-normal','.scene');
      const y = await dom(entry,'rect.y');
      const point = await move(entry);
      assert.deepEqual(await dom(entry,'[rect.y,s.transform,s.transitionDuration,s.boxShadow]'),[y,'none','0s','none'],'bar hover stays still');
      await shot('02-hover','.scene');
      await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...point});
      assert.deepEqual(await dom(entry,'[rect.y,s.transform,s.transitionDuration]'),[y,'none','0s'],'bar press keeps the same hitbox');
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,...point});
      await poll(()=>ev(`!!document.querySelector('${pill}')`));
      await hover(pill,'rgba(255, 255, 255, 0.22)');
      await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
      assert.deepEqual(await dom(pill,'[s.transitionDuration,s.transform]'),['0s','none']);
      assert.deepEqual(await dom(entry,'[s.transitionDuration,s.transform]'),['0s','none']);
      await send('Emulation.setEmulatedMedia',{features:[]});
      await key('Escape','Escape',27);
      await key('Shift','ShiftLeft',16);
      assert.deepEqual(await dom(entry,'[s.outlineColor,s.outlineStyle,s.outlineWidth]'),['rgb(232, 232, 232)','solid','2px']);
      await park();
      assert.notEqual(await dom(entry,'s.borderTopColor'),accent);
    },
    async surfaces() {
      await load('pointer-family-playback');
      const baselineListeners = await ev('qa.familyPlaybackListeners()');
      await mouse(entry);
      await poll(()=>ev(`!!document.querySelector('${row}')`));
      await park();
      const grain = () => ev(`Array.from(document.querySelectorAll('.wtg-grain'), e=>{const s = getComputedStyle(e); const svg = new DOMParser().parseFromString(decodeURIComponent(s.backgroundImage.split(',').slice(1).join(',').slice(0,-2)), 'image/svg+xml'); return {owner:e.parentElement.className, hidden:e.getAttribute('aria-hidden'),opacity:s.opacity,pointer:s.pointerEvents,size:s.backgroundSize,anim:s.animationName,filter:svg.querySelector('feTurbulence')?.getAttribute('stitchTiles')};})`);
      const attrs = {hidden:'true',opacity:'0.025',pointer:'none',size:'128px 128px',anim:'none',filter:'stitch'};
      assert.deepEqual(await grain(),[{owner:'wtg-info-artist-panel wtg-track-panel wtg-family-panel',...attrs}], 'B: grain yalnız panel/kart yüzeyinde');
      assert.deepEqual(await dom(header,'[s.borderBottomWidth,s.borderBottomColor,s.boxShadow]'),['1px','rgba(255, 255, 255, 0.08)','none']);
      const scroll = `${panel} .wtg-artist-scroll`;
      await dom(scroll,'e.scrollTop=100');
      await poll(()=>dom(header,'s.borderBottomColor === "rgba(255, 255, 255, 0.12)"'));
      await dom(scroll,'e.scrollTop=0');
      await poll(()=>dom(header,'s.borderBottomColor === "rgba(255, 255, 255, 0.08)"'));
      const stripe = sel => dom(sel,`(() => {const p=getComputedStyle(e,'::before');return [p.content,p.width,p.backgroundColor,s.color];})()`);
      assert.equal((await stripe(row))[0],'none');
      await mouse(row);
      await poll(()=>dom(row,'e.getAttribute("aria-current") === "true"'));
      assert.deepEqual((await stripe(row)).slice(0,3),['""','2px',accent]);
      assert.notEqual((await stripe(row))[3],accent);
      await park();
      await shot('03-calan-satir','.spicetify-popup-container',([x,y,w])=>[x,y,w,348]);
      await shot('04-grain-yakin',panel,([x,y,w])=>[x+w-208,y+60,192,168]);
      await ev('qa.familyPause()');
      await poll(()=>dom(row,'!e.hasAttribute("aria-current")'));
      await ev('qa.familyResume()');
      await poll(()=>dom(row,'e.getAttribute("aria-current") === "true"'));
      await key('Escape','Escape',27);
      assert.equal(await ev('qa.familyPlaybackListeners()'),baselineListeners,'panel listener detached on close; bar listener stays');
      await load('pointer-full');
      await mouse('.main-trackInfo-genres .genre-tag');
      await poll(()=>ev(`!!document.querySelector('${card} .wtg-info-artist')`));
      assert.deepEqual(await grain(),[{owner:'wtg-info-card',...attrs},{owner:'wtg-info-artist-panel',...attrs}],'B: grain yalnız panel/kart yüzeyinde');
      await mouse('.wtg-info-artist');
      await poll(()=>ev(`!!document.querySelector('${panel} .wtg-artist-track')`));
      const artistTrack = `${panel} .wtg-artist-track`;
      await mouse(artistTrack);
      await poll(()=>dom(artistTrack,'e.getAttribute("aria-pressed") === "true"'));
      assert.deepEqual((await stripe(artistTrack)).slice(0,3),['""','2px',accent]);
      assert.ok(await dom(artistTrack,`getComputedStyle(e.querySelector('.wtg-info-related-name')).color !== '${accent}'`));
    },
    async accent() {
      await load('pointer-family-entry');
      const rules = await ev(`(() => {const uses=[]; const walk=rules=>{for(const r of rules){if(r.cssRules)walk(r.cssRules); if(!r.style)continue; for(const key of new Set([...r.style, 'border-color'])){const v=r.style.getPropertyValue(key); if(/var\\(--wtg-accent\\)|#e5484d|rgb\\(229, 72, 77\\)/i.test(v))uses.push([key,v]);}}};for(const sheet of document.styleSheets)walk(sheet.cssRules);return uses.sort();})()`);
      assert.deepEqual(rules,[['--wtg-accent','#e5484d'],['background-color','var(--wtg-accent)'],['border-color','var(--wtg-accent)'],['outline-color','var(--wtg-accent)']], 'C: aksan yalnız şerit, hover kenarı ve odak');
    },
  };
  for (const [name,test] of Object.entries(cases)) {
    if (process.env.WTG_MICRO_CASE && process.env.WTG_MICRO_CASE !== name) continue;
    await test();
    assert.deepEqual(await ev('qa.errors'),[]);
    console.log(`PASS ${name}`);
  }
}
