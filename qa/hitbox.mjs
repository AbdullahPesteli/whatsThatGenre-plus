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
  const chips = [...row.querySelectorAll(selector)].filter(el => el.checkVisibility() && el.getBoundingClientRect().width > 0).map(el => {
    const box = rect(el);
    const {left,right,top,bottom,width,height} = box;
    const hit = (x,y) => el.contains(document.elementFromPoint(x,y));
    const interactive = el.matches('button');
    return {text:el.innerText, rect:box, interactive,
      pass:{top:top>=b.top+4,bottom:bottom<=b.bottom-6,left:left>=b.left+8,right:right<=b.right-8},
      centerHit:!interactive || hit(left+width/2,top+height/2),
      expanded:interactive && [[left-1,top+height/2],[right+1,top+height/2],[left+width/2,top-1],[left+width/2,bottom+1]].some(([x,y])=>hit(x,y))};
  });
  return {bar:b,row:r,placement:row.style.cssText,host:row.parentElement.className,padding:[parseFloat(style.paddingTop),parseFloat(style.paddingBottom)],chips};
}

export async function testHitbox({send,evaluate,load,dest}) {
  const results = [], violations = [];
  const shot = async (name,bar) => writeFile(join(dest,`${name}.png`),Buffer.from((await send('Page.captureScreenshot',{format:'png',clip:{x:bar.x,y:bar.y,width:bar.width,height:bar.height,scale:1}})).data,'base64'));
  for (const style of ['editorial','instrument','capsule']) {
    const {identifier} = await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('wtg:row-style',${JSON.stringify(style)});`});
    for (const width of [670,760,900,1280]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
      await load('pointer-family-chips-six','Reggae');
      if (process.env.WTG_QA_ZERO_PADDING) await evaluate(`(() => {
        document.querySelector('.main-trackInfo-genres').style.paddingBlock = '0';
        window.dispatchEvent(new Event('resize'));
      })()`);
      await new Promise(r=>setTimeout(r,250));
      const m = await evaluate(`(${inspect})(${JSON.stringify(selector)})`);
      assert.ok(m.chips.some(c=>c.interactive), `${style}/${width}: missing controls`);
      if(style==='capsule') assert.ok(m.chips.some(c=>/^\+\d+$/.test(c.text)), 'missing six-genre overflow');
      if(m.padding[0]<4 || m.padding[1]<6) violations.push(`${style}/${width}: row padding ${m.padding}`);
      for(const c of m.chips) if(!Object.values(c.pass).every(Boolean) || !c.centerHit || c.expanded) violations.push(`${style}/${width}: ${c.text} ${JSON.stringify(c.pass)}`);
      await shot(`${style}-${width}`,m.bar);
      if(style==='capsule' && width===670){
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
        await shot('focus-capsule-670',m.bar);
      }
      results.push({style,width,...m});
    }
    await send('Page.removeScriptToEvaluateOnNewDocument',{identifier});
  }
  await writeFile(join(dest,'rects.json'),JSON.stringify({fixture:'96 px docked playback bar; not live Spotify',violations,results},null,2)+'\n');
  assert.equal(violations.length,0,violations.join('\n'));
  console.log(`PASS: ${results.length} cells, zero violations`);
}
