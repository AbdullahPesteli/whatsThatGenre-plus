import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildSync } from "esbuild";
import { compile } from "sass";

test("Roosevelt shelf fits both widths and paints the Miami Horror branch", () => {
  mkdirSync(".scratch", { recursive: true });
  const dir = mkdtempSync(resolve(".scratch/tree-browser-"));
  const js = buildSync({
    stdin: {
      resolveDir: resolve("src"),
      contents: `
 import {createShelf} from './shelf.ts';
 const shelf=createShelf(()=>null); shelf.show(true);
 shelf.setModel({lang:'tr',track:'spotify:track:moving',trackName:'Moving On',seedArtistId:'roosevelt',genres:[{name:'Electronic',label:'Electronic',explore(){}}],radio(){},cover(_,fallback,css){const el=document.createElement('span');el.className=css;el.textContent=fallback;return el},neighbors:async()=>[['Roosevelt','Strangers'],['Miami Horror','Sometimes'],['Poolside','Feel Your Weight – Poolside Remix'],['Paco Versailles','Unwind'],['Satin Jackets','Japan – Satin Jackets Remix']].map(([artist,name],i)=>({artist,name,artistId:i===0?'roosevelt':String(i),uri:'spotify:track:'+i}))});
 shelf.root.querySelector('.wtg-shelf-toggle').click();
 const mode=location.hash.slice(1);
 setTimeout(()=>{
 const q=s=>shelf.root.querySelector(s);
 if(mode!=='tracks') q('.wtg-shelf-segment button:last-child').click();
 if(mode==='expanded') q('.wtg-shelf-row[aria-expanded]').click();
 const panel=q('.wtg-shelf-open');
 const samples=[...panel.querySelectorAll('.wtg-shelf-segment button,.wtg-shelf-radio,.wtg-shelf-lbl,.wtg-col-name')];
 const rgb=s=>s.match(/[0-9.]+/g).map(Number);
 const mix=(a,b)=>b.map((v,i)=>v+(a[i]-v)*(a[3]??1));
 const lum=c=>c.reduce((t,v,i)=>{v/=255;return t+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4)},0);
 const contrast=el=>{let bg=[28,28,28];const trail=[];for(let p=el;p!==panel;p=p.parentElement)trail.unshift(rgb(getComputedStyle(p).backgroundColor));for(const c of trail)bg=mix(c,bg);return (lum(mix(rgb(getComputedStyle(el).color),bg))+.05)/(lum(bg)+.05)};
 const output=document.createElement('output');output.hidden=true;
 output.textContent=JSON.stringify({width:panel.getBoundingClientRect().width,horizontal:panel.scrollWidth-panel.clientWidth,menu:!!q('.wtg-shelf-mm'),text:panel.textContent,open:panel.querySelectorAll('[aria-expanded=true]').length,ratios:samples.map(contrast),targets:samples.filter(e=>e.tagName==='BUTTON').map(e=>e.getBoundingClientRect().height)});document.body.append(output);
 },40);`,
    },
    bundle: true,
    write: false,
  }).outputFiles[0].text;
  const css = ["shelf.scss", "flyout-columns.scss"]
    .map((f) => compile("src/" + f).css)
    .join("\n");
  const chrome =
    process.env.CHROME ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  try {
    for (const width of [340, 280]) {
      const file = dir + "/page-" + width + ".html";
      writeFileSync(
        file,
        `<!doctype html><meta charset=utf-8><style>body{background:#121212;color:white;font:14px system-ui}button{border:0;background:transparent;color:inherit} ${css} .wtg-shelf .wtg-shelf-open {width:${width}px;box-sizing:border-box} </style><div class="Root__top-container"></div><script>${js}</script>`,
      );
      for (const mode of ["tracks", "artists", "expanded"]) {
        const run = (...args) =>
          execFileSync(
            chrome,
            [
              "--headless=new",
              "--disable-background-networking",
              "--mute-audio",
              "--no-first-run",
              ...(process.env.CI ? ["--no-sandbox"] : []),
              "--user-data-dir=" + dir + "/profile",
              "--window-size=520,680",
              "--virtual-time-budget=1000",
              ...args,
              pathToFileURL(file).href + "#" + mode,
            ],
            { encoding: "utf8", timeout: 25000 },
          );
        const result = JSON.parse(
          run("--dump-dom").match(/<output hidden="">(.*?)<\/output>/s)?.[1] ??
            "null",
        );
        assert.ok(result);
        assert.equal(result.width, width);
        assert.equal(result.horizontal, 0);
        assert.equal(result.menu, false);
        assert.equal(result.open, mode === "expanded" ? 1 : 0);
        assert.equal(result.text.includes("Strangers"), mode === "tracks");
        assert.equal(result.text.includes("Sometimes"), mode !== "artists");
        assert.ok(
          result.ratios.every((r) => r >= 4.5),
          JSON.stringify(result),
        );
        assert.ok(
          result.targets.every((h) => h >= 24),
          JSON.stringify(result),
        );
        if (width === 340 && process.env.WTG_TREE_EVIDENCE)
          for (const scale of [1, 2])
            run(
              `--force-device-scale-factor=${scale}`,
              `--screenshot=${resolve(process.env.WTG_TREE_EVIDENCE, mode + "-" + scale + "x.png")}`,
            );
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
