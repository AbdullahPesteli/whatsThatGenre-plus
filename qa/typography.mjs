import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const roles = [
  ['Tür başlığı', '.spicetify-popup-title', 1, 24, 28, 700, 1],
  ['Sanatçı adı', '.wtg-artist-name', 2, 20, 24, 700, 1],
  ['Liste adı', '.wtg-info-playlist-name', 3, 14, 20, 600, 1],
  ['Parça adı', '.wtg-artist-track .wtg-info-related-name', 3, 14, 20, 600, 1],
  ['Benzer sanatçı adı', '.wtg-info-related-artist .wtg-info-related-name', 3, 14, 20, 600, 1],
  ['Izgara adı', '.wtg-info-artist > span:last-child', 3, 14, 20, 600, 1],
  ['Tür tanımı', '.wtg-info-description', 4, 13, 18, 400, .85],
  ['Biyografi', '.wtg-artist-bio', 4, 13, 18, 400, .85],
  ['Aylık dinleyici', '.wtg-artist-listeners', 5, 12, 16, 500, .75],
  ['Liste takipçisi', '.wtg-info-playlist-meta', 5, 12, 16, 500, .75],
  ['Parça süresi', '.wtg-artist-duration', 5, 12, 16, 500, .75],
  ['Izgara radyo', 'button.wtg-info-radio', 5, 12, 16, 500, .75],
  ['Panel radyo', 'button.wtg-artist-radio', 5, 12, 16, 500, .75],
  ['Profil bağlantısı', '.wtg-info-related-profile', 5, 12, 16, 500, .75],
  ['Alt bağlantılar', '.wtg-info-links a', 5, 12, 16, 500, .75],
  ['Benzerleri genişlet', '.wtg-info-related-more', 5, 12, 16, 500, .75],
  ['İlgili türler', '.wtg-info-related button', 5, 12, 16, 500, .75],
  ['Sol bölüm etiketleri', '.wtg-info-main h3', 6, 11, 16, 700, .65],
  ['Panel bölüm etiketleri', '.wtg-artist-content h5', 6, 11, 16, 700, .65],
  ['Kaynak', '.wtg-info-attribution, .wtg-info-attribution a', 6, 11, 16, 400, .65],
];

export async function testTypography({send, evaluate: ev, poll, load, tag, dest, key}) {
  const q = JSON.stringify;
  const one = selector => `document.querySelector(${q(selector)})`;
  const rect = selector => ev(`${one(selector)}.getBoundingClientRect().toJSON()`);
  const card = '.wtg-info-card', left = '.wtg-info-main', panel = '.wtg-info-artist-panel',
    shell = '.spicetify-popup-container', tile = '.wtg-info-artist-tile', artist = `${tile} .wtg-info-artist`,
    current = `${artist}[aria-current="true"]`, bio = '.wtg-artist-bio', track = '.wtg-artist-track';
  const scenario = process.env.WTG_QA_TYPOGRAPHY;
  const click = async selector => {
    const {x, y, hit} = await ev(`(() => {
      const el = ${one(selector)};
      el.scrollIntoView({block:'nearest'});
      const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
      return {x, y, hit:el.contains(document.elementFromPoint(x,y))};
    })()`);
    assert.ok(hit, `İşaretçi hedefi: ${selector} @ ${x}, ${y}`);
    await send('Input.dispatchMouseEvent', {type:'mousePressed', button:'left', clickCount:1, x, y});
    await send('Input.dispatchMouseEvent', {type:'mouseReleased', button:'left', clickCount:1, x, y});
  };
  const count = selector => ev(`document.querySelectorAll(${q(selector)}).length`);
  const setup = async (width, cardWidth) => {
    await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
    await load('pointer-full');
    await click(tag);
    await poll(async () => (await count(artist)) > 1 && (await count(`${card} [aria-busy]`)) === 0 && (await count('.wtg-info-attribution')) === 1);
    assert.equal(await count(current),0);
    if (cardWidth) await ev(`${one(shell)}.style.width = '${cardWidth}px'`);
    await click(artist);
    await poll(async () => (await count(track)) === 5 && (await count(bio)) === 1);
    await poll(async () => Math.abs((await rect(panel)).right - (await rect(card)).right) < .5 || !!cardWidth);
    await ev(`${one(left)}.scrollTop = 0`);
  };
  const capture = async (name, selector, first = false) => {
    const r = await rect(first ? `${selector}:first-child` : selector);
    const clip = {x:Math.floor(r.left),y:Math.floor(r.top),width:Math.ceil(r.width),height:Math.ceil(r.height),scale:1};
    const {data} = await send('Page.captureScreenshot', {format:'png',clip});
    await writeFile(join(dest,`${name}.png`), Buffer.from(data,'base64'));
  };
  const geometry = async width => {
    await setup(900,width);
    return ev(`(() => {
      const c=${one(card)}, l=${one(left)}, p=${one(panel)}, s=p.querySelector('.wtg-artist-scroll');
      const C=c.getBoundingClientRect(), L=l.getBoundingClientRect(), P=p.getBoundingClientRect();
      return {card:C.width, inner:c.clientWidth, left:L.width, right:P.width, gutter:P.left-L.right,
        divider:parseFloat(getComputedStyle(p).borderLeftWidth), total:P.right-L.left,
        overflow:Math.max(0,P.right-C.right,c.scrollWidth-c.clientWidth,l.scrollWidth-l.clientWidth,s.scrollWidth-s.clientWidth),
        leftScroll:getComputedStyle(l).overflowY, rightScroll:getComputedStyle(s).overflowY};
    })()`);
  };
  const widths = [await geometry(696), await geometry(760)];
  const styles = [];
  const sample = selector => ev(`Array.from(document.querySelectorAll(${q(selector)}), el => {
    const style=getComputedStyle(el), bg=[]; let opacity=1;
    for(let node=el;node;node=node.parentElement){
      const cs=getComputedStyle(node); opacity*=Number(cs.opacity); bg.unshift(cs.backgroundColor);
      if(/^rgb\\(/.test(cs.backgroundColor)) break;
    }
    return {size:parseFloat(style.fontSize), line:parseFloat(style.lineHeight), weight:Number(style.fontWeight),
      color:style.color, opacity, bg, spacing:parseFloat(style.letterSpacing), transform:style.textTransform};
  })`);
  for (const [name, selector, tier, size, line, weight, alpha] of roles) {
    const measured = await sample(selector);
    styles.push({name,tier,size,line,weight,alpha,measured});
  }
  const chosen = await ev(`(() => {
    const t=${one(tile)}, a=${one(artist)}, s=getComputedStyle(t), mark=getComputedStyle(t,'::after');
    return {current:a.getAttribute('aria-current'), frame:[s.outlineWidth,s.outlineStyle,s.outlineColor,s.outlineOffset], shadow:s.boxShadow, fill:s.backgroundColor,
      mark:mark.content, markWidth:mark.width, markHeight:mark.height,
      visible:mark.display !== 'none' && mark.visibility === 'visible' && Number(mark.opacity) > 0};
  })()`);
  const measured = {widths, styles, chosen, rows:{}, gaps:{}};
  for (const [name, selector] of Object.entries({track, related:'.wtg-info-related-artist', playlist:'.wtg-info-playlist', tile, avatar:'.wtg-artist-header .wtg-info-related-avatar', photo:'.wtg-info-artist .wtg-info-avatar', pill:'button.wtg-info-radio'})) {
    const r = await rect(selector);
    measured.rows[name] = [r.width,r.height];
  }
  const gap = async (a,b) => (await rect(b)).top - (await rect(a)).bottom;
  measured.gaps = {
    title:await gap('.spicetify-popup-title','.wtg-info-main header p'),
    source:await gap('.wtg-info-description','.wtg-info-attribution'),
    artistSection:await gap('.wtg-info-main h3','.wtg-info-artists'),
    hero:await gap('.wtg-artist-header',bio),
    bio:await gap(bio,'.wtg-artist-tracks h5'),
    trackSection:await gap('.wtg-artist-tracks h5',track),
    relatedSection:await gap('.wtg-info-related-body h5','.wtg-info-artist-related-list'),
    panelSections:await gap('.wtg-artist-tracks','.wtg-info-related-body'),
  };
  const failures = [];
  const check = (label, fn) => {try { fn(); } catch(error) { failures.push(label); console.error(`${label}: ${error.message}`); }};
  const nums = value => value.match(/[\d.]+/g).map(Number);
  const composite = (fg, bg, alpha = fg[3] ?? 1) => fg.slice(0,3).map((v,i) => v*alpha + bg[i]*(1-alpha));
  const luminance = rgb => rgb.map(v => v/255).map(v => v<=.04045 ? v/12.92 : ((v+.055)/1.055)**2.4).reduce((n,v,i) => n+v*[.2126,.7152,.0722][i],0);
  const minContrast = style => Math.min(...style.measured.map(s => {
    const fg = nums(s.color), opacity = s.opacity*(fg[3] ?? 1);
    const bg = s.bg.map(nums).reduce((base, color) => composite(color,base),[0,0,0]);
    const values = [luminance(bg),luminance(composite(fg,bg,opacity))].sort((a,b)=>a-b);
    s.effectiveOpacity = opacity;
    return (values[1]+.05)/(values[0]+.05);
  }));
  for (const role of styles) role.contrast = minContrast(role);
  const first = label => styles.find(r => r.name === label).measured[0];
  check('Biyografi etiketin üst kademesinde (en az 2 px)', () => assert.ok(first('Biyografi').size - first('Panel bölüm etiketleri').size >= 2 && first('Biyografi').weight !== first('Panel bölüm etiketleri').weight, JSON.stringify([first('Biyografi'),first('Panel bölüm etiketleri')])));
  check('Seçili hücre: aria-current, çerçeve ve ✓', () => {
    assert.equal(chosen.current,'true');
    assert.deepEqual(chosen.frame,["1px","solid","rgba(255, 255, 255, 0.55)","-1px"]);
    assert.equal(chosen.shadow,"none");
    assert.equal(chosen.fill,'rgb(40, 40, 40)');
    assert.ok(chosen.visible && chosen.mark === '"✓"' && parseFloat(chosen.markWidth)>0);
  });
  for (const role of styles) check(role.name, () => {
    assert.ok(role.measured.length, 'Öğe bulunamadı');
    for (const s of role.measured) {
      assert.deepEqual([s.size,s.line,s.weight,s.effectiveOpacity],[role.size,role.line,role.weight,role.alpha]);
      if (role.tier === 6 && role.weight === 700) {
        assert.equal(s.transform,'uppercase');
        assert.equal(s.spacing,.88);
      }
    }
    assert.ok(role.contrast >= 7, `Kontrast ${role.contrast}`);
  });
  check('Kolonlar taşmıyor', () => {
    for (const w of widths) {
      assert.deepEqual([w.inner,w.right,w.gutter,w.divider,w.overflow,w.leftScroll,w.rightScroll],[w.card,340,12,1,0,'auto','auto']);
      assert.equal(w.total,w.card);
    }
  });
  for (const [name, expected] of Object.entries({track:36,related:36,playlist:56,tile:92,avatar:48,photo:40,pill:24}))
    check(`Satır/öğe yüksekliği: ${name}`, () => assert.ok(Math.abs(measured.rows[name][1]-expected)<=1, `${measured.rows[name][1]} ≠ ${expected}`));
  check('Izgara 88 px', () => assert.equal(measured.rows.tile[0],88));
  check('Dikey ritim', () => assert.deepEqual(measured.gaps,{title:8,source:4,artistSection:8,hero:12,bio:16,trackSection:8,relatedSection:8,panelSections:20}));
  if (scenario !== 'mutant') {
    await capture('01-genis',shell);
    await capture('02-secili',tile,true);
    if (scenario !== 'baseline') {
      await click(`${tile}:nth-child(2) .wtg-info-artist`);
      assert.equal(await count(current),1);
      assert.equal(await ev(`${one(current)}.closest(${q(tile)}).matches(':nth-child(2)')`),true);
      await click('.wtg-info-related-artist');
      assert.equal(await count(current),0,'Izgara dışı benzer sanatçı eski hücreyi seçili bırakmaz');
      await key('Escape','Escape',27);
      assert.equal(await count(current),0);
      assert.equal(await ev(`document.activeElement === ${one(`${tile}:nth-child(2) .wtg-info-artist`)}`),true);
    }
    await setup(420);
    await capture('03-dar',shell);
    if (scenario !== 'baseline') {
      assert.equal(await count(current),1);
      await key('Escape','Escape',27);
      assert.equal(await count(current),0);
    }
  }
  measured.failures = failures;
  await writeFile(join(dest,'olcum.json'),JSON.stringify(measured,null,2)+'\n');
  console.log(JSON.stringify({widths, chosen, rows:measured.rows, gaps:measured.gaps, failures}));
  assert.equal(failures.length,0,failures.join(' · '));
}
