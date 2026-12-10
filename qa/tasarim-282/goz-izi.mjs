// Göz izi modeli: sabitleme noktası = öğenin sol kenarı (okuma başlangıcı), y = dikey orta; geri sıçrama = önceki noktaya göre dx<-24 veya dy<-24 px.
// "Önce": canlı karelerden elle okunmuş SOL KENAR/üst-orta noktaları (tahmini okuma sırası, gerçek göz takibi DEĞİL).
// "Sonra": prototip.html'den ölçülen gerçek kutu merkezleri (#trace).
import fs from 'node:fs'; import {execFileSync} from 'node:child_process';
const D=new URL('.',import.meta.url).pathname;
const CH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const back=(p)=>{const j=[];for(let i=1;i<p.length;i++){const dx=p[i].x-p[i-1].x,dy=p[i].y-p[i-1].y;
  if(dx<-24||dy<-24)j.push({from:p[i-1].n,to:p[i].n,dx:Math.round(dx),dy:Math.round(dy),kind:dx<-24&&dy<-24?'sol+yukarı':dx<-24?'sola':'yukarı'})}return j};
// --- ÖNCE (orijinal piksel, kare başına) ---
const before={
 'zincir-278':{src:'../live-e2e/runs/2026-12-09-278/zincir-278.png',w:1640,h:980,stops:[
  ['Pop (başlık)',34,66],['bir müzik türü · EN',34,108],['sağ üst: hedef ikonu',508,68],['sağ üst: ^ ikonu',562,68],
  ['Parça radyosu',34,182],['Komşular',266,182],['Tür kartı →',456,182],
  ['Adiós ayer',94,256],['süre 5:02',546,266],['At Night - Afterlife Remix',94,306],['Afterlife · Benzer sanatçı · Spotify',94,332],['süre 5:46',546,316],
  ['Summer Sun…',94,356],['Chris Coco · Benzer sanatçı',94,382],['süre 5:01',546,366],['More Than Ever People…',94,406],['Levitation · Benzer sanatçı',94,432],['süre 7:19',546,416],
  ['Tümünü aç →',34,874],['alt çapa: Pop · Komşular · DEEZER',20,952],
  ['breadcrumb ‹ Bosaxi › More Than… › Levitation',640,52],
  ['PARÇA More Than Ever People',636,114],['kapak',636,190],['başlık More Than…',760,156],['Levitation (link)',760,194],['7:19',760,228],['Benzer sanatçı · Spotify',640,264],
  ['Çal',636,330],['Sıraya ekle',930,330],['Parça radyosu',636,384],['Buradan devam et',870,384],
  ['SANATÇI Levitation',1136,114],['avatar',1136,184],['Levitation (ad)',1250,184],['EN ÇOK DİNLENEN',1136,272],
  ['parça listesi',1140,316],['süreler',1560,316],['BENZER SANATÇILAR',1136,594],['avatar+ad listesi',1140,640],['Profile git',1136,874]]},
 '273-kirpik':{src:'../live-e2e/runs/2026-12-09-274/273-kirpik.png',w:1300,h:760,stops:[
  ['Hip-Hop/Rap (başlık)',14,70],['sağ üst: hedef ikonu',490,68],['sağ üst: ^ ikonu',540,68],['açıklama (2 satır, kırpık "…")',14,123],
  ['Parça radyosu',14,209],['Komşular',246,209],['Tür kartı →',434,209],
  ['Coffee House No. 5',74,283],['süre 3:35',527,294],['Anger Of The Earth',74,333],['Nomak · Benzer sanatçı · Spotify',74,358],['süre 3:06',527,344],
  ['Hope Springs Eternal',74,383],['Witness · Benzer sanatçı · Spotify',74,408],['süre 1:56',527,394],['Soul Of Freedom…',74,433],['Uyama Hiroto · Benzer sanatçı',74,458],['süre 5:02',527,444],
  ['Tümünü aç →',14,495],['alt çapa: Hip-Hop/Rap · Komşular · DEEZER',18,573]]}
};
const bj={};
for(const [k,v] of Object.entries(before)){
  const p=v.stops.map((s,i)=>({n:i+1,name:s[0],x:s[1],y:s[2]}));
  bj[k]={stops:p.length,jumps:back(p),pts:p};
}
// --- SONRA ---
const trace=(hash,w,h)=>{const out=execFileSync(CH,['--headless=new','--disable-gpu',`--window-size=${w},${h}`,'--virtual-time-budget=4000','--dump-dom',`file://${D}prototip.html#${hash}`],{maxBuffer:1e8,stdio:['ignore','pipe','ignore']}).toString();
  const m=/<pre id="trace-out"[^>]*>([\s\S]*?)<\/pre>/.exec(out);return JSON.parse(m[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>'))};
const pt=(s)=>({n:s.n,name:s.text,x:s.x,y:s.y+s.h/2});
const after={};
{ // S2: tüm flyout: başlık, neden, 5 satır (ad+neden), Tür kartı
  const t=trace('s2,k,trace',1280,800); const p=t.stops.map(pt); after.s2={w:1280,pts:p,jumps:back(p),stats:{capWords:t.capWords,flyWords:t.flyWords,flyWordsRaw:t.flyWordsRaw}}; }
for(const [w,h] of [[1280,800],[1600,900]]){
  const t=trace('s3,k,trace',w,h); const S=t.stops; const f=S.filter(s=>s.col===0), c1=S.filter(s=>s.col===1), c2=S.filter(s=>s.col===2);
  // birincil yol: başlık, neden, seçili satır (ad+neden), parça başlığı, sanatçı linki, sanatçı adı, geçmiş, tür çipi
  const path=[f[0],f[1],f[2],f[3],c1[0],c1[1],c2[0],c2[1],c2[2]].map(pt);
  // Çal dalı: ... sanatçı linki → Çal → sanatçı adı
  const withPlay=[f[0],f[1],f[2],f[3],c1[0],c1[1],c1[2],c2[0],c2[1],c2[2]].map(pt);
  after['s3-'+w]={w,pts:path,jumps:back(path),withPlay:{pts:withPlay,jumps:back(withPlay)},stats:{capWords:t.capWords,flyWords:t.flyWords,flyWordsRaw:t.flyWordsRaw,c1Title:t.c1Title,c2Title:t.c2Title},all:S.map(pt)};
}
fs.writeFileSync(D+'goz-izi.json',JSON.stringify({model:'dx<-24 | dy<-24 px = geri sıçrama',before:bj,after},null,1));
const line=(k,o)=>console.log(k.padEnd(14),'durak',String(o.pts.length ?? o.stops).padStart(3),'geri sıçrama',o.jumps.length,o.jumps.map(j=>`${j.from}→${j.to}(${j.kind})`).join(' '));
for(const k in bj)line('ÖNCE '+k,{pts:bj[k].pts,jumps:bj[k].jumps});
line('SONRA s2',after.s2);
for(const k of ['s3-1280','s3-1600']){line('SONRA '+k,after[k]);line('  +Çal dalı',after[k].withPlay)}
console.log(JSON.stringify(after.s2.stats),JSON.stringify(after['s3-1600'].stats));
