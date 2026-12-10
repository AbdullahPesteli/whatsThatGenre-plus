/**
 * 2.96 — the lock test as a real DOM test (hakem #2).
 *
 * The 2.95 test read `app.tsx` with a regex: it inspected the *source* of the
 * sibling branch, so a mutant that keeps that branch and puts the old
 * `paint(saved)` path in front of it stayed green while the screen drew
 * «Ambient». This harness runs the built extension in headless Chromium with
 * the network blocked, seeds the store with exactly the live cold shape (the
 * track cache and the artist store say «Ambient / Apple Music», no decision
 * record) and records EVERY frame of the row with a MutationObserver — an
 * intermediate frame may not draw «Ambient» either, not just the final one.
 *
 *   WTG_DOM_DIST=dist/whatsThatGenre-plus.js node qa/genre-296/dom-harness.mjs
 *
 * Prints one JSON line: { frames: [...], final: {tags,text}, banned: [...] }.
 * Exit 0 = no frame drew a one-provider name; exit 1 = a frame did.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";

const distPath = resolve(
  process.env.WTG_DOM_DIST ?? "dist/whatsThatGenre-plus.js",
);
const dist = await readFile(distPath, "utf8");

const ARTIST_ID = "A".repeat(22);
const TRACK_ID = "B".repeat(22);
const TITLE = "Moving On";
const ARTIST = "Roosevelt";
/** The one name the row must never draw: iTunes' lone answer for this track. */
const BANNED = /ambient/i;

const seed = `
(() => {
  const now = Date.now();
  const solo = { genres: ["Ambient"], source: "Apple Music", confidence: 0.95 };
  // The live cold shape: yesterday's single-provider record, no decision.
  localStorage.setItem(
    "wtg:genre-cache:v1",
    JSON.stringify({ ["hermesGenre:roosevelt|moving on"]: { ...solo, cachedAt: now } })
  );
  localStorage.setItem(
    "wtg:artist-genres:v1",
    JSON.stringify({
      ["${ARTIST_ID}"]: {
        ["spotify:track:${TRACK_ID}"]: { at: now, result: solo },
      },
    })
  );
  localStorage.removeItem("whatsthatgenre:manual");
})();
`;

/**
 * Spotify's shell: the legacy track-info host with a track/artist link pair,
 * plus the smallest Spicetify surface the extension boots on. `showNotification`
 * is awaited by `main()`, the player carries the seed track, nothing else is
 * called before the row has drawn.
 */
const platform = `
(() => {
  // Every frame of the row, wherever it stands: the extension's row
  // (.main-trackInfo-genres) is mounted into the document only while it has
  // tags, so a frame that draws one provider's name is read from the document,
  // not from the host.
  const frame = () => {
    const row =
      document.querySelector(".main-trackInfo-genres") ??
      document.querySelector(".main-nowPlayingWidget-trackInfo");
    if (!row) return;
    const state = {
      at: Math.round(performance.now()),
      mounted: Boolean(row.closest("body")),
      tags: [...document.querySelectorAll(".genre-tag")].map(
        (el) => el.textContent,
      ),
      badge: document.querySelector(".genre-source-badge")?.textContent ?? null,
      text: (row.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 300),
    };
    const last = window.__frames[window.__frames.length - 1];
    if (
      last &&
      last.mounted === state.mounted &&
      last.text === state.text &&
      last.tags.join("|") === state.tags.join("|") &&
      last.badge === state.badge
    )
      return;
    window.__frames.push(state);
  };
  window.__frames = [];
  window.__frame = frame;
  window.__errors = [];
  addEventListener("error", (event) =>
    window.__errors.push(String(event.message)),
  );
  addEventListener("unhandledrejection", (event) =>
    window.__errors.push(String(event.reason)),
  );
  new MutationObserver(frame).observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  });
  // A render that is added and removed inside one task is still seen by the
  // interval, which samples the document ~20x a second.
  setInterval(frame, 50);
  frame();
  const listeners = new Map();
  window.Spicetify = {
    React: {},
    ReactDOM: {},
    Locale: { getLocale: () => "tr", getUrlLocale: () => "tr" },
    Player: {
      data: {
        item: {
          uri: "spotify:track:${TRACK_ID}",
          name: ${JSON.stringify(TITLE)},
          artists: [{ name: ${JSON.stringify(ARTIST)}, uri: "spotify:artist:${ARTIST_ID}" }],
          album: { name: "Roosevelt", uri: "spotify:album:${"C".repeat(22)}" },
          duration: { milliseconds: 219000 },
          metadata: {},
        },
      },
      addEventListener: (event, callback) => {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event).add(callback);
      },
      removeEventListener: (event, callback) => listeners.get(event)?.delete(callback),
    },
    PopupModal: { display() {}, hide() {} },
    showNotification() {},
    GraphQL: { Definitions: {}, Request: async () => ({}) },
    Platform: { History: { push() {} } },
  };
})();
`;

const page = `<!doctype html><meta charset="utf-8"><style>
  body { margin: 0; background: #191919; color: #fff; font: 14px system-ui, sans-serif;
    --spice-text: #fff; --spice-main: #191919; --spice-highlight: #292929; --spice-button: #1ed760 }
  .main-nowPlayingWidget-trackInfo { width: 420px; padding: 12px }
  .genre-tag { cursor: pointer }
</style>
<div class="Root__top-container">
  <div class="main-nowPlayingWidget-trackInfo">
    <div><a href="/track/fixture">${TITLE}</a></div>
    <div><a href="/artist/fixture">${ARTIST}</a></div>
  </div>
</div>
<script>${seed}</script>
<script>${platform}</script>
<script src="/dist.js"></script>
`;

const scratch = resolve(".scratch");
await mkdir(scratch, { recursive: true });
const dir = await mkdtemp(join(scratch, "wtg296-dom-"));
const server = createServer((req, res) => {
  if (req.url?.startsWith("/dist.js"))
    return res.writeHead(200, { "Content-Type": "text/javascript" }).end(dist);
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page);
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const base = `http://127.0.0.1:${server.address().port}`;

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
    ...(process.env.CI ? ["--no-sandbox"] : []),
    `--user-data-dir=${dir}`,
    "about:blank",
  ],
  {
    stdio: ["ignore", "ignore", "pipe"],
    env: { ...process.env, TMPDIR: scratch },
  },
);
let diagnostics = "";
chrome.stderr.on("data", (chunk) => {
  diagnostics += chunk;
});

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const poll = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = await fn();
    if (value) return value;
    await delay(25);
  }
  return undefined;
};

let ws;
let seq = 0;
/** The row's lookup is over when the wire has been quiet for a moment. */
let requestCount = 0;
let lastRequestAt = Date.now();
const pending = new Map();
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(Error(`CDP timeout: ${method}`));
    }, 45000);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => {
  const value = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (value.exceptionDetails)
    throw Error(JSON.stringify(value.exceptionDetails.exception?.description));
  return value.result.value;
};

let result;
try {
  const port = await poll(
    async () =>
      (
        await readFile(join(dir, "DevToolsActivePort"), "utf8").catch(() => "")
      )?.split("\n")[0],
    30000,
  );
  if (!port) throw Error(`chrome never opened a debug port:\n${diagnostics}`);
  const [pageTarget] = await (
    await fetch(`http://127.0.0.1:${port}/json/list`)
  ).json();
  ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  ws.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === "Fetch.requestPaused") {
      requestCount += 1;
      lastRequestAt = Date.now();
      // Only the harness's own page and script; every provider is blocked, so
      // the row has exactly the stored record and nothing else to draw.
      const { requestId, request } = message.params;
      void (
        request.url.startsWith(base)
          ? send("Fetch.continueRequest", { requestId })
          : send("Fetch.failRequest", {
              requestId,
              errorReason: "BlockedByClient",
            })
      ).catch(() => undefined);
      return;
    }
    const callback = pending.get(message.id);
    if (!callback) return;
    clearTimeout(callback.timer);
    pending.delete(message.id);
    if (message.error) callback.reject(Error(message.error.message));
    else callback.resolve(message.result);
  });
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1000,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send("Page.navigate", { url: `${base}/` });
  // The lookup is over when at least one provider request really went out and
  // the wire has been quiet since; the product's own empty state (the row
  // cleared, nothing drawn) is then final.
  const settled = await poll(
    () => requestCount >= 3 && Date.now() - lastRequestAt > 1200,
    30000,
  );
  if (!settled)
    throw Error(
      `the lookup never finished (requests ${requestCount}, ` +
        `last ${Date.now() - lastRequestAt} ms ago)`,
    );
  // A last sampling window for a late repaint (the row's own timers).
  await delay(800);
  result = await evaluate(`(() => {
    window.__frame();
    const row = document.querySelector(".main-nowPlayingWidget-trackInfo");
    const frames = window.__frames.map((frame) => ({
      ...frame,
      frameText: [frame.text, ...frame.tags, frame.badge ?? ""].join(" | "),
    }));
    return {
      frames,
      final: {
        tags: [...row.querySelectorAll(".genre-tag")].map((el) => el.textContent),
        text: (row.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 300),
      },
      errors: window.__errors ?? [],
      mounted: Boolean(document.querySelector(".main-trackInfo-genres")),
      shelfClass: document.querySelector(".main-trackInfo-genres")?.parentElement?.className ?? null,
      html: (document.querySelector(".Root__top-container")?.innerHTML ?? "").slice(0, 800),
    };
  })()`);
} finally {
  try {
    ws?.close();
  } catch {}
  chrome.kill("SIGKILL");
  server.close();
  await rm(dir, { recursive: true, force: true }).catch(() => undefined);
}

const drawn = result.frames.filter((frame) => BANNED.test(frame.frameText));
const out = {
  dist: distPath,
  frameCount: result.frames.length,
  frames: result.frames,
  final: result.final,
  mounted: result.mounted,
  shelfClass: result.shelfClass,
  errors: result.errors,
  html: result.html,
  banned: drawn.map((frame) => ({ at: frame.at, text: frame.frameText })),
};
console.log(JSON.stringify(out));
if (drawn.length) {
  console.error(
    `a frame drew a one-provider name (${drawn.length} of ${result.frames.length}):\n` +
      drawn.map((frame) => `  ${frame.at} ms: ${frame.frameText}`).join("\n"),
  );
  process.exit(1);
}
