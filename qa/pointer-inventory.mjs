import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { id } from './discovery-fixture.mjs';

export async function testPointerInventory({send,evaluate:ev,poll,load,tag,dest,opened,closeExternalTabs}) {
  const actions = [];
  await send('Emulation.setDeviceMetricsOverride',{width:1000,height:900,deviceScaleFactor:1,mobile:false});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  const q = JSON.stringify;
  const artist = '.wtg-info-artist';
  const panel = '.wtg-info-artist-panel';
  const cell = '.wtg-info-related-artist';
  const more = '.wtg-info-related-more';
  const close = '.wtg-design-close, .spicetify-popup-closeBtn';
  const scroll = ':is(.wtg-info-main, .spicetify-popup-content:not(:has(.wtg-info-main)))';
  const panelScroll = ':is(.wtg-artist-scroll, .spicetify-popup-content:not(:has(.wtg-artist-scroll)))';
  const play = '.wtg-tasting-overlay-artist .wtg-tasting';
  const listPlay = '.wtg-tasting-overlay-playlist .wtg-tasting';
  const uri = (type,n) => `spotify:${type}:${id(n)}`;
  const href = (url) => `.wtg-info-links a[href="${url}"]`;
  const count = (sel) => ev(`document.querySelectorAll(${q(sel)}).length`);
  const exists = (sel) => poll(() => count(sel));
  const setup = async (mode='pointer-full') => {
    opened.length=0;
    await load(mode);
    await ev(`window.pointerTrace=[]; for(const type of ['click','wheel']) document.addEventListener(type,e=>pointerTrace.push({type,trusted:e.isTrusted,matched:window.pointerNode?.contains(e.target)}),true);`);
  };
  async function point(sel, center=true) {
    await exists(sel);
    const point = await ev(`(() => {
      const e=window.pointerNode=document.querySelector(${q(sel)});
      if (${center}) e.scrollIntoView({block:'center',inline:'nearest'});
      const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
      return {x,y,hit:e.contains(document.elementFromPoint(x,y)), actual:document.elementFromPoint(x,y)?.className, text:e.getAttribute('aria-label')??e.textContent, href:e.getAttribute('href')};
    })()`);
    assert.equal(point.hit,true,`${sel}: wrong hit ${JSON.stringify(point)}`);
    return point;
  }
  async function dispatch({x,y},wheel) {
    if(wheel) await send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:360});
    else {
      await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',buttons:0,clickCount:1});
    }
  }
  const snapshot = async (name) => {
    const {data}=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(join(dest,`${name}.png`),Buffer.from(data,'base64'));
    return `${name}.png`;
  };
  async function step(test,sel,target,verify,{wheel=false,center=true}={}) {
    await point(sel,center); // Put the target in view before the evidence frame.
    const before=await snapshot(`${test}-once`);
    const pointData=await point(sel,false); // Reacquire after browser painting/redraw.
    const offset=await ev('[pointerTrace.length, qa.routes.length, (qa.playback??[]).length]');
    const openedAt=opened.length;
    await dispatch(pointData,wheel);
    const result=await verify(pointData);
    const trace=await ev(`pointerTrace.slice(${offset[0]})`);
    assert.deepEqual(trace,[{type:wheel?'wheel':'click',trusted:true,matched:true}],test);
    const effects=await ev(`({routes:qa.routes.slice(${offset[1]}),playback:(qa.playback??[]).slice(${offset[2]}),errors:qa.errors})`);
    assert.deepEqual(effects.errors,[],test);
    const after=await snapshot(`${test}-sonra`);
    actions.push({test,selector:sel,target,point:pointData,trace,...effects,opened:opened.slice(openedAt),result,before,after});
    console.log(test,JSON.stringify(result));
  }
  const go = (expected) => async () => {
    const route=await ev('qa.routes.at(-1)');
    assert.equal(route,expected);
    assert.equal(await count('.wtg-info-card'),0);
    return {route};
  };
  const started = (sel,expected) => async () => {
    await poll(() => ev(`document.querySelector(${q(sel)})?.getAttribute('aria-pressed')==='true'`));
    assert.deepEqual(await ev('qa.playback'),[[expected,0]]);
    assert.deepEqual(await ev('qa.routes'),[]);
    return {playbackUri:expected};
  };
  const dialog = (expected) => async () => {
    await poll(() => ev(`document.querySelector('[role=dialog]')?.getAttribute('aria-label')===${q(expected)}`));
    await poll(() => ev(`!document.querySelector('.wtg-info-card [aria-busy]') && !!document.querySelector('.wtg-info-attribution')`));
    return {dialog:expected};
  };
  // 2.55: the chip opens the shelf on that genre; "Keşfet" opens its card.
  const explore = '.wtg-shelf-explore';
  const shelf = (expected) => async () => {
    await poll(() => ev(`document.querySelector('.wtg-shelf')?.dataset.state==='open' && document.querySelector('.wtg-shelf-title')?.textContent===${q(expected)}`));
    assert.equal(await count('[role=dialog]'),0,'the chip itself opens no card');
    return {shelf:expected};
  };
  const open = async (mode) => {await setup(mode);await dispatch(await point(tag));await shelf('House')();await dispatch(await point(explore));await dialog('House')();};
  const related = async () => {
    await poll(async () => await count(cell)===6);
    assert.equal(await ev(`document.querySelector(${q(panel)}).hidden`),false);
    assert.deepEqual(await ev('qa.routes'),[]);
    return {panel:'open',rows:6};
  };
  const openRelated = async () => {await open();await dispatch(await point(artist));await related();};

  await setup('pointer-full');
  await step('01-tur-cipi',tag,'raf:House',shelf('House'));
  await step('01b-kesfet',explore,'kart:House',dialog('House'));
  await setup('pointer-overflow');
  await step('02-fazla-tur','.genre-more-chip','popover: gizlenen türler',async () => {
    const labels=await ev(`[...document.querySelectorAll('.genre-more-popover button')].map(e=>e.textContent)`);
    assert.equal(labels.length,Number(await ev(`document.querySelector('.genre-more-chip').textContent.slice(1)`)));
    assert.ok(labels.length>0);
    return {labels};
  });
  const hidden = await ev(`document.querySelector('.genre-more-popover button').textContent`);
  await step('03-popover-satiri','.genre-more-popover button',`raf:${hidden}`,async () => {
    assert.equal(await count('.genre-more-popover'),0);
    return shelf(hidden)();
  },{center:false});
  await step('03b-kesfet',explore,`kart:${hidden}`,dialog(hidden));
  await open();
  await step('04-sanatci-play',play,uri('track',501),started(play,uri('track',501)));
  await open();
  await step('05-sanatci-radyo','.wtg-info-radio',uri('playlist',700),async () => {
    await poll(() => ev('qa.routes.length===1'));
    assert.equal(await ev('qa.radios[0].withPath'),`/seed_to_playlist/${uri('artist',101)}`);
    return go(`/playlist/${id(700)}`)();
  });
  await open();
  await step('06-sanatci-adi',artist,`panel:${uri('artist',101)}`,related);
  await step('06b-sanatci-adi-yeniden',artist,`panel:${uri('artist',101)}`,async () => {
    assert.equal(await ev(`document.activeElement===document.querySelector(".wtg-artist-heading")`),true);
    assert.equal(await ev('qa.panelCalls.length'),1);
    return {panel:'focused',rows:await count(cell)};
  });
  const beforeSimilar = await ev(`document.querySelector(${q(panel)}).textContent`);
  await step('07-benzer-sanatci',cell,uri('artist',801),async () => {
    const observed=await ev(`({route:qa.routes.at(-1), panelText:document.querySelector(${q(panel)})?.textContent})`);
    assert.equal(observed.route,undefined);
    assert.ok(observed.panelText && observed.panelText!==beforeSimilar,'no response to similar artist');
    return observed;
  });
  await openRelated();
  await step('08-profilini-ac','.wtg-info-related-profile',uri('artist',101),go(`/artist/${id(101)}`));
  await send('Emulation.setDeviceMetricsOverride',{width:1000,height:505,deviceScaleFactor:1,mobile:false});
  await openRelated();
  await ev(`(() => {const b=document.querySelector(${q(more)}),vp=document.querySelector(${q(panelScroll)});vp.scrollTop += b.getBoundingClientRect().bottom-vp.getBoundingClientRect().bottom+2; b.addEventListener('mousedown',e=>e.preventDefault());})()`);
  await step('09a-daha-fazla',more,`#${await ev(`document.querySelector(${q(more)}).getAttribute('aria-controls')`)}`,async () => {
    const result=await ev(`(() => {const b=document.querySelector(${q(more)}),g=document.getElementById(b.getAttribute('aria-controls')),r=g.children[6].getBoundingClientRect();const clips=[g,document.querySelector(${q(panelScroll)})].map(e=>e.getBoundingClientRect());return {count:g.children.length,label:b.textContent,first:g.children[6].dataset.artistUri,visible:clips.every(c=>r.top>=c.top-1 && r.bottom<=c.bottom+1)&&r.top>=0&&r.bottom<=innerHeight&&g.children[6].contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};})()`);
    assert.deepEqual(result,{count:40,label:'Daha az',first:uri('artist',807),visible:true},'first new artist must be fully visible');
    return result;
  },{center:false});
  await step('09b-daha-az',more,`#${await ev(`document.querySelector(${q(more)}).getAttribute('aria-controls')`)}`,async () => {
    const result={count:await count(cell),label:await ev(`document.querySelector(${q(more)}).textContent`)};
    assert.deepEqual(result,{count:6,label:'+34 daha'});
    return result;
  });
  await send('Emulation.setDeviceMetricsOverride',{width:1000,height:900,deviceScaleFactor:1,mobile:false});
  await open();
  await step('10-ilgili-tur','.wtg-info-related button','kart:Deep House',dialog('Deep House'));
  const openExplore = async () => {
    const summary = '.wtg-design-footer details > summary';
    if (!await count(summary)) return; // Older base builds expose links directly.
    await dispatch(await point(summary));
    assert.equal(await count('.wtg-design-footer details[open]'),1);
  };
  await open();
  await openExplore();
  await step('11-resmi-liste',href(`https://open.spotify.com/playlist/${id(301)}`),uri('playlist',301),go(`/playlist/${id(301)}`));
  await open();
  await openExplore();
  for (const [test,url,sel] of [
    ['12-vikipedi','https://tr.wikipedia.org/wiki/Special:Search?search=House'],
    ['13-discogs','https://www.discogs.com/search/?q=House&type=all'],
    ['23-aciklama-kaynagi','https://tr.wikipedia.org/wiki/House','.wtg-info-attribution a'],
  ]) {
    await step(test,sel??href(url),url,async () => {
      const event=await poll(()=>opened.at(-1)?.url===url && opened.at(-1));
      assert.equal(event.userGesture,true);
      await closeExternalTabs();
      return {openedUrl:event.url};
    });
  }
  await step('14-spotify-arama',href('https://open.spotify.com/search/House'),'/search/House',go('/search/House'));
  await open();
  await step('15-topluluk-listesi','.wtg-info-playlist[aria-label="House After Dark"] .wtg-info-playlist-name',uri('playlist',201),go(`/playlist/${id(201)}`));
  await open();
  await step('16-liste-play',listPlay,uri('playlist',201),started(listPlay,uri('playlist',201)));
  await open();
  await step('17-kurator','.wtg-info-playlist[aria-label="The Sound of House"]',uri('playlist',302),go(`/playlist/${id(302)}`));
  await open();
  await step('18-kapat',await count('.wtg-design-close') ? '.wtg-design-close' : close,'kart:close',async()=>{
    assert.equal(await count('.wtg-info-card'),0);
    assert.equal(await ev('qa.hides'),1);
    return {closed:true};
  });
  await send('Emulation.setDeviceMetricsOverride',{width:1000,height:505,deviceScaleFactor:1,mobile:false});
  await openRelated();
  const before=await ev(`document.querySelector(${q(scroll)}).scrollTop`);
  await step('19-kaydir',scroll,'kart:kaydırma kabı',async()=>{
    const after=await poll(async()=>{const n=await ev(`document.querySelector(${q(scroll)}).scrollTop`);return n>before && n;});
    return {scrollTop:[before,after]};
  },{wheel:true,center:false});
  await openRelated();
  await step('20-cekirdek-sanatci',artist,`panel:${uri('artist',101)}`,async()=>{
    const focused=await ev(`document.activeElement===document.querySelector(".wtg-artist-heading")`);
    assert.equal(focused,true,'seed chip must focus the open panel');
    assert.deepEqual(await ev('qa.routes'),[]);
    return {panelFocus:true};
  });
  await open();
  await openExplore();
  await step('21-tur-sayfasi',href('https://open.spotify.com/genre/house-fixture'),'/genre/house-fixture',go('/genre/house-fixture'));
  await open('pointer-missing');
  await openExplore();
  await step('22-liste-arama',href('https://open.spotify.com/search/House/playlists'),'/search/House/playlists',go('/search/House/playlists'));
  await open();
  await step('24-avatar-paneli',artist+' .wtg-info-avatar',`panel:${uri('artist',101)}`,related);

  await open('pointer-missing');
  await poll(() => ev('qa.calls.some(c=>c.name==="searchTracks")'));
  const absent=await ev(`({artists:document.querySelectorAll(${q(artist)}).length, playlists:document.querySelectorAll('.wtg-info-playlist').length, plays:document.querySelectorAll('.wtg-tasting-overlay').length, official:document.querySelectorAll('.wtg-info-links a[href*="/playlist/"]').length})`);
  assert.deepEqual(absent,{artists:1,playlists:0,plays:0,official:0},'no row/button wrapper without a target');
  assert.equal(actions.length,28);
  actions.sort((a,b)=>a.test.localeCompare(b.test));
  await writeFile(join(dest,'actions.json'),JSON.stringify({mode:'headless; Spotify boundary replay; external navigation blocked at network',actions,absent},null,2)+'\n');
  console.log(`${actions.length} pointer/wheel actions; missing targets absent`);
}
