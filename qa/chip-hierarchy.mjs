import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const chipSelector = '.wtg-family-all';
const accent = 'rgb(229, 72, 77)';
const neutral = 'rgba(255, 255, 255, 0.18)';

function measure() {
  const row = document.querySelector('.main-trackInfo-genres');
  const tag = row.querySelector('.genre-tag');
  const chip = row.querySelector('.wtg-family-all');
  const badge = row.querySelector('.genre-source-badge');
  const props = (el, names, pseudo) => {
    const s = getComputedStyle(el, pseudo);
    return Object.fromEntries(names.split(' ').map(name => [name, s[name]]));
  };
  const typography = 'fontSize lineHeight fontWeight color';
  // A zero-height inline block's bottom sits on the text baseline.
  const baseline = el => {
    const marker = document.createElement('span');
    marker.style.cssText = 'display:inline-block;width:0;height:0';
    el.appendChild(marker);
    const {y} = marker.getBoundingClientRect();
    marker.remove();
    return y;
  };
  const rect = el => el.getBoundingClientRect().toJSON();
  return {
    viewport:[innerWidth,innerHeight], row:rect(row),
    labels:[tag.innerText,chip.innerText,badge.innerText],
    title:rect(document.querySelector('.main-nowPlayingWidget-trackInfo > b')),
    tag:props(tag, typography),
    chip:props(chip, typography + ' borderTopColor borderTopStyle borderTopWidth borderRadius padding height'),
    badge:props(badge, typography + ' textTransform letterSpacing borderTopWidth backgroundColor padding'),
    dot:props(badge,'content width height backgroundColor','::before'),
    badgeChildren:badge.childElementCount, after:props(badge,'content','::after'),
    overflow:row.scrollWidth-row.clientWidth, badgeClipped:badge.scrollWidth>badge.clientWidth, badgeHidden:badge.hidden,
    ellipsis:props(badge,'textOverflow'),
    boxes:[tag,chip,badge].map(rect),
    baselines:[baseline(tag),baseline(chip.firstElementChild ?? chip),baseline(badge.firstElementChild ?? badge)],
    aria:{badge:badge.getAttribute('aria-label'), chip:chip.localName, expanded:chip.getAttribute('aria-expanded')},
  };
}

export async function testChipHierarchy({send,evaluate,poll,load,mouse,key,dest}) {
  const results = [];
  const move = (x,y) => send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
  const border = () => evaluate(`getComputedStyle(document.querySelector('${chipSelector}')).borderTopColor`);
  const redBorders = () => evaluate(`Array.from(document.querySelector('.main-trackInfo-genres').children).filter(el => {
    const s = getComputedStyle(el);
    return ['Top','Right','Bottom','Left'].some(side => s['border'+side+'Color'] === '${accent}' && parseFloat(s['border'+side+'Width']) > 0);
  }).length`);
  async function shot(name,m,active=false) {
    const {data} = await send('Page.captureScreenshot',{format:'png'});
    const path = join(dest,`${name}.png`);
    await writeFile(path,Buffer.from(data,'base64'));
    const rgb = execFileSync('magick',[path,'-depth','8','rgb:-'],{maxBuffer:4_000_000});
    const [width,height] = m.viewport;
    assert.equal(rgb.length,width*height*3);
    const inside = (box,x,y,pad=0) => x >= Math.floor(box.left-pad) && x < Math.ceil(box.right+pad) && y >= Math.floor(box.top-pad) && y < Math.ceil(box.bottom+pad);
    const nearChipEdge = (x,y) => inside(m.boxes[1],x,y,3) && !inside(m.boxes[1],x,y,-5);
    const counts = {accent:0,badgeRed:0,unexpected:0};
    for(let i=0;i<rgb.length;i+=3) {
      const r=rgb[i],g=rgb[i+1],b=rgb[i+2];
      const x=(i/3)%width,y=Math.floor(i/3/width);
      if (r>g+35 && r>b+35 && inside(m.boxes[2],x,y)) counts.badgeRed++;
      if (r===229 && g===72 && b===77) {
        counts.accent++;
        if (!(active && nearChipEdge(x,y)) && !(m.stripe && inside(m.stripe,x,y))) counts.unexpected++;
      }
    }
    assert.equal(counts.badgeRed,0,'red pixels in badge');
    assert.equal(counts.unexpected,0,'accent outside chip edge/focus ring (no playing list in this fixture)');
    assert.equal(counts.accent>0,active || Boolean(m.stripe));
    return counts;
  }
  for (const width of [760,900,1280]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
    await move(0,0);
    await load('pointer-family-chips-album','Electronic');
    await evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
    const m = await evaluate(`(${measure})()`);
    assert.equal(m.chip.fontSize,'12px','chip hierarchy: Yakın parçalar must be 12px');
    assert.deepEqual(m.labels,['Electronic','Yakın parçalar','ALBÜM · DEEZER']);
    assert.deepEqual(m.viewport,[width,800]);
    assert.deepEqual(m.tag,{fontSize:'14px',lineHeight:'18px',fontWeight:'600',color:'rgba(255, 255, 255, 0.92)'});
    assert.deepEqual(m.chip,{fontSize:'12px',lineHeight:'16px',fontWeight:'500',color:'rgba(255, 255, 255, 0.88)',borderTopColor:neutral,borderTopStyle:'solid',borderTopWidth:'1px',borderRadius:'999px',padding:'4px 10px',height:'24px'});
    assert.deepEqual(m.badge,{fontSize:'10px',lineHeight:'16px',fontWeight:'700',color:'rgba(255, 255, 255, 0.55)',textTransform:'uppercase',letterSpacing:'0.8px',borderTopWidth:'0px',backgroundColor:'rgba(0, 0, 0, 0)',padding:'0px'});
    assert.equal(m.dot.content,'none','source badge must not generate a dot');
    assert.equal(m.after.content,'none');
    assert.equal(m.badgeChildren,0);
    assert.equal(m.overflow,0);
    assert.equal(m.badgeClipped,width === 760);
    assert.equal(m.ellipsis.textOverflow,'ellipsis');
    assert.deepEqual(m.aria,{badge:'kaynak: Albüm · Deezer',chip:'button',expanded:'false'});
    assert.equal(m.row.height,36);
    assert.equal(m.boxes[1].height,24);
    assert.deepEqual(m.boxes.slice(1).map((box,i) => box.left-m.boxes[i].right),[10,10]);
    assert.equal(new Set(m.baselines).size,1,`common baseline: ${m.baselines}`);
    assert.ok(m.row.top >= m.title.bottom && m.row.bottom <= 800);
    for (const box of m.boxes) assert.ok(box.width > 0 && box.left >= m.row.left && box.right <= m.row.right && box.top >= m.row.top && box.bottom <= m.row.bottom);
    assert.equal(m.restRedBorders = await redBorders(),0);
    m.restPixels = await shot(`${width}x800-rest`,m);
    const b = m.boxes[1];
    await move(b.left + b.width/2,b.top + b.height/2);
    await poll(async () => await border() === accent);
    assert.equal(m.hoverRedBorders = await redBorders(),1);
    m.hoverPixels = await shot(`${width}x800-hover`,m,true);
    m.hover = await border();
    await move(0,0);
    await poll(async () => await border() === neutral);
    assert.equal(await redBorders(),0);
    for (let i=0;i<12;i++) {
      await key('Tab','Tab',9);
      if (await evaluate(`document.activeElement.matches('${chipSelector}:focus-visible')`)) break;
    }
    assert.ok(await evaluate(`document.activeElement.matches('${chipSelector}:focus-visible')`));
    await poll(async () => await border() === accent);
    m.focusVisible = await border();
    m.focusPixels = await shot(`${width}x800-focus`,m,true);
    results.push(m);
  }
  for (const [kind,label] of [['track','Parça · Deezer'],['artist','Sanatçı · Deezer']]) {
    await load(`pointer-family-chips-${kind}`,'Electronic');
    const m = await evaluate(`(${measure})()`);
    assert.equal(m.aria.badge,`kaynak: ${label}`);
    assert.equal(m.dot.content,'none');
    assert.equal(m.badgeChildren,0);
  }
  await load('pointer-family-chips-none','Electronic');
  assert.equal(await evaluate("document.querySelector('.genre-source-badge') === null"),true);
  await send('Emulation.setDeviceMetricsOverride',{width:670,height:800,deviceScaleFactor:1,mobile:false});
  await load('pointer-family-chips-album','Electronic');
  const tight = await evaluate(`(${measure})()`);
  assert.equal(tight.badgeHidden,true);
  assert.equal(tight.overflow,0);
  assert.ok(tight.boxes[1].width>0 && tight.boxes[1].right<=tight.row.right);
  tight.restPixels = await shot('670x800-hidden',tight);
  results.push(tight);
  await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  // Exercise the real keyboard and pointer wiring in the existing family fixture.
  await load('pointer-family-normal');
  const expanded = () => evaluate(`document.querySelector('${chipSelector}').getAttribute('aria-expanded')`);
  assert.equal(await expanded(),'false');
  await mouse(chipSelector);
  await poll(async () => await expanded() === 'true',10000);
  assert.ok(await evaluate(`Boolean(document.querySelector('.wtg-family-panel:not([hidden])'))`));
  await key('Escape','Escape',27);
  await poll(async () => await expanded() === 'false');
  assert.ok(await evaluate(`document.activeElement.matches('${chipSelector}:focus-visible')`));
  await key('Enter','Enter',13,'\r');
  await poll(async () => await expanded() === 'true',10000);
  await evaluate('Spicetify.PopupModal.hide()');
  await poll(async () => await expanded() === 'false');
  await load('pointer-family-playback');
  await mouse(chipSelector);
  const playing = '.wtg-family-track[aria-current="true"]';
  await poll(() => evaluate("!!document.querySelector('.wtg-family-track')"));
  await mouse('.wtg-family-track');
  await poll(() => evaluate(`!!document.querySelector('${playing}')`));
  await move(0,0);
  const playback = await evaluate(`(() => {
    const active = document.querySelector('${playing}');
    const stripe = getComputedStyle(active,'::before');
    const r = active.getBoundingClientRect();
    const b = document.querySelector('.genre-source-badge')?.getBoundingClientRect();
    return {viewport:[innerWidth,innerHeight], boxes:[null,null,b?.toJSON() ?? {left:0,right:0,top:0,bottom:0}],
      style:[stripe.width,stripe.backgroundColor],
      stripe:{left:r.left,right:r.left+2,top:r.top,bottom:r.bottom}};
  })()`);
  assert.deepEqual(playback.style,['2px',accent]);
  playback.pixels = await shot('1280x800-playing',playback);
  await writeFile(join(dest,'playback.json'),JSON.stringify(playback,null,2)+'\n');
  await writeFile(join(dest,'computed.json'),JSON.stringify(results,null,2)+'\n');
  console.log('Chip hierarchy PASS: 670/760/900/1280, rest/hover/focus, album/track/artist, ARIA open/close');
}
