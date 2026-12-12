import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { buildSync } from "esbuild";

const run = promisify(execFile);

/** Measure the built shelf in headless Chromium (qa/shelf-255.mjs). */
export async function verifyShelf({ cases, quality = "" } = {}) {
  const scratch = resolve(".scratch");
  await mkdir(scratch, { recursive: true });
  const out = await mkdtemp(`${scratch}/shelf-`);
  try {
    await run(process.execPath, ["qa/discovery-headless.mjs", out], {
      timeout: 110_000,
      env: {
        ...process.env,
        WTG_QA_SHELF: "1",
        WTG_QA_FLYOUT: "1",
        WTG_QA_SHELF_CASES: cases,
        WTG_QA_SHELF_WRITE: "",
        WTG_QA_VISIBILITY: quality,
      },
    });
    return quality.split(",");
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}

export async function loadShelf() {
  const { outputFiles } = buildSync({
    entryPoints: [new URL("../shelf.ts", import.meta.url).pathname],
    bundle: true,
    format: "esm",
    write: false,
  });
  return import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].text).toString("base64")
  );
}

// Host primitives only; every shelf decision under test is production code.
class Node extends EventTarget {
  children = [];
  parentElement = null;
  dataset = {};
  attrs = new Map();
  className = "";
  tabIndex = -1;
  #text = "";
  constructor(tag) {
    super();
    this.tagName = tag;
  }
  get textContent() {
    return this.#text + this.children.map((el) => el.textContent).join("");
  }
  set textContent(text) {
    this.replaceChildren();
    this.#text = String(text);
  }
  set innerHTML(html) {
    this.replaceChildren();
    this.markup = html;
  }
  append(...items) {
    for (const item of items) this.insertBefore(item, null);
  }
  insertBefore(el, before) {
    el.remove();
    const at = before ? this.children.indexOf(before) : this.children.length;
    this.children.splice(at, 0, el);
    el.parentElement = this;
    return el;
  }
  remove() {
    const parent = this.parentElement;
    if (!parent) return;
    parent.children.splice(parent.children.indexOf(this), 1);
    this.parentElement = null;
  }
  replaceChildren(...items) {
    for (const child of [...this.children]) child.remove();
    this.#text = "";
    this.append(...items);
  }
  setAttribute(name, value) {
    this.attrs.set(name, String(value));
  }
  hasAttribute(name) {
    return this.attrs.has(name);
  }
  getAttribute(name) {
    return this.attrs.get(name) ?? null;
  }
  has(css) {
    return this.className.split(/\s+/).includes(css);
  }
  *descendants() {
    for (const child of this.children) {
      yield child;
      yield* child.descendants();
    }
  }
  all(css) {
    return [...this.descendants()].filter((el) => el.has(css));
  }
  find(css) {
    return this.all(css)[0];
  }
  querySelector(selector) {
    // Class, tag and `[attr]` / `[attr=value]` selectors, comma lists, the
    // shapes the product asks a document for.
    const matches = (el, part) => {
      if (part.startsWith(".")) return el.has(part.slice(1));
      const attr = /^\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]$/.exec(part);
      if (attr) {
        const value = el.getAttribute(attr[1]);
        return attr[2] === undefined ? value !== null : value === attr[2];
      }
      return el.tagName === part;
    };
    const parts = selector.split(",").map((part) => part.trim());
    for (const el of this.descendants())
      if (parts.some((part) => matches(el, part))) return el;
    return null;
  }
  get nextElementSibling() {
    const siblings = this.parentElement?.children ?? [];
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }
  contains(el) {
    return el === this || [...this.descendants()].includes(el);
  }
  get isConnected() {
    return document.body.contains(this);
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, bottom: 24, width: 24, height: 24 };
  }
  style = {};
  removeAttribute(name) {
    this.attrs.delete(name);
  }
  focus() {
    document.activeElement = this;
  }
  click() {
    this.dispatchEvent(new Event("click"));
  }
  press(key) {
    const event = Object.assign(
      new Event("keydown", { bubbles: true, cancelable: true }),
      { key },
    );
    // EventTarget has no tree; deliver to the ancestors the product listens on.
    for (let node = this; node; node = node.parentElement)
      node.dispatchEvent(event);
    // 2.82: the one document-level listener (the layer stack) hears every
    // press too, wherever the focus sat.
    globalThis.document?.dispatchEvent?.(event);
    return event;
  }
}

/** Install a minimal document with (or without) Spotify's shell grid. */
export function shelfDom(t, { shell = true, saved = {} } = {}) {
  const store = new Map(Object.entries(saved));
  const storage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
  };
  const body = new Node("body");
  const host = new Node("div");
  host.className = "Root__top-container";
  const nav = new Node("div");
  nav.className = "Root__globalNav";
  const main = new Node("div");
  main.className = "Root__main-view";
  host.append(nav, main);
  if (shell) body.append(host);
  const observers = [];
  const resizers = [];
  const listeners = new Map();
  // 2.82: the layer stack and the shelf's own dismissal hang their one listener
  // on the document, not on the shelf, so the stub keeps document listeners
  // apart from the window's and records whether each asked for capture.
  const docked = new Map();
  const capture = new Map();
  const docListen = (type, fn, options = false) => {
    const capturePhase =
      typeof options === "boolean" ? options : Boolean(options.capture);
    if (!docked.has(type)) docked.set(type, new Map());
    docked.get(type).set(fn, capturePhase);
    options.signal?.addEventListener("abort", () => docUnlisten(type, fn));
  };
  const docUnlisten = (type, fn) => docked.get(type)?.delete(fn);
  const globals = {
    document: {
      body,
      activeElement: null,
      createElement: (tag) => new Node(tag),
      querySelector: (selector) => body.querySelector(selector),
      listeners: docked,
      capture,
      addEventListener: docListen,
      removeEventListener: docUnlisten,
      dispatchEvent: (event) => {
        const heard = docked.get(event.type) ?? new Map();
        // Capture first, then the bubble-phase listeners — the order a real
        // document gives the page.
        const ordered = [...heard].sort((a, b) => Number(b[1]) - Number(a[1]));
        for (const [fn] of ordered) fn(event);
        return true;
      },
    },
    window: {
      innerWidth: 1280,
      innerHeight: 900,
      addEventListener: listeners.set.bind(listeners),
      removeEventListener: listeners.delete.bind(listeners),
    },
    MutationObserver: class {
      constructor(callback) {
        this.callback = callback;
        this.active = false;
        observers.push(this);
      }
      observe() {
        this.active = true;
      }
      disconnect() {
        this.active = false;
      }
    },
    // The overlay watches its anchors (bar, main view, library rail); the stub
    // records which nodes it was pointed at, so a test can assert the set.
    ResizeObserver: class {
      constructor(callback) {
        this.callback = callback;
        this.targets = new Set();
        this.active = false;
        resizers.push(this);
      }
      observe(target) {
        this.targets.add(target);
        this.active = true;
      }
      unobserve(target) {
        this.targets.delete(target);
      }
      disconnect() {
        this.targets.clear();
        this.active = false;
      }
    },
  };
  const previous = {};
  for (const [key, value] of Object.entries(globals)) {
    previous[key] = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const closing = [];
  t.after(() => {
    // Product teardown still needs the stubbed globals.
    for (const close of closing) close();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  return {
    store,
    storage,
    body,
    host,
    nav,
    main,
    observers,
    resizers,
    listeners,
    closing,
    mutate: (target) =>
      observers
        .filter((o) => o.active)
        .forEach((o) => o.callback([{ target }])),
  };
}

export const flush = () => new Promise(setImmediate);

/** A model with only the fields a caller supplies; nothing is defaulted in. */
export function shelfModel(track, genres, extra = {}) {
  const explored = [];
  return {
    explored,
    lang: "tr",
    track,
    cover: (image, fallback, css) =>
      Object.assign(new Node("div"), { className: css, image, fallback }),
    genres: genres.map((entry) => {
      const genre = typeof entry === "string" ? { name: entry } : entry;
      return {
        label: genre.name,
        explore: () => explored.push(genre.name),
        ...genre,
      };
    }),
    ...extra,
  };
}

export const tracks = (count) =>
  Array.from({ length: count }, (_, i) => ({
    uri: `spotify:track:${String(i + 1).padStart(22, "0")}`,
    name: `Neighbor ${i + 1}`,
    artist: `Artist ${i + 1}`,
    duration: 185_000 + i * 1000,
  }));
