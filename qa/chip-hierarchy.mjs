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
  const sep = badge.querySelector('.genre-source-separator');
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
    separator:sep && props(sep,'color'),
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
  async function shot(name) {
    const {data} = await send('Page.captureScreenshot',{format:'png'});
    await writeFile(join(dest,`${name}.png`),Buffer.from(data,'base64'));
  }
  for (const width of [900,1280]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
    await move(0,0);
    await load('pointer-family-chips-album','Electronic');
    await evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
    const m = await evaluate(`(${measure})()`);
    assert.equal(m.chip.fontSize,'12px','chip hierarchy: Komşular must be 12px');
    assert.deepEqual(m.labels,['Electronic','Komşular','ALBÜM · DEEZER']);
    assert.deepEqual(m.viewport,[width,800]);
    assert.deepEqual(m.tag,{fontSize:'15px',lineHeight:'20px',fontWeight:'600',color:'rgba(255, 255, 255, 0.92)'});
    assert.deepEqual(m.chip,{fontSize:'12px',lineHeight:'16px',fontWeight:'500',color:'rgba(255, 255, 255, 0.88)',borderTopColor:neutral,borderTopStyle:'solid',borderTopWidth:'1px',borderRadius:'999px',padding:'4px 10px',height:'24px'});
    assert.deepEqual(m.badge,{fontSize:'10px',lineHeight:'16px',fontWeight:'700',color:'rgba(255, 255, 255, 0.55)',textTransform:'uppercase',letterSpacing:'0.8px',borderTopWidth:'0px',backgroundColor:'rgba(0, 0, 0, 0)',padding:'0px'});
    assert.deepEqual(m.separator,{color:'rgba(255, 255, 255, 0.35)'});
    assert.deepEqual(m.dot,{content:'""',width:'5px',height:'5px',backgroundColor:accent});
    assert.deepEqual(m.aria,{badge:'kaynak: Albüm · Deezer',chip:'button',expanded:'false'});
    assert.equal(m.row.height,36);
    assert.equal(m.boxes[1].height,24);
    assert.deepEqual(m.boxes.slice(1).map((box,i) => box.left-m.boxes[i].right),[8,8]);
    assert.equal(new Set(m.baselines).size,1,`common baseline: ${m.baselines}`);
    assert.ok(m.row.top >= m.title.bottom && m.row.bottom <= 800);
    for (const box of m.boxes) assert.ok(box.width > 0 && box.left >= m.row.left && box.right <= m.row.right && box.top >= m.row.top && box.bottom <= m.row.bottom);
    assert.equal(m.restRedBorders = await redBorders(),0);
    await shot(`${width}x800-rest`);
    const b = m.boxes[1];
    await move(b.left + b.width/2,b.top + b.height/2);
    await poll(async () => await border() === accent);
    assert.equal(m.hoverRedBorders = await redBorders(),1);
    await shot(`${width}x800-hover`);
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
    results.push(m);
  }
  for (const [kind,label,dot] of [['track','Parça · Deezer',true],['artist','Sanatçı · Deezer',false]]) {
    await load(`pointer-family-chips-${kind}`,'Electronic');
    const m = await evaluate(`(${measure})()`);
    assert.equal(m.aria.badge,`kaynak: ${label}`);
    assert.equal(m.dot.content,dot ? '""' : 'none');
    if (dot) assert.equal(m.dot.backgroundColor,accent);
  }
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
  await writeFile(join(dest,'computed.json'),JSON.stringify(results,null,2)+'\n');
  console.log('Chip hierarchy PASS: 900/1280, rest/hover/focus, album/track/artist, ARIA open/close');
}
