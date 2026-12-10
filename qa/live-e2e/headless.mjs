#!/usr/bin/env node
// qa/live-e2e/headless.mjs — aynı assertion setini başsız Chromium'da gerçek dist üzerinde koşar.
//
// Canlı taraf (check.mjs) AX metni okur; bu taraf aynı alanları DOM'dan çıkarır ve
// AYNI değerlendiriciyi (core.mjs) kullanır. CDP istemcisi `qa/discovery-headless.mjs`
// ile aynı desendir: kaynağı o dosyadır, burada kopya bir istemci yok; fikstür
// modülleri (`qa/discovery-fixture.mjs`, `qa/shelf-255.mjs`, `qa/track-family.mjs`)
// salt-okunur olarak yeniden kullanılır. Ürün dosyası yazılmaz, ağ yok (proxy kapalı).
//
// Kullanım:
//   node qa/live-e2e/headless.mjs [--out <dir>] [--dist <dosya>] [--genre <tür>]
// Çıktı: <out>/result.md + result.json + observations.json + <senaryo>.png
// Çıkış kodu: 0 PASS, 1 FAIL, 2 UNVERIFIED.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { installFixture, labels, lists } from "./../discovery-fixture.mjs";
import { shellClose, shellMain, shellOpen, shellStyle } from "./../shelf-255.mjs";
import { installFamily } from "./../track-family.mjs";
import { ACTION_PATTERNS, evaluate, norm, pngInfo, renderResult, verdict } from "./core.mjs";

const EXIT = { PASS: 0, FAIL: 1, UNVERIFIED: 2 };

function arg(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : fallback;
}

const scratchRoot = process.env.WTG_LIVE_E2E_TMP ?? join(homedir(), ".hermes", "profiles", "renderer-engineer", "cache", "scratch");
const outDir = resolve(arg("out", join(scratchRoot, "live-e2e-headless")));
const distPath = resolve(arg("dist", "dist/whatsThatGenre-plus.js"));
const genre = arg("genre", "Reggae");
const mode = "pointer-family-chips-six";

const dist = await readFile(distPath);
const distSha256 = createHash("sha256").update(dist).digest("hex");
await mkdir(outDir, { recursive: true });

// --- fikstür sayfası: Spotify 1.2.74 kabuğu + ürün dist'i (qa/discovery-headless.mjs ile aynı kurulum).
const page = `<!doctype html><meta charset="utf-8"><style>
  * { box-sizing:border-box; }
  body{margin:0;background:#191919;color:#fff;font:14px system-ui,sans-serif;--spice-text:#fff;--spice-main:#191919;--spice-highlight:#292929;--spice-button:#1ed760}
  .main-nowPlayingWidget-trackInfo{max-width:100%}
  .app-name{margin:24px;font-size:17px;font-weight:700}
  .scene{position:fixed;bottom:0;width:100%;padding:18px;background:#0e0e0e}
  .genre-tag{cursor:pointer}
  ${shellStyle}
  [data-testid="now-playing-bar"]{position:relative;height:72px;background:#0e0e0e;display:flex;align-items:end}
  .scene{position:static;padding:0 0 24px!important;max-width:calc(100vw - 485px);width:100%;height:100%;box-sizing:border-box;padding-bottom:0!important}
  .main-nowPlayingWidget-trackInfo{width:max(130px,calc(100vw - 570px));color:white}
  footer a{color:inherit;text-decoration:none;display:block}
  footer button[data-native]{color:#b3b3b3;background:none;border:0;height:20px;width:24px;padding:0}
  .native-center,.native-right{position:absolute;display:flex;gap:8px;align-items:center}
  .native-center{left:calc(100vw - 370px);bottom:8px} .native-right{right:8px;top:0}
  .native-center span{display:block;width:32px;height:20px;line-height:20px}
  .native-center input{width:90px;height:16px} footer input{margin:0;display:block} .native-right input{width:75px;height:16px}
</style>${shellOpen}<div class="app-name">Spotify · Genre discovery QA</div>${shellMain}<footer data-testid="now-playing-bar">
<div class="scene"><div class="main-nowPlayingWidget-trackInfo"><div><a href="/track/fixture">All I Need (feat. Beth Hirsch)</a></div><div><a href="/artist/fixture">Air</a></div></div></div>
<div class="native-center"><span data-testid="playback-position">0:12</span><button data-native="shuffle">⇄</button><button data-native="previous">◀</button><button data-native="play">▶</button><button data-native="next">▶|</button><button data-native="repeat">↻</button><input type="range" data-testid="playback-progressbar" data-native="seek" aria-label="Progress"><span data-native="duration">3:36</span></div>
<div class="native-right"><button data-native="like">♡</button><button data-native="queue">☰</button><button data-native="mute">◖</button><input type="range" data-native="volume" aria-label="Volume"></div>
</footer>${shellClose}<script>(${installFixture.toString()})(${JSON.stringify(mode)},${JSON.stringify(labels)},${JSON.stringify(lists)},${JSON.stringify(genre).replaceAll("<", "\\u003c")});(${installFamily.toString()})(${JSON.stringify(mode)});</script><script src="/dist.js"></script>`;

const site = createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/dist.js") return res.writeHead(200, { "Content-Type": "text/javascript" }).end(dist);
  if (url.pathname === "/") return res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page);
  res.writeHead(404).end();
});
site.listen(0, "127.0.0.1");
await once(site, "listening");
const base = `http://127.0.0.1:${site.address().port}`;

const profile = await mkdtemp(join(scratchRoot, "live-e2e-chrome-"));
const chrome = spawn(process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  "--headless=new", "--mute-audio", "--no-first-run", "--no-default-browser-check", "--disable-background-networking",
  "--remote-debugging-port=0", "--proxy-server=http://127.0.0.1:1", `--user-data-dir=${profile}`, "about:blank",
], { stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, TMPDIR: scratchRoot } });
const exit = once(chrome, "exit");
let diagnostics = "";
chrome.stderr.on("data", (chunk) => { diagnostics += chunk; });

let ws;
let seq = 0;
const pending = new Map();
function send(method, params = {}) {
  return new Promise((resolve_, reject) => {
    const key = ++seq;
    const timer = setTimeout(() => { pending.delete(key); reject(Error(`CDP timeout: ${method}`)); }, 10000);
    pending.set(key, { resolve: resolve_, reject, timer });
    ws.send(JSON.stringify({ id: key, method, params }));
  });
}
const poll = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { const value = await fn(); if (value) return value; await delay(25); }
  throw Error("Condition timed out");
};
const evaluateJs = async (expression) => {
  const value = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  assert.ok(!value.exceptionDetails, JSON.stringify(value.exceptionDetails));
  return value.result.value;
};

const extract = () => `(() => {
  const s = document.querySelector('.wtg-shelf');
  const chip = document.querySelector('.main-trackInfo-genres .genre-tag');
  const toggle = s?.querySelector('.wtg-shelf-toggle');
  const buttons = [...(s?.querySelectorAll('.wtg-shelf-acts .wtg-shelf-btn, .wtg-shelf-open .wtg-shelf-btn') ?? [])];
  return {
    state: s?.dataset.state ?? null,
    toggle: toggle ? { label: toggle.getAttribute('aria-label'), expanded: toggle.getAttribute('aria-expanded') === 'true' } : null,
    genreChip: chip ? { name: chip.textContent.trim(), help: chip.title ?? null } : null,
    actionLabels: buttons.map(b => b.title || b.textContent.trim()).filter(Boolean),
    rows: s?.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row, .wtg-shelf-nl .wtg-shelf-row').length ?? 0,
    descriptions: [s?.querySelector('.wtg-shelf-desc')?.textContent].filter(Boolean).map(t => t.trim()),
    genres: [...(s?.querySelectorAll('.wtg-shelf-g-name') ?? [])].map(e => e.textContent.trim()),
    title: s?.querySelector('.wtg-shelf-title')?.textContent?.trim() ?? null,
    src: s?.querySelector('.wtg-shelf-src')?.textContent?.trim() ?? null,
  };
})()`;

/** DOM alanları → core.mjs'in AX gözlemiyle aynı şema. */
function toObservation(dom) {
  const actions = { radio: null, neighbors: null, explore: null };
  for (const label of dom.actionLabels) {
    const name = norm(label);
    for (const [kind, pattern] of Object.entries(ACTION_PATTERNS)) {
      if (!actions[kind] && pattern.test(name)) actions[kind] = label;
    }
  }
  return {
    source: "dom",
    scenario: dom.state,
    toggle: dom.toggle,
    genreChip: dom.genreChip,
    actions,
    neighborRows: dom.rows,
    neighborSource: "dom",
    descriptions: dom.descriptions,
    genres: dom.genres,
    actionLabels: dom.actionLabels,
    nodes: dom.actionLabels.length + dom.genres.length + dom.rows + (dom.toggle ? 1 : 0),
    title: dom.title,
    src: dom.src,
  };
}

const results = [];
const observations = [];
try {
  const port = await poll(async () => (await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => ""))?.split("\n")[0]);
  const [target] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  ws.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    const callback = pending.get(message.id);
    if (!callback) return;
    clearTimeout(callback.timer); pending.delete(message.id);
    if (message.error) callback.reject(Error(message.error.message)); else callback.resolve(message.result);
  });
  await new Promise((res, rej) => { ws.addEventListener("open", res, { once: true }); ws.addEventListener("error", rej, { once: true }); });
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  for (const scenario of ["open", "deep"]) {
    await send("Page.navigate", { url: `${base}/?mode=${mode}&genre=${encodeURIComponent(genre)}` });
    await poll(() => evaluateJs("document.querySelector('.main-trackInfo-genres .genre-tag')?.textContent.length > 0"));
    await evaluateJs(`localStorage.setItem('wtg:shelf-state', ${JSON.stringify(scenario)}); localStorage.setItem('wtg:shelf-pin','0')`);
    await send("Page.navigate", { url: `${base}/?mode=${mode}&genre=${encodeURIComponent(genre)}` });
    // Gerçek satırlar gelene kadar bekle: iskelet satırları (.wtg-shelf-sk) sayılmaz
    // ve panelde aria-busy kalmamalı; aksi halde "Komşular yükleniyor…" yakalanır.
    await poll(() =>
      evaluateJs(`(() => {
        const s = document.querySelector('.wtg-shelf');
        if (s?.dataset.state !== ${JSON.stringify(scenario)}) return false;
        const body = s.querySelector(${JSON.stringify(scenario)} === 'open' ? '.wtg-shelf-nbrs' : '.wtg-shelf-nl');
        if (!body || body.hasAttribute('aria-busy')) return false;
        const rows = body.querySelectorAll('.wtg-shelf-row:not(.wtg-shelf-sk)').length;
        if (rows === 0) return false;
        // Açık panelde komşu girişi ancak satırlar gelince etkinleşir.
        if (${JSON.stringify(scenario)} !== 'open') return true;
        const near = [...s.querySelectorAll('.wtg-shelf-acts .wtg-shelf-btn')].at(1);
        return Boolean(near) && near.getAttribute('aria-disabled') !== 'true';
      })()`).catch(() => false),
    15000);
    await delay(300);

    const dom = await evaluateJs(extract());
    const obs = toObservation(dom);
    const shot = await send("Page.captureScreenshot", { format: "png" });
    const bytes = Buffer.from(shot.data, "base64");
    const framePath = join(outDir, `${scenario}.png`);
    await writeFile(framePath, bytes);
    const frame = { path: framePath, exists: true, sha256: createHash("sha256").update(bytes).digest("hex"), ...pngInfo(bytes) };
    const checks = evaluate(obs, { expect: { scenario }, frame, source: "dom" });
    const rendered = renderResult({ runDir: `headless:${scenario}`, source: "dom", obs: { ...obs, source: "dom" }, checks, frame, expect: { scenario }, extra: { distSha256 } });
    await writeFile(join(outDir, `result-${scenario}.md`), rendered.markdown);
    results.push({ scenario, ...rendered, checks, frame, dom });
    observations.push({ scenario, observation: obs, dom });
  }
} catch (error) {
  // Zaman aşımında nedeni yaz: hangi durumda, kaç (iskelet) satır, komşu düğmesi ne diyor.
  const diagnosis = await evaluateJs(`(() => ({
    state: document.querySelector('.wtg-shelf')?.dataset.state ?? null,
    rows: document.querySelectorAll('.wtg-shelf-row').length,
    skeleton: document.querySelectorAll('.wtg-shelf-sk').length,
    near: document.querySelectorAll('.wtg-shelf-acts .wtg-shelf-btn')[1]?.title ?? null,
    busy: document.querySelector('.wtg-shelf [aria-busy]') !== null,
    familyCalls: (window.qa?.familyCalls ?? []).slice(-8),
    errors: (window.qa?.errors ?? []).slice(0, 5),
  }))()`).catch(() => null);
  console.error(`teşhis: ${JSON.stringify(diagnosis)}`);
  console.error(diagnostics.split("\n").filter((line) => !/CVDisplayLink|allocator|DevTools listening/.test(line)).slice(0, 6).join("\n"));
  throw error;
} finally {
  await send("Browser.close").catch(() => {});
  ws?.close();
  await Promise.race([exit, delay(2500)]);
  site.close();
  await rm(profile, { recursive: true, force: true });
}

const overall = verdict(results.flatMap((item) => item.checks));
const summary = [
  `# Başsız E2E — ${mode} / ${genre}`,
  "",
  `- **Genel: ${overall}**`,
  `- dist: \`${distPath}\` (sha256 ${distSha256.slice(0, 16)}, ${Math.round(dist.length / 1024)} KB)`,
  `- Chromium: --headless=new --mute-audio, harici ağ kapalı (proxy 127.0.0.1:1), görünür pencere yok`,
  `- Senaryolar: ${results.map((item) => `${item.scenario}=${item.overall}`).join(", ")}`,
  "",
  ...results.map((item) => [item.markdown, ""].join("\n")),
].join("\n");
await writeFile(join(outDir, "result.md"), summary);
await writeFile(
  join(outDir, "observations.json"),
  `${JSON.stringify({ dist: distPath, distSha256, mode, genre, generatedAt: new Date().toISOString(), scenarios: observations }, null, 2)}\n`,
);
await writeFile(
  join(outDir, "result.json"),
  `${JSON.stringify({ dist: distPath, distSha256, mode, genre, verdict: overall, scenarios: results.map(({ scenario, checks, frame }) => ({ scenario, verdict: verdict(checks), frame: frame.path, checks })) }, null, 2)}\n`,
);
console.log(`headless ${mode}/${genre}: ${overall} — ${results.map((item) => `${item.scenario}=${item.overall}`).join(", ")} → ${join(outDir, "result.md")}`);
for (const item of results.flatMap((result) => result.checks.filter((c) => c.status !== "PASS").map((c) => ({ scenario: result.scenario, ...c })))) {
  console.log(`  ${item.status} ${item.scenario}/${item.id}: ${item.detail}`);
}
process.exit(EXIT[overall]);
