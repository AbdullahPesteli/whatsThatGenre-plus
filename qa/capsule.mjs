import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const genres = ['Reggae','Dub','Roots Reggae','Dancehall','Ska','Lovers Rock'];
const more = '.main-trackInfo-genres .genre-more-chip';

function measure() {
  const row = document.querySelector('.main-trackInfo-genres');
  const capsule = row.querySelector('.wtg-row-controls');
  const source = row.querySelector('.genre-source-badge');
  const rect = el => el.getBoundingClientRect().toJSON();
  const visible = el => el.checkVisibility({checkVisibilityCSS:true});
  const box = el => ({...rect(el),overflow:el.scrollWidth-el.clientWidth});
  const describe = el => {
    const s = getComputedStyle(el);
    const r = rect(el);
    return {text:el.innerText, rect:r, clipped:el.scrollWidth>el.clientWidth, centerHit:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)), color:s.color, font:s.fontSize, weight:s.fontWeight, spacing:s.letterSpacing, border:s.border, radius:s.borderRadius, duration:s.transitionDuration};
  };
  const find = selector => {
    const el = source?.querySelector(selector);
    return el && visible(el) ? describe(el) : null;
  };
  return {viewport:innerWidth,row:box(row),capsule:box(capsule),cap:getComputedStyle(capsule).maxWidth,docOverflow:document.documentElement.scrollWidth-innerWidth,
    tags:[...capsule.querySelectorAll('.genre-tag')].filter(visible).map(describe),
    controls:[...capsule.querySelectorAll('button')].filter(visible).map(describe),
    source:source && {visible:visible(source), text: visible(source) ? source.innerText : '', title:source.title, aria:source.getAttribute('aria-label'), tag:source.tagName, tabIndex:source.tabIndex,
      rect:rect(source), mark:find('.wtg-source-provider'), scope:find('.wtg-source-scope')}};
}

export async function testCapsule({send,evaluate,poll,load,mouse,key,dest}) {
  const size = width => send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
  const read = () => evaluate(`(${measure})()`);
  const frame = () => evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
  await send('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.setItem("wtg:row-style","capsule")'});
  // >320px space makes the three-tag mutant independently observable.
  const measurements = [];
  for (const width of [1280,900,760,670,899,761]) {
    await size(width);
    await load('pointer-family-chips-six','Reggae');
    await frame();
    const m = await read();
    assert.ok(m.tags.length <= 2, `capsule third tag @ ${width}: ${m.tags.map(t=>t.text).join(', ')}`);
    assert.equal(m.source?.mark?.text ?? null, width<900?'D':null, `source mode @ ${width}`);
    assert.equal(m.docOverflow,0);
    assert.equal(m.row.overflow,0);
    assert.equal(m.capsule.overflow,0);
    assert.equal(m.cap,width<=760?'260px':'320px');
    assert.ok(m.capsule.width >= 24 && m.capsule.width <= parseFloat(m.cap));
    assert.ok(m.capsule.height >= 24);
    assert.equal(m.source.visible,true);
    assert.equal(m.source.aria,'kaynak: Albüm · Deezer');
    assert.equal(m.source.tag,'SPAN');
    assert.equal(m.source.tabIndex,-1);
    assert.ok(m.source.rect.right <= m.row.right);
    if (width<900) {
      assert.equal(m.source.text.replace(/\s/g,''),'DA');
      assert.equal(m.source.title,'Albüm · Deezer');
      const {mark,scope} = m.source;
      assert.deepEqual([mark.rect.width,mark.rect.height,mark.font,mark.weight,mark.border,mark.radius],[14,14,'10px','700','1px solid rgba(255, 255, 255, 0.18)','4px']);
      assert.deepEqual([scope.text,scope.font,scope.weight,scope.spacing,scope.color],['A','9px','700','0.54px','rgba(255, 255, 255, 0.45)']);
      assert.equal(scope.duration,'0.12s');
    } else {
      assert.equal(m.source.text,'ALBÜM · DEEZER');
    }
    if (width>=760) assert.deepEqual(m.tags.map(t=>t.text),genres.slice(0,2));
    else assert.ok(m.tags.length>=1);
    assert.equal(m.controls.at(-1).text,`+${6-m.tags.length}`);
    for (const button of m.controls) {
      assert.ok(!button.clipped && button.centerHit && button.rect.height>=24 && button.rect.width>=24,JSON.stringify(button));
      assert.ok(button.rect.left>=m.capsule.left && button.rect.right<=m.capsule.right);
      assert.equal(button.rect.height,m.controls.at(-1).rect.height);
    }
    if ([670,760,900,1280].includes(width)) {
      await evaluate(`document.querySelector('.app-name').textContent += ' · Kapsül · '+innerWidth+' px'`);
      const file = join(dest,`capsule-${width}.png`);
      await writeFile(file,Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
      if (width<900) m.pixelContrast = pixelContrast(file,m.source.mark.rect);
      measurements.push(m);
    }
    if (width===670) {
      const loc = await evaluate(`(() => {const r=document.querySelector('[data-testid="CoverSlotContainer"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      for (const type of ['mousePressed','mouseReleased'])
        await send('Input.dispatchMouseEvent',{...loc,type,button:'right',clickCount:1});
      assert.ok(await evaluate(`[...document.querySelectorAll('.wtg-cover-menu button')].some(b => b.textContent.includes('ailesi'))`), 'family action remains in the cover menu');
      await key('Escape','Escape',27);
    }
    await mouse(more);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.genre-more-popover [role=option]')].map(el=>el.textContent)`),genres.filter(g=>!m.tags.some(t=>t.text===g)));
    await key('Escape','Escape',27);
    assert.equal(await evaluate(`document.activeElement === document.querySelector('${more}') && !document.querySelector('.genre-more-popover')`),true);
  }
  await size(760);
  for (const [scenario,mark,scope] of [['track','D','T'],['itunes','i','T'],['brainz','M',null],['spotify','S','A'],['list','S','L'],['artist','D',null],['none',null,null]]) {
    await load(`pointer-family-chips-${scenario}`,'Electronic');
    await frame();
    const m = await read();
    assert.equal(m.source?.mark?.text ?? null,mark,scenario);
    assert.equal(m.source?.scope?.text ?? null,scope,scenario);
    if (!mark) assert.equal(m.source,null);
  }
  await load('pointer-family-chips-six','Reggae');
  await frame();
  const mark = (await read()).source.mark.rect;
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:mark.x+7,y:mark.y+7});
  await poll(async () => {
    const {mark,scope} = (await read()).source;
    return [mark,scope].every(glyph=>glyph.color==='rgba(255, 255, 255, 0.7)');
  });
  await mouse('.wtg-source-provider');
  assert.equal(await evaluate(`document.querySelector('.genre-more-popover, .wtg-info-card') === null && qa.familyPlays.length===0`),true);

  // Resize and switch styles in-place: no page reload can mask stale fitting.
  await size(899);
  await poll(async () => (await read()).source?.mark?.text==='D');
  await size(900);
  await poll(async () => (await read()).source?.text==='ALBÜM · DEEZER');
  const switchStyle = async value => {
    await evaluate(`localStorage.setItem('wtg:row-style','${value}'); dispatchEvent(new StorageEvent('storage',{key:'wtg:row-style', storageArea:localStorage}));`);
    await frame();
  };
  await switchStyle('editorial');
  assert.ok((await read()).tags.length>2);
  await switchStyle('capsule');
  assert.equal((await read()).tags.length,2);

  // The first tag may be hidden; load at a wider size then resize inward.
  await size(1280);
  await load('pointer-family-chips-mixed','Dub');
  await size(670);
  await poll(async () => (await read()).controls.at(-1)?.text==='+5');
  const mixed = await read();
  assert.deepEqual(mixed.tags.map(t=>[t.text,t.clipped]),[['Dub',false]]);
  assert.equal(mixed.row.overflow,0);
  await size(1280);
  await load('pointer-family-chips-long','Progressive Psychedelic Trance');
  await size(670);
  await poll(async () => (await read()).controls.at(-1)?.text==='+6');
  const long = await read();
  assert.equal(long.tags.length,0);
  assert.equal(long.row.overflow,0);
  await mouse(more);
  assert.equal(await evaluate(`document.querySelectorAll('.genre-more-popover [role=option]').length`),6);
  assert.deepEqual(await evaluate('qa.errors'),[]);
  await writeFile(join(dest,'measurements.json'),JSON.stringify({measurements,mixed,long},null,2)+'\n');
  console.log('PASS capsule: 4 PNGs; 2 breakpoints; complete labels; +N pointer and Escape; resize/style refit; 7 source cases');
}

// Pixel proof: actual brightest glyph pixel vs adjacent background, not CSS colors.
function pixelContrast(file, r) {
  const data = execFileSync('magick',[file,'-crop',`14x14+${Math.round(r.x)}+${Math.round(r.y)}`,'-depth','8','rgb:-']);
  assert.equal(data.length,14*14*3);
  const lum = (x,y) => [0.2126,0.7152,0.0722].reduce((sum,w,c)=>{
    const v = data[(y*14+x)*3+c]/255;
    return sum + w*(v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
  },0);
  let ink=0;
  for (let y=3;y<11;y++) for (let x=3;x<11;x++) ink=Math.max(ink,lum(x,y));
  const ratio = (ink+0.05)/(lum(2,7)+0.05);
  assert.ok(ratio>=7,`provider glyph PNG contrast ${ratio}`);
  return ratio;
}
