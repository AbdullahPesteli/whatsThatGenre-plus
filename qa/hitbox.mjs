import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const selector = '.main-trackInfo-genres :is(.genre-tag,.genre-more-chip,.wtg-family-all,.genre-retry,.genre-source-badge)';

function inspect(selector) {
  const bar = document.querySelector('[data-testid="now-playing-bar"]');
  const row = bar.querySelector('.main-trackInfo-genres');
  const rect = el => el.getBoundingClientRect().toJSON();
  const b = rect(bar);
  const r = rect(row);
  const style = getComputedStyle(row);
  const clips = [];
  for (let el = row; el; el = el.parentElement) {
    const css = getComputedStyle(el), box = rect(el);
    if (css.clip !== 'auto' || css.clipPath !== 'none' ||
        (el !== row && ((css.overflowY !== 'visible' && (r.top < box.top || r.bottom > box.bottom)) ||
          (css.overflowX !== 'visible' && (r.left < box.left || r.right > box.right))))) {
      clips.push({element:el.className,clip:css.clip,clipPath:css.clipPath,overflow:css.overflow});
    }
  }
  const visibility = {height:r.height,display:style.display,visibility:style.visibility,opacity:style.opacity,clips,
    hiddenByLayout:row.hasAttribute('data-wtg-hidden'),
    visible:r.width>0 && r.height===20 && !clips.length && row.checkVisibility({visibilityProperty:true,opacityProperty:true}) && r.top>=b.top && r.bottom<=b.bottom};
  const title = rect(bar.querySelector('a[href*="/track/"]'));
  const artist = rect(bar.querySelector('a[href*="/artist/"]'));
  const meta = {title,artist,bottom:Math.max(title.bottom,artist.bottom)};
  const nativeSelector = '[data-native], [data-testid^="CoverSlot"], a[href], button, input, [role=button], [role=slider], [tabindex]';
  const describe = (el, index) => ({selector: el.dataset.native ? `[data-native="${el.dataset.native}"]` : el.id ? `#${el.id}` : `${el.localName}${el.classList.length ? '.'+[...el.classList].join('.') : ''}`, index, text:el.textContent.trim(), rect:rect(el), zIndex:getComputedStyle(el).zIndex, pointerEvents:getComputedStyle(el).pointerEvents, visible:el.checkVisibility({visibilityProperty:true,opacityProperty:true})});
  const native = [...bar.querySelectorAll(nativeSelector)].filter(el=>!row.contains(el));
  const ours = [...row.querySelectorAll(selector)];
  const inventory = {ours:ours.map(describe),native:native.map(describe)};
  const area = (a,b) => Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top))*Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left));
  const matrix = [], overlaps = [], gaps = [];
  const active = item=>item.visible && item.rect.width>0 && item.rect.height>0;
  for (const a of inventory.ours) for (const [group,items] of Object.entries(inventory)) for (const c of items) {
    if(group==='ours' && a.index>=c.index) continue;
    const cell = {ours:a.index,other:c.index,group,area:active(a)&&active(c)?area(a.rect,c.rect):0};
    matrix.push(cell);
    if(cell.area) overlaps.push({...cell,edges:{left:Math.max(a.rect.left,c.rect.left), right:Math.min(a.rect.right,c.rect.right), top:Math.max(a.rect.top,c.rect.top),bottom:Math.min(a.rect.bottom,c.rect.bottom)}});
    if(group==='ours' && active(a) && active(c)) gaps.push({...cell,gap:Math.max(a.rect.left-c.rect.right,c.rect.left-a.rect.right)});
  }
  const entries = [...ours,...native];
  const geometries = [...inventory.ours,...inventory.native];
  const probe = {total:0,expected:0,deviations:0,oursOverNative:0,samples:[]};
  for(let y=b.top+2;y<b.bottom;y+=4) for(let x=b.left+2;x<b.right;x+=4){
    // Blink hit-tests snapped CSS pixel boxes; the area matrix still uses raw DOMRects.
    const candidates = geometries.flatMap((item,i)=>active(item)&&item.pointerEvents!=='none'&&x>=Math.floor(item.rect.left)&&x<Math.ceil(item.rect.right)&&y>=Math.round(item.rect.top)&&y<Math.floor(item.rect.bottom)?[i]:[]);
    const stack = document.elementsFromPoint(x,y);
    const actual = entries.findIndex(el=>el.contains(stack[0]));
    if(actual>=0 && actual<ours.length && candidates.some(i=>i>=ours.length)) probe.oursOverNative++;
    probe.total++;
    if(candidates.length>1 || actual!==(candidates[0]??-1)) {
      probe.deviations++;
      if(probe.samples.length<20) probe.samples.push({x,y,candidates,actual});
    } else probe.expected++;
  }
  const band = el=>{const range=document.createRange();range.selectNodeContents(el);return range.getBoundingClientRect().toJSON();};
  const clippedBand = el => { const r = band(el), a = rect(el); return {...r,left:Math.max(r.left,a.left),right:Math.min(r.right,a.right)}; };
  const textBands = [bar.querySelector('a[href*="/track/"]'),bar.querySelector('a[href*="/artist/"]')].filter(el=>el.checkVisibility({visibilityProperty:true})).map(clippedBand);
  const chipBands = ours.filter(el=>el.checkVisibility({visibilityProperty:true})).map(band);
  const textCollisions = textBands.flatMap((a,i)=>[...textBands.slice(i+1),...chipBands].map(c=>area(a,c))).filter(Boolean);
  const chips = [...row.querySelectorAll(selector)].filter(el => el.checkVisibility({visibilityProperty:true}) && el.getBoundingClientRect().width > 0).map(el => {
    const box = rect(el);
    const {left,right,top,bottom,width,height} = box;
    const hit = (x,y) => el.contains(document.elementFromPoint(x,y));
    const interactive = el.matches('button');
    return {text:el.innerText, rect:box, interactive,
      pass:{meta:top>=title.bottom+2,top:top>=b.top+4,bottom:bottom<=b.bottom-6,left:left>=b.left+8,right:right<=b.right-8},
      centerHit:!interactive || hit(left+width/2,top+height/2),
      expanded:interactive && [[left-1,top+height/2],[right+1,top+height/2],[left+width/2,top-1],[left+width/2,bottom+1]].some(([x,y])=>hit(x,y))};
  });
  return {visibility,inventory,matrix,overlaps,gaps,probe,textBands,chipBands,textCollisions,meta,metaRow:rect(bar.querySelector('[data-wtg-dock-meta="line"]') ?? row),position:style.position,bar:b,row:r,placement:row.style.cssText,host:row.parentElement.className,padding:[parseFloat(style.paddingTop),parseFloat(style.paddingBottom)],chips};
}

export async function testHitbox({send,evaluate,load,dest}) {
  const results = [], violations = [], hitmaps = [], probes = [];
  const shot = async (name,bar) => writeFile(join(dest,`${name}.png`),Buffer.from((await send('Page.captureScreenshot',{format:'png',clip:{x:bar.x,y:bar.y,width:bar.width,height:bar.height,scale:1}})).data,'base64'));
  for (const style of (process.env.WTG_QA_ALTERNATIVE ? ['capsule'] : ['editorial','instrument','capsule'])) {
    const {identifier} = await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('wtg:row-style',${JSON.stringify(style)}); if (${JSON.stringify(process.env.WTG_QA_LANG ?? '')}) localStorage.setItem('whatsthatgenre:settings', JSON.stringify({lang:${JSON.stringify(process.env.WTG_QA_LANG ?? '')}}));`});
    for (const [width,height] of (process.env.WTG_QA_MUTANT ? [[670,72],[670,64],[670,52]] : [72,64].flatMap(h=>[670,760,900,1280].map(w=>[w,h])).concat(process.env.WTG_QA_EXACT ? [] : [[670,56],[670,52]]))) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
      await load(process.env.WTG_QA_ALTERNATIVE ? 'pointer-family-chips-alternative' : 'pointer-family-chips-six',process.env.WTG_QA_ALTERNATIVE ? 'Alternative' : 'Reggae');
      await evaluate(`document.querySelector('[data-testid="now-playing-bar"]').style.cssText='height:${height}px;--bar-height:${height}px'`);
      await new Promise(r=>setTimeout(r,450));
      const replay = process.env.WTG_QA_VISIBILITY === '1';
      if (replay) {
        await evaluate(`(() => {
          const title = document.querySelector('a[href*="/track/"]');
          const status = document.createElement('span');
          status.textContent = '✓';
          const host = title.closest('.main-nowPlayingWidget-trackInfo');
          host.prepend(status);
          const css = document.createElement('style');
          css.textContent = ':where(footer .main-nowPlayingWidget-trackInfo){align-self:center;padding-bottom:22px}';
          document.head.append(css);
          status.style.cssText = 'position:absolute;left:85px;top:0;color:#1ed760;pointer-events:none';
        })()`);
        await new Promise(r=>setTimeout(r,450));
      }
      const mutant = process.env.WTG_QA_MUTANT;
      const mutation = mutant === 'upper' && height===72 ? [ '.main-trackInfo-genres', 'transform:translateY(-6px);z-index:2' ]
        : mutant === 'plus' && style==='capsule' ? ['.genre-more-chip','transform:translateX(-2px)']
        : mutant === 'plus-overlap' && style==='capsule' ? ['.genre-more-chip','margin-left:-4px;transform:translateX(-2px)']
        : mutant === 'artist-overlap' && height===72 ? ['a[href*="/artist/"]','transform:translateY(10px)']
        : mutant === 'chip18' ? ['.main-trackInfo-genres','height:18px!important;min-height:18px!important']
        : mutant === 'artist' && height===52 ? ['[data-wtg-dock-meta="hidden-artist"]','display:block!important;height:16px;line-height:16px'] : null;
      if(mutation) await evaluate(`document.querySelector(${JSON.stringify(mutation[0])}).style.cssText += ${JSON.stringify(';'+mutation[1])}`);
      if(mutant==='second-row') await evaluate(`document.querySelector('.main-trackInfo-genres').style.transform='translateY(20px)'`);
      if(mutant==='bottom') await evaluate(`(() => {
        const row=document.querySelector('.main-trackInfo-genres'), bar=row.closest('footer');
        row.style.transform='translateY('+(bar.getBoundingClientRect().bottom-row.getBoundingClientRect().bottom)+'px)';
      })()`);
      const {inventory,matrix,overlaps,gaps,probe,...m} = await evaluate(`(${inspect})(${JSON.stringify(selector)})`);
      const id = `${style}-${width}-${height}`;
      hitmaps.push({id,inventory,matrix,overlaps,gaps}); probes.push({id,...probe});
      if (!m.visibility.visible) violations.push(`${id}: row not visible: ${JSON.stringify(m.visibility)}`);
      if (!process.env.WTG_QA_COMPARE && [64,72].includes(height)) {
        const {artist,title} = m.meta;
        if (m.metaRow.height !== 20 || !artist.width || artist.top < m.metaRow.top || artist.bottom > m.metaRow.bottom || artist.right + 4 > m.row.left || m.row.top !== m.metaRow.top || m.position === 'absolute' || m.position === 'fixed' || m.metaRow.top < title.bottom + 2 || m.metaRow.bottom > m.bar.bottom - 6) violations.push(`${id}: two-line contract: artist=${artist.width}×${artist.height}, artist.top=${artist.top}, row.top=${m.row.top}, metadata.height=${m.metaRow.height}, position=${m.position}`);
      }
      if (replay) {
        if (!process.env.WTG_QA_COMPARE && (overlaps.length || probe.deviations || m.textCollisions.length || !m.chips.length || m.chips.some(c=>!Object.values(c.pass).every(Boolean)))) violations.push(`${id}: visibility replay geometry failed (hitbox=${overlaps.length}, probe=${probe.deviations}, text=${m.textCollisions.length})`);
        await shot(`${style}-${width}-${height}`,m.bar);
        results.push({style,width,height,...m});
        continue;
      }
      if (!m.chips.some(c=>c.interactive) || (style==='capsule' && !process.env.WTG_QA_ALTERNATIVE && !m.chips.some(c=>/^\+\d+$/.test(c.text)))) violations.push(`${id}: missing controls`);
      if (overlaps.length || gaps.some(c=>c.gap<4) || probe.deviations || m.textCollisions.length) violations.push(`${id}: overlaps=${overlaps.length}, gaps=${gaps.filter(c=>c.gap<4).length}, probe=${probe.deviations}, text=${m.textCollisions.length}`);
      if (!m.meta.artist.height || m.chips.some(c=>c.interactive && c.rect.height!==20)) violations.push(`${id}: unexpected metadata/chip size`);
      for(const c of m.chips) if(!Object.values(c.pass).every(Boolean) || !c.centerHit || c.expanded) violations.push(`${style}/${width}: ${c.text} ${JSON.stringify(c.pass)}`);
      await shot(`${style}-${width}-${height}`,m.bar);
      if(!mutant && !process.env.WTG_QA_ALTERNATIVE && style==='capsule' && width===670 && height===72){
        for(let i=0;i<12;i++){
          await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
          await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
          if(await evaluate(`document.activeElement?.matches('.main-trackInfo-genres .genre-more-chip')`)) break;
        }
        const focus = await evaluate(`(() => {
          const el=document.querySelector('.main-trackInfo-genres .genre-more-chip');
          el.focus(); const s=getComputedStyle(el);const r=el.getBoundingClientRect();
          const spread=Math.max(0,parseFloat(s.outlineWidth)+parseFloat(s.outlineOffset));
          const ring={top:r.top-spread,bottom:r.bottom+spread,left:r.left-spread,right:r.right+spread};
          const clip=[];
          for(let p=el.parentElement;p;p=p.parentElement){
            const b=p.getBoundingClientRect(), a=getComputedStyle(p);
            if((a.overflowX!=='visible' && (ring.left<b.left+p.clientLeft || ring.right>b.left+p.clientLeft+p.clientWidth)) || (a.overflowY!=='visible' && (ring.top<b.top+p.clientTop || ring.bottom>b.top+p.clientTop+p.clientHeight))) clip.push(p.className);
          }
          return {visible:el.matches(':focus-visible'),style:s.outlineStyle,width:parseFloat(s.outlineWidth),offset:parseFloat(s.outlineOffset),ring,clip};
        })()`);
        m.focus=focus;
        if(!focus.visible || focus.style!=='solid' || focus.width!==2 || focus.clip.length || focus.ring.top<m.bar.top+4 || focus.ring.bottom>m.bar.bottom-6 || focus.ring.left<m.bar.left+8 || focus.ring.right>m.bar.right-8) violations.push(`focus: ${JSON.stringify(focus)}`);
        await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
        // A pending resize can replace +N after the keyboard check. Pin the
        // CSS pseudo-state on the current node for the paint evidence only.
        const {root} = await send('DOM.getDocument');
        const {nodeId} = await send('DOM.querySelector',{nodeId:root.nodeId,selector:'.main-trackInfo-genres .genre-more-chip'});
        await send('CSS.enable');
        await send('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:['focus','focus-visible']});
        if (!process.env.WTG_QA_EXACT) await shot('focus-capsule-670',m.bar);
      }
      results.push({style,width,height,...m});
    }
    await send('Page.removeScriptToEvaluateOnNewDocument',{identifier});
  }
  for (const [name,data] of Object.entries({rects:{fixture:'Synthetic native controls; real product dist, not live Spotify',violations,results},hitmap:hitmaps,probe:probes})) await writeFile(join(dest,`${name}.json`),JSON.stringify(data,null,2)+'\n');
  assert.equal(violations.length,0,violations.join('\n'));
  console.log(`PASS: ${results.length} cells, zero violations`);
}