import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { buildSync } from "esbuild";
import { compile } from "sass";

const chrome =
  process.env.CHROME ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

async function browser(t) {
  await mkdir(".scratch", { recursive: true });
  const dir = await mkdtemp(resolve(".scratch/shelf-input-"));
  const js = buildSync({
    stdin: {
      resolveDir: resolve("src"),
      contents: `
    import {createShelf} from './shelf.ts';
    import {bindCoverMenu} from './cover-menu.ts';
    const cover = document.querySelector('#cover');
    bindCoverMenu(cover,'Cover',()=>[{label:'Open cover',run(){}}],new AbortController().signal);
    const shelf = createShelf(()=>null);
    shelf.show(true);
    window.radios=0;
    shelf.setModel({lang:'tr',track:'spotify:track:moving',trackName:'Moving On',seedArtistId:'roosevelt',genres:[{name:'Electronic',label:'Electronic',explore(){}}],radio(){window.radios++},cover(_,fallback,css){const el=document.createElement('span');el.className=css;el.textContent=fallback;return el},neighbors:async()=>[{artist:'Miami Horror',artistId:'miami',name:'Sometimes',uri:'spotify:track:sometimes'}]});
    shelf.root.querySelector('.wtg-shelf-toggle').click();
  `,
    },
    bundle: true,
    write: false,
  }).outputFiles[0].text;
  const css = [
    "shelf.scss",
    "flyout-columns.scss",
    "track-family.scss",
    "micro-character.scss",
  ]
    .map((f) => compile(`src/${f}`).css)
    .join("\n");
  const page = pathToFileURL(`${dir}/index.html`).href;
  await writeFile(
    `${dir}/index.html`,
    `<!doctype html><meta charset=utf-8><style>body{background:#121212;color:white;font:14px system-ui}button{border:0;background:transparent;color:inherit} ${css} .wtg-shelf .wtg-shelf-open{width:340px;box-sizing:border-box}</style><div class="Root__top-container"></div><button id="cover" style="position:fixed;bottom:10px;left:10px">Cover</button><button id="outside" style="position:fixed;top:10px;left:600px">Outside</button><script>${js}</script>`,
  );
  const child = spawn(
    chrome,
    [
      "--headless=new",
      "--disable-background-networking",
      "--disable-gpu",
      "--no-first-run",
      "--remote-debugging-port=0",
      `--user-data-dir=${dir}/profile`,
      ...(process.env.CI ? ["--no-sandbox"] : []),
      page,
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const exited = once(child, "close");
  t.after(async () => {
    child.kill();
    await exited;
    await rm(dir, { recursive: true, force: true });
  });
  const endpoint = await new Promise((res, rej) => {
    let log = "";
    const timer = setTimeout(
      () => rej(Error(`Chromium did not start: ${log}`)),
      10000,
    );
    child.stderr.on("data", (chunk) => {
      log += chunk;
      const address = /DevTools listening on ws:\/\/([^/]+)/.exec(log)?.[1];
      if (address) {
        clearTimeout(timer);
        res(`http://${address}`);
      }
    });
    child.once("error", (error) => {
      clearTimeout(timer);
      rej(error);
    });
  });
  const targets = await (await fetch(`${endpoint}/json/list`)).json();
  const ws = new WebSocket(
    targets.find((target) => target.type === "page").webSocketDebuggerUrl,
  );
  t.after(() => ws.close());
  await Promise.race([
    once(ws, "open"),
    sleep(5000, null, { ref: false }).then(() => {
      throw Error("CDP connection timeout");
    }),
  ]);
  let id = 0;
  async function send(method, params = {}) {
    const call = ++id;
    return new Promise((res, rej) => {
      const done = () => {
        clearTimeout(timer);
        ws.removeEventListener("message", handle);
      };
      const timer = setTimeout(() => {
        done();
        rej(Error(`CDP timeout: ${method}`));
      }, 5000);
      const handle = ({ data }) => {
        const response = JSON.parse(data);
        if (response.id !== call) return;
        done();
        if (response.error) rej(Error(JSON.stringify(response.error)));
        else res(response.result);
      };
      ws.addEventListener("message", handle);
      ws.send(JSON.stringify({ id: call, method, params }));
    });
  }
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
    });
    assert.ok(
      !result.exceptionDetails,
      JSON.stringify(result.exceptionDetails),
    );
    return result.result.value;
  };
  // An input command's CDP reply is not a readiness signal for the DOM.
  const waitFor = async (condition, message = condition) => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(condition)) return;
      await sleep(50);
    }
    assert.fail(`Timed out waiting for: ${message}`);
  };
  await waitFor(
    `!!document.querySelector('.wtg-shelf-nbrs button')`,
    "shelf recommendations",
  );
  return { send, evaluate, waitFor };
}

async function key(
  send,
  key,
  code,
  windowsVirtualKeyCode,
  text,
  modifiers = 0,
) {
  const params = { key, code, windowsVirtualKeyCode, modifiers };
  await send("Input.dispatchKeyEvent", {
    type: "keyDown",
    ...params,
    ...(text ? { text } : {}),
  });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...params });
}

for (const [name, value, num, text] of [
  ["Enter", "Enter", 13, "\r"],
  ["Space", " ", 32, " "],
]) {
  test(`real ${name} activates segment, branch and radio at 200% zoom`, async (t) => {
    const { send, evaluate, waitFor } = await browser(t);
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1000,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await evaluate(
      `document.head.append(Object.assign(document.createElement('style'),{textContent:'.wtg-shelf .wtg-shelf-open {zoom:2}'})); void 0`,
    );
    const activate = async (selector) => {
      assert.equal(
        await evaluate(
          `(()=>{const el=document.querySelector(${JSON.stringify(selector)}); el.focus(); return document.activeElement===el;})()`,
        ),
        true,
      );
      await key(send, value, name, num, text);
    };
    await activate(".wtg-shelf-segment button:last-child");
    await waitFor(
      `document.querySelector('.wtg-shelf-segment button:last-child')?.getAttribute('aria-pressed') === 'true'`,
    );
    assert.equal(
      await evaluate(
        `document.querySelector('.wtg-shelf-segment button:last-child').getAttribute('aria-pressed')`,
      ),
      "true",
    );
    await activate(".wtg-shelf-row[aria-expanded=false]");
    await waitFor(`!!document.querySelector('.wtg-shelf-branch button')`);
    assert.equal(
      await evaluate(
        `document.querySelector('.wtg-shelf-branch button').textContent`,
      ),
      "Sometimes",
    );
    assert.equal(
      await evaluate(
        `getComputedStyle(document.querySelector('.wtg-shelf-row[aria-expanded=true]'),'::before').backgroundColor`,
      ),
      "rgb(229, 72, 77)",
    );
    await activate(".wtg-shelf-radio");
    await waitFor("window.radios > 0");
    assert.equal(await evaluate("window.radios"), 1);
    assert.equal(
      await evaluate(
        `document.querySelector('.wtg-shelf-row[aria-expanded=true]').textContent`,
      ),
      "MMiami Horror",
    );
    assert.deepEqual(
      await evaluate(
        `(()=>{const panel=document.querySelector('.wtg-shelf-open'); const rect=panel.getBoundingClientRect();return [devicePixelRatio,getComputedStyle(panel).zoom,rect.width,panel.scrollWidth-panel.clientWidth,rect.left>=0 && rect.right<=innerWidth];})()`,
      ),
      [1, "2", 680, 0, true],
    );
  });
}

for (const method of ["keyboard", "mouse"]) {
  test(`outside pointer dismissal after ${method} cover-menu opening`, async (t) => {
    const { send, evaluate, waitFor } = await browser(t);
    // Finish the initial viewport resize before opening a menu that dismisses
    // on resize. Keep the fixture targets clear of the shelf at this size.
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1000,
      height: 700,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await waitFor(
      `document.readyState === 'complete' && innerWidth === 1000 && innerHeight === 700`,
    );
    const frame = await send("Runtime.evaluate", {
      expression:
        "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))",
      awaitPromise: true,
    });
    assert.ok(!frame.exceptionDetails, JSON.stringify(frame.exceptionDetails));
    const click = async (selector, button) => {
      const [x, y] = await evaluate(
        `(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];})()`,
      );
      for (const type of ["mousePressed", "mouseReleased"])
        await send("Input.dispatchMouseEvent", {
          type,
          x,
          y,
          button,
          clickCount: 1,
        });
    };
    if (method === "keyboard") {
      await evaluate(`document.querySelector('#cover').focus()`);
      await key(send, "F10", "F10", 121, undefined, 8);
    } else await click("#cover", "right");
    await waitFor(
      `document.activeElement?.getAttribute('role') === 'menuitem'`,
    );
    assert.equal(
      await evaluate(`document.activeElement.getAttribute('role')`),
      "menuitem",
    );
    await click("#outside", "left");
    await waitFor(
      `!document.querySelector('.wtg-cover-menu') && document.activeElement?.id === ${JSON.stringify(method === "keyboard" ? "cover" : "outside")}`,
    );
    assert.deepEqual(
      await evaluate(
        `[!!document.querySelector('.wtg-cover-menu'),document.querySelector('#cover').getAttribute('aria-expanded'),document.activeElement.id]`,
      ),
      [false, "false", method === "keyboard" ? "cover" : "outside"],
    );
  });
}
