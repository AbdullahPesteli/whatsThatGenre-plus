import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const row = '.main-trackInfo-genres';
const style = `document.querySelector('${row}')?.dataset.style ?? null`;
const storage = 'wtg:row-style';

export async function testRowStyles({send,evaluate,poll,load,dest}) {
  const album = () => load('pointer-family-chips-album','Electronic');
  const frame = () => evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
  const expect = async (value) => { await frame(); assert.equal(await evaluate(style),value,'mounted row must use selected style'); };
  await album();
  if (process.env.WTG_ROW_STYLE) {
    await expect(process.env.WTG_ROW_STYLE);
    console.log('QA env → browser global → mounted row:', process.env.WTG_ROW_STYLE);
    return;
  }
  await expect('editorial');
  await evaluate(`localStorage.setItem('${storage}','capsule')`);
  await album();
  await expect('capsule');
  await evaluate(`localStorage.setItem('${storage}','invalid')`);
  await album();
  await expect('editorial');
  await send('Page.addScriptToEvaluateOnNewDocument',{source:'globalThis.WTG_ROW_STYLE="instrument"; localStorage.setItem("wtg:row-style","capsule");'}).then(async ({identifier}) => {
    await album();
    await expect('instrument');
    assert.equal(await evaluate(`localStorage.getItem('${storage}')`),'capsule');
    await send('Page.removeScriptToEvaluateOnNewDocument',{identifier});
  });
  await album();
  await expect('capsule');
  await testSettings({send,evaluate,poll,expect,album});
  const records = [];
  for (const width of [670,760,900,1280]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
    let controls;
    for (const variant of ['editorial','instrument','capsule']) {
      await evaluate(`localStorage.setItem('${storage}',${JSON.stringify(variant)})`);
      await album();
      await expect(variant);
      const m = await evaluate(`(${measure})()`);
      for (const item of [...m.controls,m.source]) item.style.contrast = contrast(item.style.color,item.backgrounds);
      assert.equal(m.overflow,0,`${variant} @ ${width}: ${JSON.stringify([m.rect,m.controls,m.source])}`);
      assert.equal(m.documentOverflow,0);
      assert.equal(m.rect.height,36);
      const compact = variant==='capsule' && width<900;
      assert.deepEqual(m.controls.map(c=>c.text),compact && width===670 ? ['+1'] : ['Electronic','Komşular']);
      if (!compact) {
        controls ??= m.controls.map(c=>c.rect);
        assert.deepEqual(m.controls.map(c=>c.rect),controls,`${variant} @ ${width}: hitboxes`);
      }
      for (const {rect,style:s,hit} of m.controls) {
        assert.ok(rect.width >= 24 && rect.height >= 24 && hit);
        assert.ok(rect.left >= m.rect.left && rect.right <= m.rect.right);
        assert.ok(rect.top >= m.rect.top && rect.bottom <= m.rect.bottom);
        assert.equal(s.transitionDuration,'0s');
      }
      for (const s of [...m.controls.map(c=>c.style),m.source.style]) {
        assert.ok(parseFloat(s.fontSize)>=10);
        assert.equal(s.boxShadow,'none');
        assert.equal(s.backgroundImage,'none');
        assert.ok(s.contrast>=7);
      }
      assert.equal(m.source.hidden,!compact && width===670);
      assert.equal(m.source.clipped,!compact && width===760);
      assert.equal(m.controls[0].clipped,!compact && width===670);
      if (m.controls[1]) assert.equal(m.controls[1].clipped,false);
      assert.equal(m.source.text,compact?'DA':'Albüm · Deezer');
      assert.equal(m.source.aria,'kaynak: Albüm · Deezer');
      if (!m.source.hidden) assert.ok(m.source.rect.right<=m.rect.right);
      assert.ok(m.genreTitle.includes('Deezer'),'provenance remains readable on the genre tooltip');
      assert.equal(m.animations,0);
      if (variant==='editorial') {
        assert.equal(m.controls[0].style.textDecorationLine,'underline');
        assert.equal(m.controls[1].style.textTransform,'uppercase');
        assert.equal(m.controls[1].style.letterSpacing,'0.8px');
      }
      if (variant==='instrument') {
        assert.equal(m.tick.width,'2px');
        assert.equal(m.legend.width,'2px');
        assert.equal(m.meter.content,'""');
        assert.equal(m.controls[0].style.fontVariantNumeric,'tabular-nums');
      }
      if (variant==='capsule') {
        assert.equal(m.group.borderTopWidth,'1px');
        assert.equal(m.group.borderTopColor,'rgba(255, 255, 255, 0.1)');
        assert.equal(m.group.borderRadius,'12px');
        assert.equal(m.group.backgroundColor,'rgba(255, 255, 255, 0.04)');
      }
      // The caption is outside the player; it records the measured DOM attribute in the PNG.
      await evaluate(`document.querySelector('.app-name').textContent += ' · data-style='+document.querySelector('${row}').dataset.style+' · '+innerWidth+' px';`);
      const {data} = await send('Page.captureScreenshot',{format:'png'});
      const file = `${variant}-${width}.png`;
      await writeFile(join(dest,file),Buffer.from(data,'base64'));
      assert.equal(redPixels(join(dest,file),m.rect),0,`${file}: red row pixels`);
      records.push({file,width,...m});
    }
  }
  await writeFile(join(dest,'measurements.json'),JSON.stringify(records,null,2)+'\n');

  await evaluate(`localStorage.setItem('${storage}','instrument')`);
  await album();
  await expect('instrument');
  const count = () => evaluate(`document.querySelector('${row}').getAnimations({subtree:true}).length`);
  await evaluate('qa.familyResume()');
  await poll(async () => await count() === 1);
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await frame();
  assert.equal(await count(),0);
  await send('Emulation.setEmulatedMedia',{features:[]});
  await poll(async () => await count() === 1);
  await evaluate('qa.familyPause()');
  await frame();
  assert.equal(await count(),0);
  await load('pointer-family-chips-none','Electronic');
  assert.equal(await evaluate(`!!document.querySelector('${row} .genre-source-badge')`),false);
  assert.deepEqual(await evaluate('qa.errors'),[]);
  console.log('PASS settings, storage, override, 12 frames, playback-only motion and reduced motion');
}
function measure() {
  const row = document.querySelector('.main-trackInfo-genres');
  const group = row.querySelector('.wtg-row-controls');
  const source = row.querySelector('.genre-source-badge');
  const rect = el => el.getBoundingClientRect().toJSON();
  const styles = (el,pseudo) => {
    const s = getComputedStyle(el,pseudo);
    return Object.fromEntries('fontSize lineHeight fontWeight color backgroundColor backgroundImage boxShadow borderTopWidth borderTopColor borderRadius letterSpacing textOverflow textTransform textDecorationLine fontVariantNumeric transitionDuration animationName content width'.split(' ').map(k=>[k,s[k]]));
  };
  const backgrounds = el => {
    const layers = [];
    for (let e=el;e;e=e.parentElement) layers.unshift(getComputedStyle(e).backgroundColor);
    return layers;
  };
  const controls = [...group.querySelectorAll('button')].filter(el=>el.checkVisibility()).map(el=>{
    const r = rect(el);
    return {text:el.textContent,title:el.title,rect:r,style:styles(el),backgrounds:backgrounds(el),hit:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),clipped:el.scrollWidth>el.clientWidth};
  });
  return {style:row.dataset.style,rect:rect(row),overflow:row.scrollWidth-row.clientWidth,documentOverflow:document.documentElement.scrollWidth-innerWidth,
    controls,genreTitle:group.querySelector('.genre-tag').title,group:styles(group),tick:styles(group.querySelector('.genre-tag'),'::before'),legend:styles(source,'::before'),meter:styles(group,'::after'),
    source:{text:source.textContent,aria:source.getAttribute('aria-label'),hidden:source.hidden,clipped:source.scrollWidth>source.clientWidth,rect:rect(source),style:styles(source),backgrounds:backgrounds(source)},animations:row.getAnimations({subtree:true}).length};
}

function contrast(color, layers) {
  const composite = (bg, css) => {
    const [r,g,b,a=1] = css.match(/[\d.]+/g).map(Number);
    return [r,g,b].map((c,i)=>c*a + bg[i]*(1-a));
  };
  const bg = layers.reduce(composite,[255,255,255]);
  const lum = rgb => rgb.map(x=>x/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[0.2126,0.7152,0.0722][i],0);
  return (lum(composite(bg,color))+0.05)/(lum(bg)+0.05);
}

function redPixels(file, box) {
  const crop = `${Math.ceil(box.width)}x${Math.ceil(box.height)}+${Math.floor(box.x)}+${Math.floor(box.y)}`;
  const rgb = execFileSync('magick',[file,'-crop',crop,'-depth','8','rgb:-']);
  let count = 0;
  for(let i=0;i<rgb.length;i+=3) if(rgb[i]>rgb[i+1]+30 && rgb[i]>rgb[i+2]+30) count++;
  return count;
}

// Only the host React/PopupModal boundary is stubbed. The production bundle
// creates the select, owns its handler and persists the preference.
function installSettingsHost() {
  const sp = Spicetify;
  const h = (type, props, ...kids) => ({type,props,kids});
  sp.React = {createElement:h,useState:v=>[v,()=>{}]};
  const render = node => {
    if (typeof node === 'string') return document.createTextNode(node);
    if (typeof node.type === 'function') return render(node.type(node.props));
    const el = document.createElement(node.type);
    for (const kid of node.kids) el.append(render(kid));
    for (const [k,v] of Object.entries(node.props ?? {})) {
      if (k === 'style') Object.assign(el.style,v);
      else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value' || k === 'disabled') el[k] = v;
      else if (k !== 'key') el.setAttribute(k,v);
    }
    return el;
  };
  const display = sp.PopupModal.display;
  sp.PopupModal.display = (opts) => display({...opts, content: opts.content instanceof Node ? opts.content : render(opts.content)});
  const pause = sp.Player.pause;
  sp.Player.pause = (...args) => { qa.pauseCalls = (qa.pauseCalls ?? 0) + 1; return pause?.(...args); };
}

async function testSettings({send,evaluate,poll,expect,album}) {
  await evaluate(`(${installSettingsHost})()`);
  await evaluate('qa.familyResume()');
  const box = await evaluate(`document.querySelector('${row} .genre-tag').getBoundingClientRect().toJSON()`);
  const loc = {x:box.x+box.width/2,y:box.y+box.height/2,button:'right',clickCount:1};
  await send('Input.dispatchMouseEvent',{...loc,type:'mousePressed'});
  await send('Input.dispatchMouseEvent',{...loc,type:'mouseReleased'});
  const select = `document.querySelector('select[aria-label="Alt çubuk dili"]')`;
  await poll(()=>evaluate(`!!${select}`));
  assert.deepEqual(await evaluate(`Array.from(${select}.options,e=>[e.value,e.textContent])`),[['editorial','Editoryal'],['instrument','Enstrümantal'],['capsule','Kapsül']]);
  await evaluate(`window.before = {dialog:document.querySelector('[data-wtg-panel]'),tag:document.querySelector('${row} .genre-tag'),button:document.querySelector('${row} .wtg-family-all'),playing:Spicetify.Player.data}; ${select}.focus()`);
  // Native select popup is OS UI in this harness; exercise the renderer's
  // change binding without opening the desktop popup.
  await evaluate(`${select}.value='instrument'; ${select}.dispatchEvent(new Event('change',{bubbles:true}));`);
  await expect('instrument');
  assert.equal(await evaluate(`localStorage.getItem('${storage}')`),'instrument');
  assert.deepEqual(await evaluate(`[
    before.dialog.isConnected,
    before.tag === document.querySelector('${row} .genre-tag'),
    before.button === document.querySelector('${row} .wtg-family-all'),
    Spicetify.Player.data === before.playing,
    Spicetify.Player.data.isPaused, qa.hides, qa.familyPlays.length, qa.pauseCalls ?? 0
  ]`),[true,true,true,true,false,0,0,0]);
  await album();
  await expect('instrument');
  // Cross-context StorageEvent contract and English label on the same renderer.
  await evaluate(`localStorage.setItem('${storage}','capsule'); dispatchEvent(new StorageEvent('storage',{key:'${storage}',storageArea:localStorage,newValue:'capsule'}));`);
  await expect('capsule');
  await evaluate(`localStorage.setItem('whatsthatgenre:settings','{"v":1,"lang":"en"}'); (${installSettingsHost})(); document.querySelector('${row}').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));`);
  assert.equal(await evaluate(`document.querySelector('select[aria-label="Now-playing bar style"]')?.value`),'capsule');
  assert.deepEqual(await evaluate('qa.errors'),[]);
}
