import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFile, writeFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  installFixture,
  labels,
  lists,
  id,
  relevanceGenres,
} from "./discovery-fixture.mjs";
import { testRelatedDisclosure } from "./related-disclosure.mjs";

import { testPointerInventory } from "./pointer-inventory.mjs";

import { installFamily, testFamily } from "./track-family.mjs";
import { installColumns } from "./columns-274-fixture.mjs";
import { installPlayback277 } from "./columns-277-fixture.mjs";
import { installColumns278 } from "./columns-278-fixture.mjs";
import { installReason } from "./reason-273-fixture.mjs";
import { installResilience, testResilience } from "./genre-resilience.mjs";
import { installGenreTiming, testGenreTiming } from "./genre-timing.mjs";
import {
  installThankYou,
  testThankYou,
  thankYou,
} from "./thank-you-headless.mjs";
import { installMatador, matador, testMatador } from "./matador-headless.mjs";

import { installSeed, modjo, testFamilySeed } from "./track-family-seed.mjs";

const scratch = resolve(".scratch");
await mkdir(scratch, { recursive: true });
const dir = await mkdtemp(join(scratch, "wtg260-chrome-"));
const dest = resolve(process.argv[2] ?? "qa/evidence");
await mkdir(dest, { recursive: true });
const dist = await readFile(
  process.env.WTG_QA_DIST ?? "dist/whatsThatGenre-plus.js",
);
import { shellStyle, shellOpen, shellMain, shellClose } from "./shelf-255.mjs";
const shelfQA =
  process.env.WTG_QA_SHELF ||
  process.env.WTG_QA_SHELF_ROW ||
  process.env.WTG_QA_SHELF_ESC ||
  process.env.WTG_QA_SHOWCASE ||
  process.env.WTG_QA_FLYOUT_261 ||
  process.env.WTG_QA_COLUMNS_274 ||
  process.env.WTG_QA_COLUMNS_277 ||
  process.env.WTG_QA_COLUMNS_278 ||
  process.env.WTG_QA_REASON_273 ||
  process.env.WTG_QA_HEIGHT_281 ||
  process.env.WTG_QA_INTERACTION_282 ||
  process.env.WTG_QA_DESIGN_283;
// 2.55: a chip opens the shelf and the genre card is its "Keşfet" action. The
// pre-shelf scenarios below start from "chip → card", so outside the shelf
// run the page takes that second step itself. Fixture only; never in the dist.
// The pointer inventory traces every click, so it takes both steps itself.
const chipToCard =
  shelfQA || process.env.WTG_QA_POINTER
    ? ""
    : `document.addEventListener('click', event => { if (event.target.closest?.('.main-trackInfo-genres .genre-tag')) document.querySelector('.wtg-shelf-explore')?.click(); });`;
const hitboxLang = shelfQA && process.env.WTG_QA_LANG;
const applyQALang = ["tr", "en"].includes(hitboxLang)
  ? `localStorage.setItem('whatsthatgenre:settings', JSON.stringify({lang:${JSON.stringify(hitboxLang)}}));`
  : "";
// 2.78: the art run needs a picture whose crop is visible — a 640 px grid with
// a centred disc and corner marks, so a box that shows only the top-left corner
// is unmistakable in the frame.
const art278 = (index) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640"><rect width="640" height="640" fill="${["#945136", "#355a71", "#55487c", "#637443", "#35594b"][index % 5]}"/><g stroke="#ffffff" stroke-opacity=".22" stroke-width="2">${Array.from({ length: 9 }, (_, i) => `<path d="M${i * 80} 0V640"/><path d="M0 ${i * 80}H640"/>`).join("")}</g><circle cx="320" cy="320" r="200" fill="#121212" fill-opacity=".55"/><circle cx="320" cy="320" r="64" fill="#eecbc0"/><text x="24" y="56" fill="#fff" font-size="40" font-family="system-ui">640 px</text><text x="320" y="332" fill="#121212" font-size="32" text-anchor="middle" font-family="system-ui">${index}</text></svg>`;
const artIndex278 = (url) =>
  [...url].reduce((sum, ch) => sum + ch.codePointAt(0), 0) % 5;
const cover = (index) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 64 64"><rect width="64" height="64" fill="${["#945136", "#355a71", "#55487c", "#637443", "#35594b"][index % 5]}"/><circle cx="${17 + (index % 4) * 10}" cy="32" r="24" fill="#eecbc0" opacity=".32"/><path d="M0 54L64 10V30L8 64H0Z" fill="#121212" opacity=".52"/><circle cx="32" cy="32" r="6" fill="#ededed" opacity=".6"/></svg>`;
const site = createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const board = url.pathname.match(/^\/artboard\/([123])$/)?.[1];
  if (board && process.env.WTG_QA_DENSITY) {
    const name = ["2a-tur-karti", "2b-sanatci-paneli", "2c-komsular"][
      Number(board) - 1
    ];
    return readFile(join("qa/tasarim-263", `${name}.html`)).then(
      (html) =>
        res
          .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
          .end(html),
      () => res.writeHead(404).end(),
    );
  }
  if (board && process.env.WTG_QA_CLAUDE) {
    const name = ["1-tur-karti", "2-sanatci-paneli", "3-komsular"][
      Number(board) - 1
    ];
    return readFile(join("qa/tasarim-262", `${name}.html`)).then(
      (html) =>
        res
          .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
          .end(html),
      () => res.writeHead(404).end(),
    );
  }
  if (url.pathname === "/dist.js")
    return res.writeHead(200, { "Content-Type": "text/javascript" }).end(dist);
  const mode = url.searchParams.get("mode");
  const genre =
    url.searchParams.get("genre") ?? relevanceGenres[mode] ?? "House";
  if (
    !mode?.startsWith("artist-state-") &&
    !mode?.startsWith("pointer-") &&
    ![
      "normal",
      "empty",
      "error",
      "slow",
      "english",
      "no-id",
      "radio-error",
      "tasting",
      "related-tr",
      "related-en",
      "related-empty",
      "related-40",
    ].includes(mode) &&
    !(mode in relevanceGenres)
  )
    return res.writeHead(404).end();
  const family = mode.startsWith("pointer-seed-")
    ? `(${installSeed.toString()})(${JSON.stringify(mode)},${JSON.stringify(modjo)},${JSON.stringify(thankYou)});`
    : mode.startsWith("pointer-family-")
      ? `(${installFamily.toString()})(${JSON.stringify(mode)});`
      : mode === "pointer-thank-you"
        ? `(${installThankYou.toString()})(${JSON.stringify(thankYou)});`
        : "";
  // 2.74: the child columns need named top tracks and genre definitions; the
  // installer runs after the family fixture so it only overrides the overview.
  const columns =
    process.env.WTG_QA_COLUMNS_274 ||
    process.env.WTG_QA_COLUMNS_277 ||
    process.env.WTG_QA_COLUMNS_278 ||
    process.env.WTG_QA_INTERACTION_282 ||
    process.env.WTG_QA_DESIGN_283
      ? `(${installColumns.toString()})(${JSON.stringify(mode)});`
      : "";
  // 2.77: a player that moves the seed and fires `songchange`, plus live
  // Spicetify's modal shape and its own Escape closer.
  const playback =
    process.env.WTG_QA_COLUMNS_277 ||
    process.env.WTG_QA_COLUMNS_278 ||
    process.env.WTG_QA_INTERACTION_282
      ? `(${installPlayback277.toString()})(${JSON.stringify(process.env.WTG_QA_277_STEPS ?? "play,titles,modal,esc")});`
      : "";
  // 2.73: the definition's own language, so a Turkish panel can say «EN». The
  // family fixture already supplied the neighbour rows this run measures.
  const art278 = process.env.WTG_QA_COLUMNS_278
    ? `(${installColumns278.toString()})(${JSON.stringify(mode)});`
    : "";
  const reason = process.env.WTG_QA_REASON_273
    ? `(${installReason.toString()})(${JSON.stringify(mode)});`
    : "";

  const deezer = mode.startsWith("pointer-matador")
    ? `(${installMatador.toString()})(${JSON.stringify(mode)},${JSON.stringify(matador)});`
    : "";
  const resilience = mode.startsWith("pointer-resilience-")
    ? `(${installResilience.toString()})(${JSON.stringify(mode)});`
    : "";
  const timing = mode.startsWith("pointer-timing-")
    ? `(${installGenreTiming.toString()})(${JSON.stringify(mode)});`
    : "";
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
    .end(`<!doctype html><meta charset="utf-8"><style>
  * { box-sizing:border-box; } body{margin:0;background:#191919;color:#fff;font:14px system-ui,sans-serif;--spice-text:#fff;--spice-main:#191919;--spice-highlight:#292929;--spice-button:#1ed760;--spice-rgb-selected-row:255,255,255}
  .main-nowPlayingWidget-trackInfo{max-width:100%}
  .app-name{margin:24px;font-size:17px;font-weight:700}.scene{position:fixed;bottom:0;width:100%;padding:18px;background:#0e0e0e}.main-nowPlayingWidget-trackInfo{width:${mode === "pointer-overflow" ? 155 : 420}px}.genre-tag{cursor:pointer}
  ${mode.startsWith("pointer-family-chips-") ? ".scene{max-width:calc(100vw - 485px)}.main-nowPlayingWidget-trackInfo{min-width:0}.main-nowPlayingWidget-trackInfo>b{font-size:15px;font-weight:700}.main-nowPlayingWidget-trackInfo>div:not(.main-trackInfo-genres){font-size:13px;font-weight:400}" : ""}
  ${mode.startsWith("pointer-") && !mode.startsWith("pointer-family-") ? ".scene{padding-bottom:48px}" : ""}
  ${mode === "pointer-badge" ? ".scene{top:80px;bottom:auto;--spice-button:#1db954;--spice-player:#181818;--text-subdued:#b3b3b3;background:var(--spice-player)}" : ""}
  generic-modal .GenericModal__overlay{position:fixed;inset:0;background:#000b;display:grid;place-items:center;z-index:100}generic-modal .GenericModal{max-height:100vh;display:flex;border-radius:8px;overflow:hidden}generic-modal :where(.spicetify-popup-container){display:flex;flex-direction:column;width:524px;min-height:0}generic-modal :where(.spicetify-popup-header){display:flex;justify-content:space-between;align-items:center;gap:16px;padding:24px}generic-modal :where(.spicetify-popup-title){margin:0;font-size:24px}generic-modal :where(.spicetify-popup-content){overflow:hidden;padding:0 24px 24px}generic-modal :where(.spicetify-popup-closeBtn){width:32px;height:32px;border:0;border-radius:50%;background:transparent;color:#b3b3b3;font-size:23px;cursor:pointer}
  ${shelfQA ? shellStyle + '[data-testid="now-playing-bar"]{position:relative;height:72px;background:#0e0e0e;display:flex;align-items:end} .scene{position:static;padding:0 0 24px!important;max-width:calc(100vw - 485px);width:100%;height:100%;box-sizing:border-box;padding-bottom:0!important} .main-nowPlayingWidget-trackInfo{width:max(130px,calc(100vw - 570px));color:white} footer a{color:inherit;text-decoration:none;display:block} footer button[data-native]{color:#b3b3b3;background:none;border:0;height:20px;width:24px;padding:0} .native-center,.native-right{position:absolute;display:flex;gap:8px;align-items:center} .native-center{left:calc(100vw - 370px);bottom:8px} .native-right{right:8px;top:0} .native-center span{display:block;width:32px;height:20px;line-height:20px}.native-center input{width:90px;height:16px} footer input{margin:0;display:block} .native-right input{width:75px;height:16px} [data-testid=CoverSlotContainer]{align-self:center} footer img{display:block;max-height:calc(var(--bar-height, 72px) - 8px);object-fit:contain}' : ""}
  </style>${shelfQA ? shellOpen : '<div class="Root__top-container">'}<div class="app-name">Spotify · Genre discovery QA</div>${shelfQA ? shellMain + '<footer data-testid="now-playing-bar">' : ""}<div class="scene"${mode.startsWith("pointer-family-") ? ` data-testid="now-playing-widget" style="display:flex;gap:12px;align-items:center${mode.startsWith("pointer-family-chips-") ? ";padding-bottom:48px;color:#fff;--text-subdued:#b3b3b3" : ""}"` : ""}>${mode.startsWith("pointer-family-") ? '<div data-testid="CoverSlotContainer"><img width="56" height="56" alt="Album cover" src="https://i.scdn.co/image/fixture-9"></div>' : ""}<div class="main-nowPlayingWidget-trackInfo">${shelfQA ? '<div><a href="/track/fixture">All I Need (feat. Beth Hirsch)</a></div><div><a href="/artist/fixture">Air</a></div>' : `<b>${mode.startsWith("pointer-family-chips-") ? "All I Need (feat. Beth Hirsch)" : "After Hours"}</b><div>${mode.startsWith("pointer-family-chips-") ? "Air" : "Weekend Frequency"}</div>`}</div></div>${shelfQA ? `<div class="native-center"><span data-testid="playback-position" data-native="elapsed">0:12</span><button data-native="shuffle">⇄</button><button data-native="previous">◀</button><button data-native="play">▶</button><button data-native="next">▶|</button><button data-native="repeat">↻</button><input type="range" data-testid="playback-progressbar" data-native="seek" aria-label="Progress"><span data-native="duration">3:36</span></div><div class="native-right"><button data-native="like">♡</button><button data-native="queue">☰</button><button data-native="mute">◖</button><input type="range" data-native="volume" aria-label="Volume"></div></footer>${shellClose}` : "</div>"}<script>(${installFixture.toString()})(${JSON.stringify(mode)},${JSON.stringify(labels)},${JSON.stringify(lists)},${JSON.stringify(genre).replaceAll("<", "\\u003c")});${resilience}${family}${columns}${art278}${playback}${reason}${deezer}${timing}${applyQALang}${chipToCard}</script><script src="/dist.js"></script>`);
});
site.listen(0, "127.0.0.1");
await once(site, "listening");
const base = `http://127.0.0.1:${site.address().port}`;
const chrome = spawn(
  process.env.CHROME ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  [
    "--headless=new",
    "--mute-audio",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--remote-debugging-port=0",
    // A container runner gives /dev/shm 64 MB; a full shm is a known way for a
    // headless browser to freeze before it ever listens — and a frozen browser
    // writes no DevToolsActivePort. --disable-gpu pins the software raster path
    // everywhere. Neither flag touches computed CSS styles, which is what the
    // shelf contract measures.
    "--disable-dev-shm-usage",
    "--disable-gpu",
    // A CI runner (ubuntu 24.04, AppArmor userns) refuses the sandbox; only there
    // do we hand Chrome --no-sandbox. On a developer machine the sandbox stays on.
    ...(process.env.CI || process.platform === "linux" ? ["--no-sandbox"] : []),
    ...(process.env.WTG_QA_POINTER || shelfQA
      ? ["--proxy-server=http://127.0.0.1:1"]
      : []),
    `--user-data-dir=${dir}`,
    "about:blank",
  ],
  {
    stdio: ["ignore", "ignore", "pipe"],
    env: { ...process.env, TMPDIR: scratch },
  },
);
const exit = once(chrome, "exit");
let diagnostics = "";
// Chrome prints «DevTools listening on ws://127.0.0.1:PORT/devtools/browser/…»
// on stderr the moment its debugging listener is up. Waiting for THAT line —
// Chrome's own readiness signal — instead of polling the DevToolsActivePort
// file is what removes the silent wait that turned CI red three times: a loaded
// runner may write the file late (or not at all), while the line is emitted by
// the browser process itself, and a browser that dies never gets waited on.
const launch = new Promise((resolveLaunch, rejectLaunch) => {
  // 90 s is a ceiling for «process alive but silent» only; a dead process fails
  // the run immediately with its exit code and the tail of its stderr.
  const ceiling = Number(process.env.WTG_QA_LAUNCH_TIMEOUT_MS ?? 90_000);
  let settled = false;
  const tail = () =>
    diagnostics.split("\n").filter(Boolean).slice(-20).join("\n");
  const finish = (settle, value) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    settle(value);
  };
  const timer = setTimeout(
    () =>
      finish(
        rejectLaunch,
        Error(
          `Chromium printed no «DevTools listening on …» line within ${ceiling} ms (process alive but silent)\n${tail()}`,
        ),
      ),
    ceiling,
  );
  timer.unref?.();
  exit.then(([code, signal]) =>
    finish(
      rejectLaunch,
      Error(
        `Chromium exited before its debugging endpoint was ready (code ${code}, signal ${signal})\n${tail()}`,
      ),
    ),
  );
  chrome.stderr.on("data", (chunk) => {
    diagnostics += chunk;
    // A chattering browser must not grow this buffer without bound.
    if (diagnostics.length > 65_536) diagnostics = diagnostics.slice(-32_768);
    const found = /DevTools listening on (ws:\/\/\S+)/.exec(diagnostics);
    if (found) finish(resolveLaunch, found[1]);
  });
});
let ws,
  seq = 0;
const pending = new Map();
const opened = [];
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const key = ++seq;
    // 2.77: a screenshot or a metric change can leave one evaluate waiting a
    // while on a throttled headless renderer; 20 s cut real stages short.
    const timer = setTimeout(() => {
      pending.delete(key);
      reject(Error(`CDP timeout: ${method}`));
    }, 45000);
    pending.set(key, { resolve, reject, timer });
    ws.send(JSON.stringify({ id: key, method, params }));
  });
}
const poll = async (fn, ms = 5000, label = "") => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const r = await fn();
    if (r) return r;
    await delay(25);
  }
  throw Error(`Condition timed out${label ? `: ${label}` : ""}`);
};
const evaluate = async (expression) => {
  const value = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  assert.ok(!value.exceptionDetails, JSON.stringify(value.exceptionDetails));
  return value.result.value;
};
const key = async (key, code, num, text) => {
  await send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key,
    code,
    windowsVirtualKeyCode: num,
    ...(text ? { text } : {}),
  });
  await send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key,
    code,
    windowsVirtualKeyCode: num,
  });
};
const tag = ".main-trackInfo-genres .genre-tag";
const mouse = async (selector) => {
  const [x, y] = await evaluate(
    `(() => {const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`,
  );
  await send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    button: "left",
    clickCount: 1,
    x,
    y,
  });
  await send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    button: "left",
    clickCount: 1,
    x,
    y,
  });
};
try {
  // The stderr line names the browser endpoint; the page target the suite drives
  // is listed by the same listener, so one round-trip — not a file poll.
  const browserWs = await launch;
  const port = new URL(browserWs).port;
  assert.ok(port, `no port in the debugging endpoint: ${browserWs}`);
  const page = await poll(
    async () =>
      (
        await fetch(`http://127.0.0.1:${port}/json/list`)
          .then((response) => response.json())
          .catch(() => null)
      )?.[0],
    10_000,
    `page target on ${browserWs}`,
  );
  ws = new WebSocket(page.webSocketDebuggerUrl);
  ws.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === "Page.windowOpen") opened.push(message.params);
    if (message.method === "Fetch.requestPaused") {
      const requestId = message.params.requestId;
      const url = message.params.request.url;
      void (
        url.startsWith("https://i.scdn.co/image/fixture-") ||
        (process.env.WTG_QA_COLUMNS_278 &&
          url.startsWith("https://i.scdn.co/image/ab6761"))
          ? send("Fetch.fulfillRequest", {
              requestId,
              responseCode: 200,
              responseHeaders: [
                { name: "Content-Type", value: "image/svg+xml" },
              ],
              body: Buffer.from(
                process.env.WTG_QA_COLUMNS_278
                  ? art278(artIndex278(url))
                  : cover(Number(url.split("-").at(-1)) || 0),
              ).toString("base64"),
            })
          : url.startsWith(base)
            ? send("Fetch.continueRequest", { requestId })
            : send("Fetch.failRequest", {
                requestId,
                errorReason: "BlockedByClient",
              })
      ).catch((err) => console.error(err.message));
    }
    const cb = pending.get(message.id);
    if (!cb) return;
    clearTimeout(cb.timer);
    pending.delete(message.id);
    if (message.error) cb.reject(Error(message.error.message));
    else cb.resolve(message.result);
  });
  await new Promise((r, j) => {
    ws.addEventListener("open", r, { once: true });
    ws.addEventListener("error", j, { once: true });
  });
  await send("Page.enable");
  await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1000,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  async function load(mode, genre = relevanceGenres[mode] ?? "House") {
    await send("Page.navigate", {
      url: `${base}/?${new URLSearchParams({ mode, genre })}`,
    });
    // Page readiness, not a product deadline: a cold headless renderer under a
    // loaded machine can take well over 5 s to paint the fixture chips, and a
    // short budget here used to fail the whole Chromium run as a "timeout".
    try {
      await poll(
        () =>
          evaluate(
            `document.querySelector(${JSON.stringify(tag)})?.textContent.toLowerCase() === ${JSON.stringify(genre.toLowerCase())}`,
          ).catch(() => false),
        30000,
      );
    } catch (error) {
      // A readiness failure must say WHAT was on the bar (2.95: a stale dist and
      // two "nothing drawn" states cost a whole review round).
      const dump = await evaluate(
        `(() => { const c = document.querySelector('.main-trackInfo-genres'); return { html: c ? c.innerHTML.slice(0, 400) : null, tags: [...document.querySelectorAll('.genre-tag')].map(t => t.textContent), more: document.querySelector('.genre-more-chip')?.textContent ?? null, capsule: document.querySelector('.genre-capsule')?.textContent ?? null }; })()`,
      ).catch(() => null);
      throw Error(
        `${error.message} (wanted «${genre}»): ${JSON.stringify(dump)}`,
      );
    }
  }
  async function ready(mode) {
    await poll(
      () =>
        evaluate(
          `document.querySelector('.wtg-info-attribution') && !document.querySelector('.wtg-info-card [aria-busy]') && (location.search.includes('empty') || location.search.includes('slow') || location.search.includes('error') || !!document.querySelector('.wtg-info-playlist-meta')) ? true : false`,
        ),
      mode === "slow" ? 9800 : 5500,
    );
  }
  if (process.env.WTG_QA_DESIGN_283) {
    const { testDesign283 } = await import("./design-283.mjs");
    await testDesign283({ send, evaluate, poll, dest, base });
  } else if (process.env.WTG_QA_INTERACTION_282) {
    // 2.82: the interaction contract — outside press, blur, Escape, widths.
    const { testInteraction282 } = await import("./interaction-282.mjs");
    await testInteraction282({ send, evaluate, poll, dest, base });
  } else if (process.env.WTG_QA_REASON_273) {
    const { testReason273 } = await import("./reason-273.mjs");
    await testReason273({ send, evaluate, poll, dest, base });
  } else if (process.env.WTG_QA_HEIGHT_281) {
    // 2.81: the flyout is its own height while a child column is open.
    const { testHeight281 } =
      await import("./definition-281/kolon-yukseklik.mjs");
    await testHeight281({ send, evaluate, poll, dest, base });
  } else if (process.env.WTG_QA_COLUMNS_278) {
    const { testColumns278 } = await import("./columns-278.mjs");
    await testColumns278({ send, evaluate, poll, dest, base });
  } else if (process.env.WTG_QA_COLUMNS_277) {
    const { testColumns277 } = await import("./columns-277.mjs");
    await testColumns277({ send, evaluate, poll, dest, base });
  } else if (process.env.WTG_QA_COLUMNS_274 === "deep-probe") {
    const { probeDeepWithoutNeighbours } = await import("./columns-274.mjs");
    const probe = await probeDeepWithoutNeighbours({
      send,
      evaluate,
      poll,
      base,
    });
    assert.equal(
      probe.state,
      "deep",
      `deep probe: S3 without neighbours (${JSON.stringify(probe)})`,
    );
    assert.ok(
      probe.genres > 0,
      `deep probe: the genre list is drawn (${JSON.stringify(probe)})`,
    );
    console.log(
      `Columns 2.74 deep probe: ${probe.state}, ${probe.genres} genres`,
    );
  } else if (process.env.WTG_QA_COLUMNS_274) {
    const { testColumns274 } = await import("./columns-274.mjs");
    await testColumns274({ send, evaluate, poll, dest, base });
  } else if (process.env.WTG_QA_FLYOUT_261) {
    const { testFlyout261 } = await import(
      process.env.WTG_QA_FLYOUT_PROBE
        ? "./flyout-261-probe.mjs"
        : "./flyout-261.mjs"
    );
    await testFlyout261({ send, evaluate, poll, dest, base });
  } else if (process.env.WTG_QA_FLYOUT) {
    const { testFlyout } = await import("./flyout-259.mjs");
    await testFlyout({ send, evaluate, poll, load, key, dest });
  } else if (process.env.WTG_QA_SHOWCASE) {
    const { testShowcase } = await import("./showcase-260.mjs");
    await testShowcase({ send, evaluate, poll, load, dest });
  } else if (process.env.WTG_QA_SHELF_ESC) {
    const { testShelfEsc } = await import("./shelf-258.mjs");
    await testShelfEsc({ send, evaluate, poll, load, key, dest });
  } else if (process.env.WTG_QA_SHELF_ROW) {
    const { testShelfRow } = await import("./shelf-256.mjs");
    await testShelfRow({ send, evaluate, poll, load, dest });
  } else if (shelfQA) {
    const { testShelf } = await import("./shelf-255.mjs");
    await testShelf({ send, evaluate, poll, load, key, dest });
  } else if (process.env.WTG_QA_CHIP_HIERARCHY) {
    const { testChipHierarchy } = await import("./chip-hierarchy.mjs");
    await testChipHierarchy({ send, evaluate, poll, load, mouse, key, dest });
  } else if (process.env.WTG_QA_DENSITY) {
    const { testDensity } = await import("./density-headless.mjs");
    await testDensity({ send, evaluate, poll, load, mouse, tag, dest, base });
  } else if (process.env.WTG_QA_CLAUDE) {
    const { testClaude } = await import("./claude-headless.mjs");
    await testClaude({
      send,
      evaluate,
      poll,
      load,
      mouse,
      tag,
      dest,
      key,
      base,
    });
  } else if (process.env.WTG_QA_CILA) {
    const { testCila } = await import("./cila-headless.mjs");
    await testCila({ send, evaluate, poll, load, mouse, tag, dest });
  } else if (process.env.WTG_QA_AUDIT_VISUAL) {
    const { testAuditVisual } = await import("./audit-visual.mjs");
    await testAuditVisual({ send, evaluate, poll, load, mouse, tag, dest });
  } else if (process.env.WTG_QA_CHIP_KEYBOARD) {
    for (const [value, code, num, text] of [
      ["Enter", "Enter", 13, "\r"],
      [" ", "Space", 32, " "],
    ]) {
      await load("normal");
      await evaluate("document.activeElement.blur()");
      let focused = false;
      for (let i = 0; i < 12 && !focused; i++) {
        await key("Tab", "Tab", 9);
        focused = await evaluate(
          `document.activeElement === document.querySelector(${JSON.stringify(tag)})`,
        );
      }
      assert.ok(focused, `${code}: Tab must reach the genre chip`);
      await key(value, code, num, text);
      await poll(() =>
        evaluate(
          `document.querySelector('.spicetify-popup-title')?.textContent === 'House'`,
        ),
      );
    }
    console.log("Genre chip: Tab → Enter and Tab → Space both open House");
  } else if (process.env.WTG_QA_MATADOR) {
    await testMatador(
      { send, evaluate, poll, base, dest },
      process.env.WTG_QA_MATADOR,
    );
  } else if (process.env.WTG_QA_SEED && !process.env.WTG_QA_POINTER) {
    await testFamilySeed({ send, evaluate, poll, mouse, base, dest });
  } else if (process.env.WTG_QA_THANK_YOU) {
    await testThankYou({ send, evaluate, poll, base, dest });
  } else if (process.env.WTG_QA_MICRO) {
    const { testMicroCharacter } = await import("./micro-character.mjs");
    await testMicroCharacter({ send, evaluate, poll, mouse, base, dest, key });
  } else if (process.env.WTG_QA_FAMILY_ENTRY) {
    const { testFamilyEntry } = await import("./track-family-entry.mjs");
    await testFamilyEntry({ send, evaluate, poll, mouse, base, dest, key });
  } else if (process.env.WTG_QA_FAMILY) {
    await testFamily({ send, evaluate, poll, mouse, base, dest });
  } else if (process.env.WTG_QA_TIMING) {
    await testGenreTiming({ send, evaluate, poll, base, dest });
  } else if (process.env.WTG_QA_RESILIENCE) {
    await testResilience({ send, evaluate, poll, mouse, base, dest });
  } else if (process.env.WTG_QA_ARTIST_STATES) {
    const { testArtistStates } = await import("./artist-states.mjs");
    await testArtistStates({ send, evaluate, poll, load, tag, dest, mouse });
  } else if (process.env.WTG_QA_GENRE_MAP) {
    const { measureGenreMap } = await import("./genre-map.mjs");
    await measureGenreMap({ send, evaluate, poll, load, tag, dest, mouse });
  } else if (process.env.WTG_QA_PANEL_STATE) {
    const { testPanelState } = await import("./panel-state.mjs");
    await testPanelState({ send, evaluate, poll, load, tag, dest, key });
  } else if (process.env.WTG_QA_PANEL_CLICK) {
    const { testPanelClick } = await import("./panel-click.mjs");
    await testPanelClick({ send, evaluate, poll, load, tag, dest });
  } else if (process.env.WTG_QA_PANEL_CHURN) {
    const { testArtistChurn } = await import("./artist-churn.mjs");
    await testArtistChurn({ send, evaluate, poll, load, tag, dest, key });
  } else if (process.env.WTG_QA_PANEL_HISTORY) {
    const { testArtistHistory } = await import("./artist-history.mjs");
    await testArtistHistory({
      send,
      evaluate,
      poll,
      load,
      tag,
      dest,
      key,
      opened,
    });
  } else if (process.env.WTG_QA_SOURCE_BADGE) {
    const { testSourceBadge } = await import("./source-badge.mjs");
    await testSourceBadge({ send, evaluate, load, dest });
  } else if (process.env.WTG_QA_TYPOGRAPHY) {
    const { testTypography } = await import("./typography.mjs");
    await testTypography({ send, evaluate, poll, load, tag, dest, key });
  } else if (process.env.WTG_QA_SIDEBAR) {
    const { testArtistSidebar } = await import("./artist-sidebar.mjs");
    await testArtistSidebar({
      send,
      evaluate,
      poll,
      load,
      tag,
      dest,
      key,
      opened,
    });
  } else if (process.env.WTG_QA_ARTIST) {
    const { testArtistPanel } = await import("./artist-panel.mjs");
    await testArtistPanel({ send, evaluate, poll, load, tag, dest, key });
  } else if (process.env.WTG_QA_POINTER) {
    async function closeExternalTabs() {
      const tabs = await (
        await fetch(`http://127.0.0.1:${port}/json/list`)
      ).json();
      for (const tab of tabs)
        if (tab.type === "page" && tab.id !== page.id)
          await send("Target.closeTarget", { targetId: tab.id });
      await send("Page.bringToFront");
    }
    const failures = [];
    if (process.env.WTG_QA_SEED) {
      try {
        await testFamilySeed({ send, evaluate, poll, mouse, base, dest });
      } catch (error) {
        failures.push(error);
      }
    }
    try {
      await testPointerInventory({
        send,
        evaluate,
        poll,
        load,
        tag,
        dest,
        opened,
        closeExternalTabs,
      });
    } catch (error) {
      failures.push(error);
    }
    if (failures.length)
      throw new AggregateError(failures, "Seed/pointer QA failed");
  } else if (process.env.WTG_QA_DISCLOSURE) {
    await testRelatedDisclosure({
      send,
      evaluate,
      poll,
      key,
      mouse,
      load,
      tag,
      dest,
    });
  } else if (process.env.WTG_QA_RELATED) {
    const baseline = process.env.WTG_QA_RELATED === "baseline";
    const panel = ".wtg-info-artist-panel";
    const cell = ".wtg-info-related-artist";
    const seed = '.wtg-info-artist[aria-label="Syd Barrett"]';
    const profile = ".wtg-info-related-profile";
    const more = ".wtg-info-related-more";
    const q = JSON.stringify;
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1000,
      height: 1100,
      deviceScaleFactor: 1,
      mobile: false,
    });
    async function open(mode) {
      await load(mode);
      await mouse(tag);
      await poll(() =>
        evaluate(
          `!!document.querySelector(${q(seed)}) && !document.querySelector('.wtg-info-card [aria-busy]')`,
        ),
      );
      await evaluate(
        `document.querySelector(${q(seed)}).scrollIntoView({block:'center'})`,
      );
      await mouse(seed);
      await send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: 0,
        y: 0,
      });
      await poll(() =>
        evaluate(
          `!document.querySelector(${q(panel)})?.hidden && !document.querySelector(${q(panel)})?.textContent.match(/yükleniyor|loading/i)`,
        ),
      );
    }
    async function snapshot(name, checks = {}) {
      const dom = await evaluate(`(() => {
        const card=document.querySelector('.wtg-info-card');
        const popup=card.closest('.spicetify-popup-container');
        const r=popup.getBoundingClientRect();
        const panel=card.querySelector(${q(panel)});
        const media=document.querySelectorAll('audio,video').length;
        return {html:popup.outerHTML, clip:{x:r.x,y:r.y,width:r.width,height:r.height,scale:1}, media,
          canPlay:typeof Spicetify.Player.playUri==='function',
          topArtists:[...card.querySelectorAll('.wtg-info-artist')].map(e=>e.ariaLabel),
          radios:[...card.querySelectorAll('.wtg-info-radio')].map(e=>e.ariaLabel),
          related:[...panel.querySelectorAll(${q(cell)})].map(e=>[e.textContent,e.getAttribute('href')]), ...qa};
      })()`);
      assert.equal(dom.clip.width, 420);
      assert.deepEqual(dom.errors, []);
      assert.equal(dom.media, 0);
      assert.equal(dom.canPlay, false);
      await writeFile(
        join(dest, `${name}.json`),
        JSON.stringify({ ...dom, checks }, null, 2) + "\n",
      );
      const { data } = await send("Page.captureScreenshot", {
        format: "png",
        clip: dom.clip,
        captureBeyondViewport: true,
      });
      await writeFile(join(dest, `${name}.png`), Buffer.from(data, "base64"));
      return dom;
    }
    await open("related-tr");
    const hrefs = Array.from(
      { length: 8 },
      (_, i) => `spotify:artist:${id(801 + i)}`,
    );
    const links = () =>
      evaluate(
        `[...document.querySelectorAll(${q(cell)})].map(e=>e.dataset.artistUri ?? e.getAttribute('href'))`,
      );
    assert.deepEqual(await links(), hrefs.slice(0, 6));
    if (baseline) await snapshot("before");
    else {
      await poll(() =>
        evaluate(
          `document.querySelectorAll(${q(panel + " img:not([hidden])")}).length===11`,
        ),
      );
      const geometry = await evaluate(`(() => {
        const grid=document.querySelector('.wtg-info-artist-related-list');
        const bounds=el=>el.getBoundingClientRect();
        const style=el=>getComputedStyle(el);
        const rects=[...grid.querySelectorAll(${q(cell)})].map(el=>({x:bounds(el).x,y:bounds(el).y,h:bounds(el).height,font:style(el).fontSize,padding:style(el).padding,border:style(el).borderRadius,avatar:bounds(el.firstElementChild).width,icon:bounds(el.lastElementChild).width,idle:style(el.lastElementChild).visibility,decoration:style(el).textDecorationLine,ellipsis:style(el.children[1]).textOverflow}));
        const h=document.querySelector('.wtg-info-related-body h5');
        const chip=document.querySelector('.wtg-artist-heading');
        const p=document.querySelector(${q(profile)});
        return {rects,gap:style(grid).gap,header:[style(h).fontSize,style(h).textTransform,style(h).marginBottom],chip:[style(chip).fontSize,bounds(chip.previousElementSibling).width],profile:[p.textContent,bounds(p).height,style(p).textDecorationLine,bounds(grid).right-bounds(p).right],more:document.querySelector(${q(more)}).textContent, fallback:[...grid.querySelectorAll('.wtg-info-related-avatar:not(:has(img))')].map(e=>[e.textContent,style(e).backgroundColor]), queries:qa.calls.filter(c=>c.name==='searchArtists').map(c=>c.vars.searchTerm)};
      })()`);
      assert.equal(geometry.gap, "4px 12px");
      assert.deepEqual(geometry.header, ["11px", "uppercase", "4px"]);
      assert.deepEqual(geometry.chip, ["15px", 40]);
      assert.deepEqual(geometry.profile, ["Profili aç", 32, "none", 0]);
      assert.equal(geometry.more, "+2 daha");
      assert.deepEqual(geometry.queries, ["House"]);
      assert.deepEqual(
        geometry.fallback.map(([text]) => text),
        ["KA"],
      );
      assert.ok(
        geometry.fallback.every(([, color]) => color !== "rgba(0, 0, 0, 0)"),
      );
      for (const [i, r] of geometry.rects.entries()) {
        assert.equal(r.x, geometry.rects[i % 2].x);
        assert.equal(r.y, geometry.rects[0].y + 44 * Math.floor(i / 2));
        assert.deepEqual(
          [
            r.h,
            r.font,
            r.padding,
            r.border,
            r.avatar,
            r.icon,
            r.idle,
            r.decoration,
            r.ellipsis,
          ],
          [40, "13px", "6px 8px", "8px", 28, 12, "hidden", "none", "ellipsis"],
        );
      }
      assert.ok(geometry.rects[1].x > geometry.rects[0].x);
      await snapshot("after", geometry);
      const [x, y] = await evaluate(
        `(() => {const r=document.querySelector(${q(cell)}).getBoundingClientRect();return [r.x+4,r.y+20]})()`,
      );
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      assert.deepEqual(
        await evaluate(
          `(() => {const e=document.querySelector(${q(cell)});return [getComputedStyle(e).backgroundColor,getComputedStyle(e.lastElementChild).visibility]})()`,
        ),
        ["rgb(42, 42, 42)", "visible"],
      );
      await send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: 0,
        y: 0,
      });
      assert.equal(
        await evaluate('document.activeElement.matches(".wtg-artist-heading")'),
        true,
      );
      assert.deepEqual(await evaluate("qa.routes"), []);
      for (let i = 0; i < 5; i++) {
        await key("Tab", "Tab", 9);
        assert.equal(
          await evaluate('document.activeElement.matches(".wtg-artist-track")'),
          true,
        );
      }
      for (const [index, href] of hrefs.slice(0, 6).entries()) {
        await key("Tab", "Tab", 9);
        assert.deepEqual(
          await evaluate(
            "[document.activeElement.dataset.artistUri,getComputedStyle(document.activeElement).outlineWidth,getComputedStyle(document.activeElement).outlineColor,getComputedStyle(document.activeElement.lastElementChild).visibility]",
          ),
          [href, "2px", "rgb(30, 215, 96)", "visible"],
        );
        if (index === 0) await snapshot("focus");
      }
      await key("Tab", "Tab", 9);
      assert.equal(
        await evaluate("document.activeElement.className"),
        "wtg-info-related-more",
      );
      await key("Enter", "Enter", 13, "\r");
      assert.deepEqual(await links(), hrefs);
      assert.equal(
        await evaluate("document.activeElement.dataset.artistUri"),
        hrefs[6],
      );
      await key("Tab", "Tab", 9);
      assert.equal(
        await evaluate("document.activeElement.dataset.artistUri"),
        hrefs[7],
      );
      await key("Enter", "Enter", 13, "\r");
      assert.deepEqual(await evaluate("qa.routes"), []);
      assert.match(
        await evaluate("document.activeElement.textContent"),
        /Kevin Ayers/,
      );
      await open("related-en");
      assert.equal(
        await evaluate(`document.querySelector(${q(more)}).textContent`),
        "+2 more",
      );
      assert.equal(
        await evaluate(`document.querySelector(${q(profile)}).textContent`),
        "Open profile",
      );
      await mouse(cell);
      assert.deepEqual(await evaluate("qa.routes"), []);
      assert.match(
        await evaluate("document.activeElement.textContent"),
        /The Mothers Of Invention/,
      );
      await open("related-empty");
      assert.deepEqual(await links(), []);
      assert.equal(
        await evaluate(
          `!!document.querySelector('.wtg-info-artist-related-list')`,
        ),
        false,
      );
      assert.equal(
        await evaluate(
          `Boolean(document.querySelector('.wtg-info-related-body'))`,
        ),
        false,
      );
      await snapshot("empty");
      await mouse(profile);
      assert.deepEqual(await evaluate("qa.routes"), [`/artist/${id(101)}`]);
      await writeFile(
        join(dest, "actions.json"),
        JSON.stringify(
          {
            tabOrder: hrefs,
            enterPanel: id(808),
            clickPanel: id(801),
            emptyProfileRoute: `/artist/${id(101)}`,
            rerendered: 8,
            locales: ["tr", "en"],
          },
          null,
          2,
        ) + "\n",
      );
    }
    console.log(
      `Related ${baseline ? "baseline" : "candidate"}: 420 px; --headless=new --mute-audio; no playback API/media; visible windows: 0 / audio output: 0`,
    );
  } else if (process.env.WTG_QA_RELEVANCE) {
    const baseline = process.env.WTG_QA_RELEVANCE === "baseline";
    const expectations = {
      "relevance-a": baseline
        ? [
            [
              ["Breakbeat", 711],
              ["Breakbeat Mix", 712],
              ["Breakbeat Remix", 713],
            ],
            [],
          ]
        : [[], []],
      "relevance-b": [
        [
          ["Disclosure", 722],
          ["Fisher", 723],
        ],
        [],
      ],
      "relevance-c": [
        [
          ["Kerri Chandler", 732],
          ["Miguel Migs", 734],
        ],
        [],
      ],
      "relevance-d": [[], []],
    };
    for (const mode of baseline
      ? ["relevance-a"]
      : Object.keys(relevanceGenres)) {
      await load(mode);
      await mouse(tag);
      await poll(() =>
        evaluate(
          "!!document.querySelector('.wtg-info-card') && !document.querySelector('.wtg-info-card [aria-busy]')",
        ),
      );
      const dom = await evaluate(`(() => {
        const card = document.querySelector('.wtg-info-card');
        const selector = (q) => Array.from(card.querySelectorAll(q));
        return {
          html:card.outerHTML,
          genre:card.closest('[role=dialog]').getAttribute('aria-label'),
          headings:selector('section h3').map(el=>el.textContent),
          artists:selector('.wtg-info-artist-tile').map(tile=>[tile.querySelector('.wtg-info-artist').ariaLabel, tile.querySelector('.wtg-info-artist').dataset.artistUri ?? tile.querySelector('a')?.getAttribute('href')]),
          playlists:selector('.wtg-info-playlist').map(el=>[el.ariaLabel,el.getAttribute('href')]),
          radioButtons:selector('.wtg-info-radio').length,
          media:document.querySelectorAll('audio,video').length,
          playbackSupported:typeof Spicetify.Player.playUri === 'function',
          ...qa,
        };
      })()`);
      const [artists, playlists] = expectations[mode];
      assert.equal(dom.genre, relevanceGenres[mode]);
      assert.deepEqual(
        dom.artists,
        artists.map(([name, n]) => [name, `spotify:artist:${id(n)}`]),
      );
      assert.deepEqual(dom.playlists, playlists);
      assert.equal(
        dom.radioButtons,
        baseline ? artists.length : Number(artists.length > 0),
      );
      assert.equal(dom.headings.length, baseline ? 1 : 2);
      if (!baseline && !artists.length)
        assert.ok(dom.html.includes("Bu türde sanatçı bulunamadı"));
      assert.equal(dom.playbackSupported, false);
      assert.equal(dom.media, 0);
      assert.deepEqual(dom.errors, []);
      assert.deepEqual(
        dom.calls
          .filter((c) => c.name === "searchArtists")
          .map((c) => c.vars.searchTerm),
        mode === "relevance-b"
          ? ["Disclosure", "Fisher"]
          : [relevanceGenres[mode]],
      );
      await poll(() =>
        evaluate(
          "[...document.querySelectorAll('.wtg-info-card img')].every(img=>img.complete && img.naturalWidth>0)",
        ),
      );
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      const label = baseline ? `${mode}-before` : mode;
      await writeFile(join(dest, `${label}.png`), Buffer.from(data, "base64"));
      await writeFile(
        join(dest, `${label}.json`),
        JSON.stringify(dom, null, 2) + "\n",
      );
      console.log(
        `${label}: ${dom.artists.length} artists / ${dom.playlists.length} playlists / ${dom.radioButtons} radios / ${dom.media} media elements`,
      );
    }
    console.log(
      "Chrome --headless=new --mute-audio; mock player without playback; visible windows: 0 / audio output: 0",
    );
  } else {
    const checks = [];
    for (const mode of [
      "normal",
      "empty",
      "error",
      "slow",
      "english",
      "no-id",
      "radio-error",
    ]) {
      await load(mode);
      await mouse(tag);
      if (mode === "slow") {
        assert.equal(
          await evaluate(
            "document.querySelectorAll('.wtg-info-card [aria-busy]').length",
          ),
          2,
        );
        const { data } = await send("Page.captureScreenshot", {
          format: "png",
        });
        await writeFile(
          join(dest, "slow-pending.png"),
          Buffer.from(data, "base64"),
        );
      }
      if (mode === "slow") {
        await poll(
          () =>
            evaluate(
              "document.querySelectorAll('.wtg-info-card [aria-busy]').length === 1",
            ),
          6900,
        );
        const elapsed = await evaluate("performance.now()-qa.opened");
        assert.ok(
          elapsed >= 5950 && elapsed < 6900,
          `expected playlist drop at six seconds, got ${elapsed}`,
        );
      }
      await ready(mode);
      if (mode === "slow") {
        const elapsed = await evaluate("performance.now()-qa.opened");
        assert.ok(
          elapsed >= 7950 && elapsed < 9000,
          `expected artist error at eight seconds, got ${elapsed}`,
        );
        await poll(() => evaluate("qa.replies.length===4"), 2500);
      }
      const dom = await evaluate(`(() => {
      const card=document.querySelector('.wtg-info-card'), panel=card.closest('.spicetify-popup-container');
      return {html:panel.outerHTML, headings:[...card.querySelectorAll('h3')].map(x=>x.textContent),artists:[...card.querySelectorAll('.wtg-info-artist')].map(a=>a.getAttribute('aria-label')),playlists:[...card.querySelectorAll('.wtg-info-playlist')].map(a=>a.getAttribute('aria-label')),links:[...card.querySelectorAll('.wtg-info-links a')].map(a=>a.href),width:panel.getBoundingClientRect().width, bgcolor:getComputedStyle(card).backgroundColor, avatar:card.querySelector('.wtg-info-avatar')?.getBoundingClientRect().width, cover:card.querySelector('.wtg-info-cover')?.getBoundingClientRect().width, followers:card.querySelector('section .wtg-info-playlist-meta')?.textContent, busy:!!card.querySelector('[aria-busy]'), text:card.textContent, ...qa};
    })()`);
      const geometry = await evaluate(`(() => {
      const card=document.querySelector('.wtg-info-card');
      const panel=card.closest('.spicetify-popup-container').getBoundingClientRect();
      const escaped=[...card.querySelectorAll('section, header, .wtg-info-artist, .wtg-info-playlist, .wtg-info-links a')].filter(el=>{ const r=el.getBoundingClientRect(); return el.getClientRects().length > 0 && (r.left < panel.left || r.right > panel.right); });
      return {overflow: escaped.length, escaped:escaped.map(e=>({className:e.className,rect:e.getBoundingClientRect().toJSON()})), pillHeights: [...card.querySelectorAll('.wtg-info-links a')].map(el=>el.getBoundingClientRect().height)};
    })()`);
      assert.equal(
        geometry.overflow,
        0,
        `${mode}: panel content is clipped horizontally: ${JSON.stringify(geometry.escaped)}`,
      );
      assert.ok(geometry.pillHeights.every((h) => h === 32));
      dom.geometry = geometry;
      assert.deepEqual(dom.errors, []);
      assert.equal(dom.width, 420);
      assert.equal(dom.bgcolor, "rgb(18, 18, 18)");
      assert.equal(dom.busy, false);
      assert.doesNotMatch(dom.text, /aranıyor|looking for/i);
      const full = ["normal", "english", "no-id", "radio-error"].includes(mode);
      assert.deepEqual(
        dom.artists,
        full ? labels : mode === "empty" ? ["Source Artist"] : [],
      );
      assert.deepEqual(
        dom.playlists,
        full
          ? ["The Sound of House", ...lists]
          : mode === "empty"
            ? lists.slice(0, 2)
            : [],
      );
      assert.equal(dom.links.length, full ? 5 : 4);
      assert.ok(
        dom.links.some((url) =>
          url.startsWith(
            `https://${mode === "english" ? "en" : "tr"}.wikipedia.org/`,
          ),
        ),
      );
      if (full) {
        assert.equal(dom.avatar, 40);
        assert.equal(dom.cover, 48);
        assert.match(
          dom.followers,
          mode === "english" ? /12\.3K followers/ : /12,3B takipçi/,
        );
      }
      if (mode === "empty") {
        assert.ok(
          dom.headings.includes("House için sonuç yok — Deep House listeleri"),
        );
        assert.deepEqual(
          dom.calls
            .filter((c) => c.name === "searchPlaylists")
            .map((c) => c.vars.searchTerm),
          ["The Sound of House", "House", "Deep House"],
        );
      }
      if (mode === "error" || mode === "slow") {
        assert.deepEqual(dom.headings, ["Öne çıkan sanatçılar", "Keşfet"]);
        assert.match(dom.text, /Sanatçılar yüklenemediYeniden dene/);
      }
      if (mode === "english")
        assert.doesNotMatch(dom.text, /Kaynak|takipçi|Keşfet/);
      if (full)
        await poll(() =>
          evaluate(
            "(() => {const imgs=[...document.querySelectorAll('.wtg-info-card img')]; return imgs.length===12 && imgs.every(img=>img.complete && img.naturalWidth>0);})()",
          ),
        );
      if (full) {
        const zero = await evaluate(
          "[...document.querySelectorAll('.wtg-info-playlist')].find(a=>a.getAttribute('aria-label')==='Warm Floors').querySelector('small').textContent",
        );
        assert.equal(zero, "Spotify");
        dom.zeroFollowers = zero;
      }
      if (mode === "no-id") {
        assert.ok(!dom.links.some((x) => x.includes("/playlist/")));
        assert.ok(
          dom.links.includes("https://open.spotify.com/search/House/playlists"),
        );
      }
      if (mode === "radio-error") {
        await mouse(".wtg-info-radio");
        await poll(() =>
          evaluate(
            "document.querySelector('.wtg-info-radio-status').textContent==='Sanatçı radyosu açılamadı'",
          ),
        );
        assert.deepEqual(await evaluate("qa.routes"), []);
        assert.equal(await evaluate("qa.radios.length"), 1);
        assert.equal(
          await evaluate("document.querySelector('.wtg-info-radio').disabled"),
          false,
        );
        dom.radioError = await evaluate(
          "document.querySelector('.wtg-info-radio-status').textContent",
        );
      }
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      await writeFile(join(dest, `${mode}.png`), Buffer.from(data, "base64"));
      await writeFile(
        join(dest, `${mode}.json`),
        JSON.stringify(dom, null, 2) + "\n",
      );
      console.log(
        `${mode}: ${dom.artists.length} artists / ${dom.playlists.length} playlists / ${dom.links.length} actions`,
      );
    }
    if (process.env.WTG_QA_TASTING) {
      await load("tasting");
      await mouse(tag);
      await ready("tasting");
      const artist = ".wtg-tasting-overlay-artist .wtg-tasting";
      const first = `.wtg-info-artist-tile:nth-child(1) ${artist}`,
        second = `.wtg-info-artist-tile:nth-child(2) ${artist}`;
      const playlist = ".wtg-tasting-overlay-playlist .wtg-tasting";
      const pressed = (selector) =>
        evaluate(
          `document.querySelector(${JSON.stringify(selector)})?.getAttribute('aria-pressed')`,
        );
      const snapshot = async (name) => {
        const { data } = await send("Page.captureScreenshot", {
          format: "png",
        });
        await writeFile(
          join(dest, `tasting-${name}.png`),
          Buffer.from(data, "base64"),
        );
      };
      await poll(() =>
        evaluate(
          "qa.calls.some(c => c.name === 'searchTracks' && c.vars.searchTerm === 'Mira Bloom')",
        ),
      );
      assert.equal(
        await evaluate(`document.querySelectorAll('${artist}').length`),
        7,
      );
      assert.equal(
        await evaluate(`document.querySelectorAll('${playlist}').length`),
        5,
      );
      assert.equal(
        await evaluate(
          "!!document.querySelector('.wtg-info-artist-tile:last-child .wtg-tasting')",
        ),
        false,
      );
      assert.deepEqual(await evaluate("qa.playback"), []);
      const geometry = await evaluate(`(() => {
      const b=document.querySelector('${first}'), a=b.closest('.wtg-info-artist-tile').querySelector('.wtg-info-avatar');
      const r=b.getBoundingClientRect(), p=a.getBoundingClientRect(), s=getComputedStyle(b);
      return {width:r.width,height:r.height,right:r.right-p.right,bottom:r.bottom-p.bottom,color:s.backgroundColor,label:b.getAttribute('aria-label')};
    })()`);
      assert.deepEqual(geometry, {
        width: 22,
        height: 22,
        right: 3,
        bottom: 0,
        color: "rgba(0, 0, 0, 0.75)",
        label: `${labels[0]} · 30 saniye dinle`,
      });
      await snapshot("idle");
      await mouse(first);
      await poll(async () => (await pressed(first)) === "true");
      assert.deepEqual(await evaluate("qa.playback"), [
        [`spotify:track:${id(501)}`, 0],
      ]);
      assert.deepEqual(await evaluate("qa.routes"), []);
      assert.equal(
        await evaluate(
          `getComputedStyle(document.querySelector('${first}'),'::after').borderLeftWidth`,
        ),
        "2px",
      );
      assert.equal(
        await evaluate(
          `getComputedStyle(document.querySelector('${first}').parentNode,'::before').animationDuration`,
        ),
        "30s",
      );
      await evaluate(
        `document.querySelector('${first}').parentNode.getAnimations({subtree:true}).forEach(a => {a.pause();a.currentTime=11000;})`,
      );
      await snapshot("playing");
      await evaluate("fastForwardTasting()");
      assert.equal(await pressed(first), "false");
      assert.equal(
        await evaluate(
          `getComputedStyle(document.querySelector('${first}'),'::after').borderLeftWidth`,
        ),
        "8px",
      );
      assert.deepEqual(await evaluate("qa.playback.at(-1)"), ["pause"]);
      await evaluate(
        "document.querySelector('.spicetify-popup-closeBtn').focus()",
      );
      for (let step = 0; step < 12; step++) {
        await key("Tab", "Tab", 9);
        if (
          await evaluate(
            `document.activeElement === document.querySelector('${first}')`,
          )
        )
          break;
      }
      assert.equal(
        await evaluate(
          `document.activeElement === document.querySelector('${first}') && getComputedStyle(document.activeElement).outlineWidth`,
        ),
        "2px",
      );
      await snapshot("focus");
      await key("Enter", "Enter", 13, "\r");
      await poll(async () => (await pressed(first)) === "true");
      await mouse(second);
      await poll(async () => (await pressed(second)) === "true");
      assert.deepEqual(await evaluate("qa.playback.slice(-2)"), [
        ["pause"],
        [`spotify:track:${id(502)}`, 0],
      ]);
      assert.equal(await pressed(first), "false");
      await key(" ", "Space", 32, " ");
      assert.equal(await pressed(second), "false");
      await mouse(second);
      await poll(async () => (await pressed(second)) === "true");
      await mouse(".spicetify-popup-closeBtn");
      assert.deepEqual(
        await evaluate(
          "[qa.playback.at(-1), Object.keys(qa.tastingTimers).length]",
        ),
        [["pause"], 0],
      );
      const artistProof = await evaluate("qa");
      await load("tasting");
      await mouse(tag);
      await ready("tasting");
      await evaluate(
        `document.querySelector('${playlist}').scrollIntoView({block:'center'})`,
      );
      await mouse(playlist);
      await poll(async () => (await pressed(playlist)) === "true");
      assert.deepEqual(await evaluate("qa.playback.at(-1)"), [
        `spotify:playlist:${id(201)}`,
        0,
      ]);
      await snapshot("playlist");
      await mouse(
        ".wtg-info-playlists:has(.wtg-tasting) .wtg-info-playlist-name",
      );
      assert.deepEqual(
        await evaluate("[qa.routes.at(-1),qa.playback.at(-1)]"),
        [`/playlist/${id(201)}`, ["pause"]],
      );
      const playlistProof = await evaluate("qa");
      await load("tasting");
      await mouse(tag);
      await ready("tasting");
      await mouse(".wtg-info-artist .wtg-info-avatar");
      assert.deepEqual(await evaluate("qa.routes"), []);
      await poll(() =>
        evaluate(`!!document.querySelector('.wtg-info-related-profile')`),
      );
      await evaluate(
        `document.querySelector('.wtg-info-related-profile').scrollIntoView({block:'nearest'})`,
      );
      await mouse(".wtg-info-related-profile");
      assert.equal(await evaluate("qa.routes.at(-1)"), `/artist/${id(101)}`);
      const profileProof = await evaluate("qa");
      for (const proof of [artistProof, playlistProof, profileProof])
        assert.deepEqual(proof.errors, []);
      await writeFile(
        join(dest, "tasting.json"),
        JSON.stringify(
          { geometry, artistProof, playlistProof, profileProof },
          null,
          2,
        ) + "\n",
      );
      console.log(
        "Tadımlık: a–e geçti; Tab/Enter/Space, profil, liste, halka, ses 0 / görünür pencere 0.",
      );
    }
    const interactions = [
      ...labels.map((label, i) => ({ label, artist: i })),
      { label: "The Sound of House", path: `/playlist/${id(302)}` },
      { label: "Türün resmî listesi", path: `/playlist/${id(301)}` },
      ...lists.map((label, i) => ({ label, path: `/playlist/${id(201 + i)}` })),
      { label: "Tür sayfası", path: "/genre/house-fixture" },
      {
        label: "Vikipedi",
        href: "https://tr.wikipedia.org/wiki/Special:Search?search=House",
      },
      {
        label: "Discogs",
        href: "https://www.discogs.com/search/?q=House&type=all",
      },
      { label: "Spotify’da ara", path: "/search/House" },
    ];
    await load("normal");
    for (const [index, act] of interactions.entries()) {
      if (await evaluate("!!document.querySelector('generic-modal')"))
        await mouse(".spicetify-popup-closeBtn");
      await mouse(tag);
      await ready("normal");
      // This matrix starts from the genre controls; same-genre restore has its
      // own acceptance suite. Dismiss a restored sidebar before tabbing the grid.
      if (
        await evaluate(
          "!!document.querySelector('.wtg-info-artist-panel:not([hidden])')",
        )
      )
        await key("Escape", "Escape", 27);
      const label = await evaluate(
        `(() => {const a=[...document.querySelectorAll('.wtg-info-card a,.wtg-info-artist')].find(a=>(a.getAttribute('aria-label') || a.lastChild?.textContent)===${JSON.stringify(act.label)}); window.target=a; document.querySelector('.spicetify-popup-closeBtn').focus(); return a?.href || a?.tagName;})()`,
      );
      assert.ok(label, act.label);
      const previous = await evaluate(
        "[qa.routes.length,qa.external.length,qa.hides]",
      );
      for (let steps = 0; steps < 40; steps++) {
        await key("Tab", "Tab", 9);
        if (await evaluate("document.activeElement===target")) break;
      }
      assert.deepEqual(
        await evaluate(
          `({focused:document.activeElement===target,width:getComputedStyle(target).outlineWidth,color:getComputedStyle(target).outlineColor})`,
        ),
        { focused: true, width: "2px", color: "rgb(30, 215, 96)" },
        act.label,
      );
      if (index === 0) {
        const { data } = await send("Page.captureScreenshot", {
          format: "png",
        });
        await writeFile(
          join(dest, "keyboard.png"),
          Buffer.from(data, "base64"),
        );
      }
      await key("Enter", "Enter", 13, "\r");
      if (act.artist !== undefined) {
        await poll(() =>
          evaluate(
            "document.querySelectorAll('.wtg-info-related-artist').length===6",
          ),
        );
        assert.equal(
          await evaluate('target.getAttribute("aria-expanded")'),
          "true",
        );
        assert.equal(await evaluate("qa.routes.length"), previous[0]);
        const artistLinks = await evaluate(
          "[...document.querySelectorAll('.wtg-info-related-artist')].map(a=>a.dataset.artistUri)",
        );
        assert.deepEqual(
          artistLinks,
          Array.from({ length: 6 }, (_, i) => `spotify:artist:${id(801 + i)}`),
        );
        if (act.artist === 0) {
          const { data } = await send("Page.captureScreenshot", {
            format: "png",
          });
          await writeFile(
            join(dest, "related.png"),
            Buffer.from(data, "base64"),
          );
        }
        await evaluate(
          "document.querySelector('.wtg-info-related-profile').focus()",
        );
        await key("Enter", "Enter", 13, "\r");
        assert.deepEqual(
          await evaluate("[qa.routes.length,qa.routes.at(-1),qa.hides]"),
          [previous[0] + 1, `/artist/${id(101 + act.artist)}`, previous[2] + 1],
        );
      } else if (act.path)
        assert.deepEqual(
          await evaluate("[qa.routes.length,qa.routes.at(-1),qa.hides]"),
          [previous[0] + 1, act.path, previous[2] + 1],
        );
      else
        assert.deepEqual(
          await evaluate("[qa.external.length,qa.external.at(-1)]"),
          [
            previous[1] + 1,
            { href: act.href, target: "_blank", trusted: true },
          ],
        );
      checks.push({ ...act, measuredHref: label, tab: true, enter: true });
    }
    await load("normal");
    await mouse(tag);
    await ready("normal");
    await evaluate("document.querySelector('.wtg-info-radio').focus()");
    await key(" ", "Space", 32, " ");
    await poll(() => evaluate(`qa.routes.at(-1)==='/playlist/${id(700)}'`));
    assert.equal(
      await evaluate("qa.radios[0].withPath"),
      `/seed_to_playlist/spotify:artist:${id(101)}`,
    );
    checks.push({ label: "Radyo", path: `/playlist/${id(700)}`, space: true });
    await load("no-id");
    await mouse(tag);
    await ready("no-id");
    const fallbackLink = '.wtg-info-links a[href$="/search/House/playlists"]';
    await evaluate(
      `document.querySelector(${JSON.stringify(fallbackLink)}).scrollIntoView({block:'center'})`,
    );
    await mouse(fallbackLink);
    assert.deepEqual(await evaluate("qa.routes"), ["/search/House/playlists"]);
    const heights = [];
    for (const height of [700, 826]) {
      await send("Emulation.setDeviceMetricsOverride", {
        width: 1004,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await load("normal");
      await mouse(tag);
      await ready("normal");
      await mouse(".wtg-info-artist");
      await poll(() =>
        evaluate(
          "document.querySelectorAll('.wtg-info-related-artist').length===6",
        ),
      );
      const wheelX = await evaluate(
        `(() => {const r=document.querySelector('.wtg-info-main, .wtg-info-card').querySelector('header').getBoundingClientRect(); return r.left+r.width/2})()`,
      );
      await send("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        x: wheelX,
        y: height / 2,
        deltaX: 0,
        deltaY: 1500,
      });
      await delay(200);
      const evidence = await evaluate(`(() => {
      const panel=document.querySelector('.spicetify-popup-container'), body=panel.querySelector('.wtg-info-main') ?? panel.querySelector('.spicetify-popup-content');
      const bounds=panel.getBoundingClientRect();
      const links=[...body.querySelectorAll('.wtg-info-links a')];
      const scrolled=body.scrollTop;
      const visible=links.map(a=>{ const r=a.getBoundingClientRect(); const content=body.getBoundingClientRect(); return r.top>=content.top && r.bottom<=content.bottom && r.top>=0 && r.bottom<=innerHeight && a.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); });
      return {height:innerHeight,panelHeight:bounds.height,top:bounds.top,bottom:bounds.bottom,scrolled,overflow:getComputedStyle(body).overflowY,visible,labels:links.map(a=>a.lastChild.textContent)};
    })()`);
      assert.equal(evidence.height, height);
      assert.ok(
        evidence.panelHeight <= height - 48 &&
          evidence.top >= 0 &&
          evidence.bottom <= height,
        JSON.stringify(evidence),
      );
      assert.ok(
        evidence.scrolled > 0 && evidence.overflow === "auto",
        JSON.stringify(evidence),
      );
      assert.deepEqual(
        evidence.visible,
        [true, true, true, true, true],
        JSON.stringify(evidence),
      );
      heights.push(evidence);
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      await writeFile(
        join(dest, `scroll-${height}.png`),
        Buffer.from(data, "base64"),
      );
    }
    await writeFile(
      join(dest, "scroll.json"),
      JSON.stringify(heights, null, 2) + "\n",
    );
    await writeFile(
      join(dest, "actions.json"),
      JSON.stringify(checks, null, 2) + "\n",
    );
    assert.equal(checks.length, 20);
    console.log(
      "7/7 scenarios; 19/19 Tab + Enter + 1 Space; 700/826 scroll; visible windows: 0; audio output: 0",
    );
  }
} catch (error) {
  // The tail, not the head: the first stderr lines are usually dbus noise.
  console.error(diagnostics.split("\n").filter(Boolean).slice(-20).join("\n"));
  throw error;
} finally {
  await send("Browser.close").catch(() => {});
  ws?.close();
  await Promise.race([exit, delay(2500)]);
  // A browser that ignored Browser.close must not outlive the run: it would
  // keep a stray renderer on the machine and slow the next Chromium suite down.
  if (chrome.exitCode === null && chrome.signalCode === null) {
    chrome.kill("SIGKILL");
    await Promise.race([exit, delay(2000)]);
  }
  site.close();
  // The profile dir is scratch, not evidence: a killed browser may still be
  // flushing it, and failing the whole suite over that would be a false red.
  if (chrome.exitCode !== null || chrome.signalCode !== null)
    await rm(dir, { recursive: true, force: true }).catch(() => {});
}
