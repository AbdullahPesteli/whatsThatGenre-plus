import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { id } from './discovery-fixture.mjs';

// Run with WTG_QA_DISCLOSURE=1 node qa/discovery-headless.mjs <evidence-dir>.
export async function testRelatedDisclosure({send, evaluate, poll, key, mouse, load, tag, dest}) {
  const seed = '.wtg-info-artist[aria-label="Syd Barrett"]';
  const more = '.wtg-info-related-more';
  const cell = '.wtg-info-related-artist';
  const list = '.wtg-info-artist-related-list';
  const viewport = ':is(.wtg-artist-scroll, .spicetify-popup-content:not(:has(.wtg-artist-scroll)))';
  const selectors = {more, cell, list, viewport};
  await send('Emulation.setDeviceMetricsOverride',{width:1000,height:505,deviceScaleFactor:1,mobile:false});

  async function open(mode) {
    await load(mode);
    await mouse(tag);
    await poll(() => evaluate(`!!document.querySelector(${JSON.stringify(seed)}) && !document.querySelector('.wtg-info-card [aria-busy]')`));
    await evaluate(`document.querySelector(${JSON.stringify(seed)}).scrollIntoView({block:'center'})`);
    await mouse(seed);
    await poll(() => evaluate(`document.querySelectorAll('${cell}').length === 6`));
  }

  async function capture(name) {
    const data = await evaluate(`((${measure.toString()})(${JSON.stringify(selectors)}))`);
    assert.deepEqual(data.errors, []);
    assert.deepEqual([data.media, data.playbackApi], [0, false]);
    await writeFile(join(dest,`${name}.json`),JSON.stringify(data,null,2)+'\n');
    const shot = await send('Page.captureScreenshot',{format:'png',clip: {...data.popup, scale:1}});
    await writeFile(join(dest,`${name}.png`),Buffer.from(shot.data,'base64'));
    return data;
  }

  async function pointerScenario({nonFocusing = false} = {}) {
    await open('related-40');
    // Wheel-equivalent setup: show the pill just inside the card's lower edge.
    // The product is solely responsible for all scrolling after the click.
    await evaluate(`(() => {
      const button = document.querySelector('${more}'), viewport = document.querySelector('${viewport}');
      viewport.scrollTop += button.getBoundingClientRect().bottom - viewport.getBoundingClientRect().bottom + 2;
      window.disclosureClicks = [];
      document.addEventListener('click', e => disclosureClicks.push({trusted:e.isTrusted, target:e.target.closest('button')?.className}),true);
      if (${nonFocusing}) button.addEventListener('mousedown', e => e.preventDefault());
    })()`);
    const prefix = nonFocusing ? 'non-focusing-' : '';
    const before = await capture(`${prefix}before`);
    assert.deepEqual([before.count, before.label, before.moreHit], [6, '+34 daha', true]);
    await mouse(more);
    const after = await capture(`${prefix}opened`);
    assert.deepEqual(after.clicks, [{trusted:true,target:'wtg-info-related-more'}]);
    assert.equal(after.count,40);
    return {before, after};
  }

  const ordinary = await pointerScenario();
  // Some hosts/platforms do not focus buttons on pointer activation. Emulate
  // only that default action; keep Chromium's trusted click and product handler.
  const {before, after} = await pointerScenario({nonFocusing:true});
  console.log(JSON.stringify({ordinary: ordinary.after.firstNew, nonFocusing: after.firstNew,
    counts:[before.count,after.count], cardScroll:[before.cardScroll,after.cardScroll], overflow:after.cardOverflow}));
  assert.ok(after.firstNew.fullyVisible, 'first new artist must be fully visible after a trusted pointer click');
  assert.ok(ordinary.after.firstNew.fullyVisible, 'first new artist must also be visible with native pointer focus');
  assert.equal(before.expanded,'false');
  assert.equal(after.label,'Daha az','the same disclosure must offer collapse after opening');
  assert.equal(after.expanded,'true');
  assert.equal(after.controlsGrid,true);
  assert.equal(after.activeHref,`spotify:artist:${id(807)}`);
  if (after.sidebar) {
    assert.equal(after.cardOverflow,'auto');
    assert.ok(after.cardExtent > after.cardBounds.height && after.cardBounds.height < after.popup.height);
    assert.deepEqual([after.maxHeight,after.listOverflow],['none','visible'],'no nested list scroller');
  } else {
    assert.deepEqual([after.maxHeight,after.listOverflow],['320px','auto'],'legacy disclosure grid scroll');
    assert.ok(after.listHeight<=320 && after.listExtent>after.listHeight);
  }
  assert.deepEqual(after.hrefs,Array.from({length:40},(_,i)=>`spotify:artist:${id(801+i)}`));
  assert.equal(after.avatarWidth,28);
  if (after.sidebar) assert.equal(after.oneColumn,true);
  else assert.equal(after.twoColumns,true);
  assert.equal(after.fallback,'KA');
  await evaluate(`document.querySelector('${more}').scrollIntoView({block:'nearest'})`);
  const footer = await capture('opened-footer');
  assert.equal(footer.moreHit,true);
  assert.equal(footer.actionsAligned,true);
  const {left,right,top,bottom} = footer.gridBounds;
  const y = (Math.max(top,footer.cardBounds.top) + Math.min(bottom,footer.cardBounds.bottom))/2;
  await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:(left+right)/2,y,deltaX:0,deltaY:footer.sidebar ? -600 : 600});
  if (footer.sidebar) await poll(() => evaluate(`document.querySelector('${viewport}').scrollTop < ${footer.cardScroll}`));
  else await poll(() => evaluate(`document.querySelector('${list}').scrollTop > 0`));
  const scrolled = await capture('opened-scrolled');
  if (footer.sidebar) {
    assert.equal(scrolled.listScroll,0);
    assert.equal(scrolled.mainScroll,footer.mainScroll);
    assert.deepEqual(scrolled.popup,footer.popup);
    await evaluate(`document.querySelector('${more}').scrollIntoView({block:'nearest'})`);
  } else {
    assert.equal(scrolled.cardScroll,footer.cardScroll,'wheel inside the related grid must scroll the grid, not the popup');
    assert.equal(scrolled.moreHit,true);
  }
  await mouse(more);
  const closed = await capture('closed');
  assert.deepEqual([closed.count,closed.label,closed.expanded,closed.activeMore,closed.moreHit,closed.listScroll], [6,'+34 daha','false',true,true,0]);

  for (const [mode, code, text, vk, collapse] of [['related-40','Enter','\r',13,'Daha az'],['related-en','Space',' ',32,'Show less']]) {
    await open(mode);
    await evaluate(`document.querySelector('${cell}:nth-child(6)').focus()`);
    await key('Tab','Tab',9);
    const focused = await capture(`focus-${code}`);
    assert.equal(focused.activeMore,true);
    assert.equal(focused.focusVisible,true);
    await key(text === '\r' ? 'Enter' : ' ',code,vk,text);
    const keyboard = await capture(`opened-${code}`);
    assert.deepEqual([keyboard.count,keyboard.expanded,keyboard.label,keyboard.activeHref,keyboard.focusVisible,keyboard.firstNew.fullyVisible],
      [mode === 'related-40' ? 40 : 8,'true',collapse,`spotify:artist:${id(807)}`,true,true]);
    assert.equal(keyboard.maxHeight,!keyboard.sidebar && mode === 'related-40' ? '320px' : 'none');
  }
  console.log('6→40→6; trusted pointer, Tab / Enter / Space, inner scroll, ARIA; --headless=new --mute-audio, visible windows: 0 / audio output: 0');
}

function measure({more, cell, list, viewport}) {
  const vp = document.querySelector(viewport);
  const popup = vp.closest('.spicetify-popup-container').getBoundingClientRect();
  const grid = document.querySelector(list);
  const button = document.querySelector(more);
  const rows = [...grid.querySelectorAll(cell)];
  const active = document.activeElement;
  function visible(node) {
    if (!node) return null;
    const bounds = node.getBoundingClientRect();
    const clips = [vp.getBoundingClientRect(), popup, {top:0,left:0,right:innerWidth,bottom:innerHeight}];
    if (getComputedStyle(grid).overflowY !== 'visible' && grid.contains(node)) clips.push(grid.getBoundingClientRect());
    const width = Math.max(0, Math.min(bounds.right,...clips.map(r=>r.right)) - Math.max(bounds.left,...clips.map(r=>r.left)));
    const height = Math.max(0, Math.min(bounds.bottom,...clips.map(r=>r.bottom)) - Math.max(bounds.top,...clips.map(r=>r.top)));
    return {bounds:bounds.toJSON(), intersectionPx:[width,height], fullyVisible:width>=bounds.width-1 && height>=bounds.height-1};
  }
  const hit = node => {
    if (!node) return false;
    const r = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  };
  const activeHref = active?.dataset.artistUri;
  const first = rows[0].getBoundingClientRect();
  const second = rows[1].getBoundingClientRect();
  return {
    popup:{x:popup.x,y:popup.y,width:popup.width,height:popup.height},
    count:rows.length, hrefs:rows.map(e=>e.dataset.artistUri), firstNew:visible(rows[6]),
    visibleNew:rows.slice(6).filter(row=>visible(row).intersectionPx[1]>0).length,
    sidebar:vp.classList.contains('wtg-artist-scroll'), mainScroll:document.querySelector('.wtg-info-main')?.scrollTop ?? null,
    cardBounds:vp.getBoundingClientRect().toJSON(),cardScroll:vp.scrollTop,cardExtent:vp.scrollHeight,cardOverflow:getComputedStyle(vp).overflowY,
    gridBounds:grid.getBoundingClientRect().toJSON(),listHeight:grid.clientHeight,listExtent:grid.scrollHeight,listScroll:grid.scrollTop,
    maxHeight:getComputedStyle(grid).maxHeight,listOverflow:getComputedStyle(grid).overflowY,
    label:button?.textContent ?? null, expanded:button?.getAttribute('aria-expanded') ?? null,
    controlsGrid:!!button && document.getElementById(button.getAttribute('aria-controls'))===grid,
    moreHit:hit(button), activeMore:active===button, activeHref, focusVisible:active.matches(':focus-visible'),
    actionsAligned:!!button && button.getBoundingClientRect().bottom <= document.querySelector('.wtg-info-related-profile').getBoundingClientRect().top,
    avatarWidth:rows[0].firstElementChild.getBoundingClientRect().width,twoColumns:first.top===second.top && first.left<second.left,
    oneColumn:first.left===second.left && first.bottom<=second.top,
    fallback:rows[2].firstElementChild.textContent, clicks:window.disclosureClicks ?? [],
    errors:qa.errors,media:document.querySelectorAll('audio,video').length,playbackApi:typeof Spicetify.Player.playUri==='function',
  };
}
