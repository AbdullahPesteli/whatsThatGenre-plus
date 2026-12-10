// goz-izi.json'dan numaralı "önce" karesi üretir (HTML katman + headless ekran görüntüsü)
import fs from 'node:fs'; import {execFileSync} from 'node:child_process';
const D=new URL('.',import.meta.url).pathname; const j=JSON.parse(fs.readFileSync(D+'goz-izi.json'));
const CH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const src={ 'zincir-278':['../live-e2e/runs/2026-12-09-278/zincir-278.png',1640,980], '273-kirpik':['../live-e2e/runs/2026-12-09-274/273-kirpik.png',1300,760]};
for(const [k,[p,w,h]] of Object.entries(src)){
  const b=j.before[k]; const jumpTo=new Set(b.jumps.map(x=>x.to));
  const dots=b.pts.map(s=>`<i class="${jumpTo.has(s.n)?'j':''}" style="left:${s.x-12}px;top:${s.y-12}px">${s.n}</i>`).join('');
  const segs=b.pts.slice(1).map((s,i)=>{const a=b.pts[i];const bad=jumpTo.has(s.n);return `<line x1="${a.x}" y1="${a.y}" x2="${s.x}" y2="${s.y}" stroke="${bad?'#ff453a':'rgba(255,255,255,.35)'}" stroke-width="${bad?2.5:1.5}"/>`}).join('');
  fs.writeFileSync(D+`_on-${k}.html`,`<!doctype html><meta charset=utf-8><style>body{margin:0;width:${w}px;height:${h}px;position:relative;background:#000}img{position:absolute;inset:0;filter:brightness(.55)}svg{position:absolute;inset:0}i{position:absolute;width:24px;height:24px;border-radius:12px;background:#fff;color:#000;font:700 12px/24px -apple-system,sans-serif;text-align:center;font-style:normal}i.j{background:#ff453a;color:#fff}.t{position:absolute;right:16px;top:${h-40}px;font:600 20px -apple-system;color:#fff;background:#000a;padding:6px 12px;border-radius:8px}</style><img src="${p}"><svg width=${w} height=${h}>${segs}</svg>${dots}<div class=t>${k}: ${b.stops} durak · ${b.jumps.length} geri sıçrama (kırmızı)</div>`);
}
const sh=(k,w,h)=>execFileSync(CH,['--headless=new','--disable-gpu','--hide-scrollbars',`--window-size=${w},${h}`,'--allow-file-access-from-files',`--screenshot=${D}${k}`,`file://${D}_on-${k=== 'goz-izi-once.png'?'zincir-278':'273-kirpik'}.html`],{stdio:'ignore'});
sh('goz-izi-once.png',1640,980); sh('goz-izi-once-flyout.png',1300,760);
for(const f of fs.readdirSync(D).filter(f=>f.startsWith('_on-')))fs.unlinkSync(D+f);
