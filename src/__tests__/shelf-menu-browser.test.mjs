import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { buildSync } from "esbuild";
import { compile } from "sass";

const exec = promisify(execFile);
const chrome =
  process.env.CHROME ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const src = process.env.WTG_MENU_SRC ?? "src";

// Real Chromium layout, actual shelf source and styles, isolated Spotify shell.
test("shelf menu paints above the list, flips at viewport edges and stays readable", async () => {
  const scratch = resolve(".scratch");
  await mkdir(scratch, { recursive: true });
  const dir = await mkdtemp(`${scratch}/menu-browser-`);
  const evidence = process.env.WTG_MENU_EVIDENCE;
  const js = buildSync({
    stdin: {
      resolveDir: resolve(src),
      contents: `
    import {createShelf} from './shelf.ts';
    import {bindCoverMenu} from './cover-menu.ts';
    const trigger=document.createElement('button');
    trigger.textContent='Cover';
    trigger.style.cssText='position:fixed;left:100px;top:20px';
    document.body.append(trigger);
    bindCoverMenu(trigger,'Cover',()=>[{label:'Open cover',run(){}},{label:'View artist',run(){}}],new AbortController().signal);
    const open=()=>trigger.dispatchEvent(new MouseEvent('contextmenu',{cancelable:true}));
    const shelf = createShelf(() => null);
    shelf.show(true);
    shelf.setModel({ lang:'tr', track:'spotify:track:a', genres:[{name:'House', label:'House', explore(){}}],
      radio(){}, cover(){return document.createElement('span')},
      neighbors: async () => Array.from({length:5}, (_,i)=>({uri:'spotify:track:'+i,name:'Komşu '+(i+1),artist:'Sanatçı'})) });
    shelf.select('House');
    if (location.hash === '#capture') {
      // The CLI screenshot command resizes the viewport before capture.
      window.addEventListener('resize', event => event.stopImmediatePropagation(), true);
      setTimeout(() => open(), 50);
    } else setTimeout(() => {
      open();
      const menu = document.querySelector('.wtg-cover-menu');
      const portal = menu.parentElement === document.body;
      const item = menu.querySelector('button');
      // Move the viewport-relative list over a menu item to exercise actual
      // hit testing, independent of which side placement chooses initially.
      const rect = item.getBoundingClientRect();
      const list = document.querySelector('.wtg-shelf-nbrs');
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      const measure = (el) => getComputedStyle(el);
      const colors = [measure(menu).backgroundColor, ...Array.from(menu.querySelectorAll('button'), b=>measure(b).color)];
      list.style.cssText = 'position:fixed;width:70px;height:48px;left:'+ (x-16) +'px;top:'+ (y-16) +'px;z-index:20';
      const r = list.getBoundingClientRect();
      const hit = item.contains(document.elementFromPoint(x,y));
      const overlap = r.left < x && r.right > x && r.top < y && r.bottom > y;
      list.removeAttribute('style');
      document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
      const dismissed = !document.querySelector('.wtg-cover-menu');
      const parent = trigger.parentElement;
      document.body.append(trigger);
      trigger.style.cssText = 'position:fixed;top:'+(innerHeight-24)+'px;left:'+(innerWidth-24)+'px;width:24px;height:24px';
      open();
      const edge = document.querySelector('.wtg-cover-menu').getBoundingClientRect();
      const anchor = trigger.getBoundingClientRect();
      const flipped = edge.bottom < anchor.top && edge.left>=0 && edge.right<=innerWidth;
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
      const restored = document.activeElement===trigger;
      parent.append(trigger);
      trigger.removeAttribute('style');
      open();
      const result = document.createElement('output');
      result.hidden = true;
      result.textContent = JSON.stringify({portal, colors, overlap, hit, dismissed, restored, flipped, edge: edge.toJSON(), anchor: anchor.toJSON(), width: innerWidth});
      document.body.append(result);
    }, 30);
  `,
    },
    bundle: true,
    write: false,
  }).outputFiles[0].text;
  const css = ["shelf.scss", "track-family.scss"]
    .map((name) => compile(`${src}/${name}`).css)
    .join("\n");
  try {
    await writeFile(
      `${dir}/page.html`,
      `<!doctype html><meta charset=utf-8><style>html,body{overflow:hidden}body{background:#121212;color:white;font:14px system-ui} .Root__main-view{margin-left:72px;height:100vh} ${css}</style><div class="Root__top-container"><main class="Root__main-view"></main></div><script>${js}</script>`,
    );
    const run = (...ops) =>
      exec(
        chrome,
        [
          "--headless=new",
          "--mute-audio",
          "--disable-background-networking",
          "--no-first-run",
          ...(process.env.CI ? ["--no-sandbox"] : []),
          `--user-data-dir=${dir}/profile`,
          "--window-size=1000,850",
          "--virtual-time-budget=1200",
          ...ops,
          pathToFileURL(`${dir}/page.html`).href +
            (ops.some((op) => op.startsWith("--screenshot="))
              ? "#capture"
              : ""),
        ],
        { timeout: 25_000 },
      );
    const { stdout } = await run("--dump-dom");
    const data = JSON.parse(
      stdout.match(/<output hidden="">(.*?)<\/output>/s)?.[1] ?? "null",
    );
    assert.ok(data, "shelf rendered and measured");
    assert.equal(data.portal, true);
    assert.equal(
      data.overlap,
      true,
      "the list covers the sampled point geometrically",
    );
    assert.equal(data.hit, true, "the menu item wins the hit test");
    assert.equal(data.dismissed, true);
    assert.equal(data.restored, true);
    assert.equal(data.flipped, true, JSON.stringify(data));
    const luminance = (rgb) =>
      rgb
        .match(/\d+/g)
        .slice(0, 3)
        .reduce((sum, v, i) => {
          const c = Number(v) / 255;
          return (
            sum +
            [0.2126, 0.7152, 0.0722][i] *
              (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
          );
        }, 0);
    const [background, ...items] = data.colors.map(luminance);
    const ratios = items.map(
      (item) =>
        (Math.max(item, background) + 0.05) /
        (Math.min(item, background) + 0.05),
    );
    assert.ok(
      ratios.length === 2 && ratios.every((ratio) => ratio >= 4.5),
      JSON.stringify(data),
    );
    console.log(
      "Shelf menu contrast:",
      ratios.map((ratio) => ratio.toFixed(2)).join(", "),
    );
    if (evidence)
      for (const scale of [1, 2])
        await run(
          `--force-device-scale-factor=${scale}`,
          `--screenshot=${resolve(evidence, `menu-${scale}x.png`)}`,
        );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
