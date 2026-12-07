import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

function measure() {
  const strip = document.querySelector('.wtg-strip');
  const bar = document.querySelector('footer');
  if (!strip) return null;
  const rect = el => el.getBoundingClientRect().toJSON();
  const s = rect(strip), b = rect(bar);
  const area = (a,c) => Math.max(0,Math.min(a.right,c.right)-Math.max(a.left,c.left))*Math.max(0,Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top));
  const text = [...document.querySelectorAll('.app-name, footer a, footer span, footer button')].map(el=>{const r=document.createRange();r.selectNodeContents(el);return r.getBoundingClientRect().toJSON();});
  const chips = [...strip.querySelectorAll('button')].filter(el=>el.getBoundingClientRect().width);
  const probe = {total:0,deviations:0,overlaps:0};
  for(let y=s.top+2;y<s.bottom;y+=4) for(let x=2;x<s.right;x+=4){
    const hits=chips.filter(el=>{
      const r=rect(el), l=Math.round(r.left), t=Math.round(r.top), right=Math.round(r.right), b=Math.round(r.bottom);
      if(x<l||x>=right||y<t||y>=b) return false;
      const radius=Math.min(r.height/2,parseFloat(getComputedStyle(el).borderTopLeftRadius));
      const dx=Math.max(l+radius-x,0,x-(right-radius));
      const dy=Math.max(t+radius-y,0,y-(b-radius));
      return dx*dx+dy*dy<=(radius+1)**2;
    });
    const stack=document.elementsFromPoint(x,y);
    const actual=stack[0];
    const underlying=stack.find(el=>!strip.contains(el));
    probe.total++;
    if(hits.length>1) probe.overlaps++;
    if(hits.length ? !hits[0].contains(actual) : actual!==underlying) {probe.deviations++; (probe.samples ??= []).push({x,y,actual:actual?.className,hits:hits.map(el=>el.className),boxes:chips.map(rect)});}
  }
  const tag = strip.querySelector('.genre-tag:not([hidden])');
  const family = strip.querySelector('.wtg-family-all');
  const type = el => { const c=getComputedStyle(el); return [c.fontSize,c.lineHeight,c.fontWeight,c.textOverflow]; };
  const provider = strip.querySelector('.wtg-source-provider');
  const source=strip.querySelector('.genre-source-badge');
  return {bar:b,strip:s,inside:bar.contains(strip),barOverlap:area(s,b),textOverlap:text.reduce((n,r)=>n+area(s,r),0),source:source && rect(source), typography: {tag:type(tag), family:type(family), source:source && type(source), familyHeight:rect(family).height, provider:provider && rect(provider)}, probe};
}

function qualityFixture(variant) {
  document.querySelectorAll('[data-qa-quality]').forEach(el => el.remove());
  if (variant === 'absent') return;
  const footer = document.querySelector('footer');
  const track = footer.querySelector('.main-nowPlayingWidget-trackInfo');
  const el = document.createElement(variant === 'button' ? 'button' : 'span');
  el.dataset.qaQuality = '';
  el.textContent = variant === 'empty' ? '' : 'Lossless';
  if (variant === 'role-button') el.setAttribute('role','button');
  if (variant === 'hidden') el.hidden = true;
  const styles = { inset:'margin-left:8px', transparent:'opacity:0', clipped:'position:absolute;clip:rect(0,0,0,0)', 'zero-width':'display:block;width:0;overflow:hidden', tiny:'font-size:2px', oversized:'width:90px', timer:'margin-left:8px', outside:'margin-left:80px' };
  el.style.cssText = styles[variant] || '';
  (variant === 'timer' ? footer.querySelector('.native-center') : track).append(el);
  if (variant === 'multiple') el.after(el.cloneNode(true));
}

export async function testStrip({send,evaluate,load,dest}) {
  const rows=[], probes=[];
  for(const width of [670,760,900,1280]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
    await load('pointer-family-chips-six','Reggae');
    await evaluate(`(() => {
      const bar = document.querySelector('footer');
      const shell = document.createElement('div');
      shell.id = 'main';
      shell.style.cssText = 'position:fixed;inset:0;display:flex;flex-direction:column';
      const page = document.querySelector('.app-name');
      page.style.cssText = 'position:static;flex:1;display:flex;align-items:end';
      bar.style.position = 'relative';
      bar.style.flexShrink = '0';
      bar.before(shell);
      shell.append(page, bar);
    })()`);
    for(const height of [72,64]) {
      await evaluate(`document.querySelector('footer').style.height='${height}px'`);
      await new Promise(r=>setTimeout(r,250));
      if (process.env.WTG_QA_STRIP_MUTANT === 'inside') await evaluate(`document.querySelector('footer').append(document.querySelector('.wtg-strip')); document.querySelector('.wtg-strip').style.bottom='0px'`);
      if (process.env.WTG_QA_STRIP_MUTANT === 'source') await evaluate(`document.querySelector('.wtg-strip .genre-source-badge').remove()`);
      for (const variant of (process.env.WTG_QA_VISIBILITY || 'absent').split(',')) {
        await evaluate(`(${qualityFixture})(${JSON.stringify(variant)})`);
        const quality = await evaluate(`(${measure})()`);
        assert.ok(quality, "22 px strip missing");
        assert.equal(quality.inside, false, "strip must be independent of playback bar");
        assert.equal(quality.barOverlap + quality.textOverlap, 0, `${width}/${height}: native ${variant} overlaps the strip`);
      }
      const result=await evaluate(`(${measure})()`);
      assert.ok(result,'22 px strip missing');
      const {probe,...row}=result;
      assert.equal(row.inside,false,'strip must be independent of playback bar');
      assert.equal(row.strip.height,22);
      assert.equal(row.strip.bottom,row.bar.top);
      assert.equal(row.bar.height,height);
      assert.equal(row.barOverlap+row.textOverlap,0,JSON.stringify({width,height,row}));
      assert.ok(row.source?.width && row.source.bottom<=row.strip.bottom,'visible source missing from strip');
      assert.deepEqual(row.typography.tag, ['12px','16px','600','clip']);
      assert.deepEqual(row.typography.family.slice(0,3), ['12px','16px','500']);
      assert.equal(row.typography.familyHeight,20);
      assert.deepEqual(row.typography.source.slice(0,3), ['10px','16px','700']);
      if(width<900) assert.deepEqual([row.typography.provider?.width,row.typography.provider?.height],[14,14]);
      else assert.equal(row.typography.provider,null);
      assert.equal(probe.deviations+probe.overlaps,0,JSON.stringify({width,height,probe}));
      rows.push({width,height,...row}); probes.push({width,height,...probe});
      const {data}=await send('Page.captureScreenshot',{format:'png',clip:{x:0,y:row.strip.top-8,width,height:height+30,scale:1}});
      await writeFile(join(dest,`${width}-${height}.png`),Buffer.from(data,'base64'));
    }
  }
  for(const [name,data] of [['rects',rows],['probe',probes]]) await writeFile(join(dest,`${name}.json`),JSON.stringify(data,null,2)+'\n');
  console.log(`Strip: ${rows.length} cells; ${probes.reduce((n,p)=>n+p.total,0)} points`);
}