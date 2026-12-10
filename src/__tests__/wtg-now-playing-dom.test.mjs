import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

// Exercise the real rendering and event handlers, without starting the player.
const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(new URL("../../", import.meta.url)),
  entryPoints: ["src/app.tsx"],
  plugins: [
    {
      name: "expose-render-entry",
      setup(builder) {
        builder.onLoad({ filter: /\/src\/app\.tsx$/ }, async ({ path }) => ({
          loader: "tsx",
          contents:
            (await readFile(path, "utf8")) +
            "\nexport { renderGenres, injectGenres, mountShelf };",
        }));
      },
    },
  ],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  loader: { ".scss": "text" },
});
const { renderGenres, injectGenres, mountShelf } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const rect = (left, top, width, height) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});
// A warm record must sit at the reader's current cache revision, or
// `savedGenreInfo` deletes it and the card re-fetches. The product keeps the
// number private, so read the one expression that states it: a future bump then
// fails here with its own message instead of as twelve "no description" reds.
const GENRE_INFO_SOURCE = await readFile(
  new URL("../sources/genre-info.ts", import.meta.url),
  "utf8",
);
const REVISIONS =
  /const cacheRevision = \(lang: Lang\) => \(lang === "tr" \? (\d+) : (\d+)\)/.exec(
    GENRE_INFO_SOURCE,
  );
assert.ok(
  REVISIONS,
  'genre-info.ts states cacheRevision as `lang === "tr" ? N : M`',
);
const cacheRevision = (lang) =>
  Number(lang === "tr" ? REVISIONS[1] : REVISIONS[2]);

// Only host/DOM primitives are stubbed; layout decisions and event registration
// are the production code. Element measurements are deterministic inputs.
class Element extends EventTarget {
  children = [];
  parentElement = null;
  dataset = {};
  attrs = new Map();
  className = "";
  style = { setProperty() {}, removeProperty() {} };
  classList = { toggle() {} };
  #text = "";
  constructor(tagName) {
    super();
    this.tagName = tagName;
  }
  get textContent() {
    return this.#text + this.children.map((el) => el.textContent).join("");
  }
  set textContent(text) {
    this.replaceChildren();
    this.#text = String(text);
  }
  set innerHTML(html) {
    // Represent tag markup separately from literal text (no script execution).
    this.textContent = html.replace(/<[^>]*>/g, "");
    for (const match of html.matchAll(/<([a-z][\w-]*)\b[^>]*>/gi)) {
      this.appendChild(new Element(match[1].toLowerCase()));
    }
  }
  append(...items) {
    for (const item of items) {
      if (typeof item === "string") {
        const text = new Element("#text");
        text.textContent = item;
        this.appendChild(text);
      } else this.appendChild(item);
    }
  }
  appendChild(el) {
    return this.insertBefore(el, null);
  }
  prepend(el) {
    this.insertBefore(el, this.children[0] ?? null);
  }
  insertBefore(el, before) {
    el.remove();
    const index = before ? this.children.indexOf(before) : this.children.length;
    assert.notEqual(index, -1);
    this.children.splice(index, 0, el);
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
  hasChildNodes() {
    return this.#text.length > 0 || this.children.length > 0;
  }
  hasAttribute(name) {
    return this.attrs.has(name);
  }
  toggleAttribute(name, force) {
    const add = force ?? !this.hasAttribute(name);
    if (add) this.setAttribute(name, "");
    else this.removeAttribute(name);
    return add;
  }
  getAttribute(name) {
    return this.attrs.get(name) ?? null;
  }
  removeAttribute(name) {
    this.attrs.delete(name);
  }
  matches(selector) {
    return selector.startsWith(".")
      ? this.className.split(/\s+/).includes(selector.slice(1))
      : selector === "*" || selector === this.tagName;
  }
  closest(selector) {
    return this.matches(selector)
      ? this
      : (this.parentElement?.closest(selector) ?? null);
  }
  *descendants() {
    for (const child of this.children) {
      yield child;
      yield* child.descendants();
    }
  }
  querySelectorAll(selector) {
    return [...this.descendants()].filter((el) => el.matches(selector));
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  contains(el) {
    return el === this || [...this.descendants()].includes(el);
  }
  get childElementCount() {
    return this.children.length;
  }
  get lastElementChild() {
    return this.children.at(-1);
  }
  get isConnected() {
    return document.body.contains(this);
  }
  getBoundingClientRect() {
    if (this.matches(".genre-tag")) return rect(0, 0, 60, 16);
    return this.bounds ?? rect(0, 0, 0, 0);
  }
  get clientWidth() {
    return parseFloat(this.style.width) || this.getBoundingClientRect().width;
  }
  get offsetHeight() {
    return this.getBoundingClientRect().height;
  }
  get scrollWidth() {
    return this.clientWidth;
  }
  focus() {
    document.activeElement = this;
  }
  fire(type, fields) {
    const event = Object.assign(new Event(type, { cancelable: true }), fields);
    this.dispatchEvent(event);
    return event;
  }
  click() {
    this.fire("click");
  }
}

const CHIP = ".genre-more-chip";
const LIST = ".genre-more-popover";
const LINE = ".wtg-info-oneliner";
const ordinary = [
  "Downtempo",
  "Electro",
  "Ambient",
  "Acid",
  "Synth-pop",
  "Dance-pop",
];
const downtempo =
  "Dusuk tempolu, rahatlatici ve dans pistinden uzak elektronik tur";

async function setup({
  lang = "tr",
  genres = ordinary,
  width = 172,
  chipTop = 690,
  chipLeft = 150,
} = {}) {
  const body = new Element("body");
  const host = new Element("div");
  host.className = "main-nowPlayingWidget-trackInfo";
  host.bounds = rect(90, 640, width, 40);
  body.appendChild(host);
  const modal = new Element("div");
  body.appendChild(modal);
  const createElement = (tag) => {
    const el = new Element(tag);
    if (tag === "a") el.bounds = rect(0, 0, 60, 16);
    if (tag === "span") el.bounds = rect(0, 0, 34, 12);
    if (tag === "button") el.bounds = rect(chipLeft, chipTop, 24, 16);
    if (tag === "div") el.bounds = rect(0, 0, 130, 114);
    return el;
  };
  const store = new Map();
  const localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  };
  // Warm card metadata so tests are independent of source throttling and timers.
  const queries = [];
  for (const genre of genres) {
    localStorage.setItem(
      `wtg:genre:v1:${lang}:${genre.toLowerCase()}`,
      JSON.stringify({
        // The warm record must sit at the reader's current cache revision, or
        // `savedGenreInfo` deletes it and the card re-fetches (2.62, 2.72 and
        // 2.81 each raised it). Read the pair from the source so a future bump
        // fails this line loudly instead of silently turning every note test
        // into "no description".
        revision: cacheRevision(lang),
        until: Date.now() + 60_000,
        value: {
          lang,
          definitionLang: lang,
          artists: [],
          related: [],
          attribution: [],
          description: "Fixture description.",
        },
      }),
    );
  }
  globalThis.document = Object.assign(new Element("document"), {
    body,
    createElement,
  });
  document.appendChild(body);
  globalThis.window = Object.assign(new Element("window"), {
    innerWidth: 1000,
    innerHeight: 720,
    localStorage,
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: localStorage,
  });
  globalThis.getComputedStyle = () => ({
    position: "relative",
    overflow: "visible",
  });
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.requestAnimationFrame = () => 0; // mount already ran the first layout
  globalThis.fetch = async (url) => {
    queries.push(String(url));
    return new Response(null, { status: 404 });
  };
  globalThis.Spicetify = {
    Locale: { getLocale: () => lang },
    CosmosAsync: {
      get: async (url) => {
        queries.push(url);
        return { artists: { items: [] } };
      },
    },
    PopupModal: {
      display: ({ title, content }) => {
        modal.title = title;
        modal.replaceChildren(content);
      },
    },
  };
  // The production shelf owns the chip row (2.55).
  const row = mountShelf().row;
  row.bounds = rect(90, 684, width, 16);
  await renderGenres(row, genres, "Discogs");
  return { row, modal, queries };
}

const tags = (row) => row.querySelectorAll(".genre-tag");
// 2.55: a chip opens the shelf on that genre; "Keşfet" opens its card.
function explore(row, tag) {
  tag.click();
  const shelf = row.closest(".wtg-shelf");
  assert.equal(shelf.dataset.state, "open");
  assert.equal(
    shelf.querySelector(".wtg-shelf-title").textContent,
    tag.textContent,
  );
  shelf.querySelector(".wtg-shelf-card").click();
}
function open(row) {
  const chip = row.querySelector(CHIP);
  assert.ok(chip, "overflow renders the +N button");
  chip.click();
  const list = document.querySelector(LIST);
  assert.ok(list, "clicking +N opens the popover");
  return { chip, list, items: list.querySelectorAll("button") };
}
async function cardReady(modal) {
  // Click handlers start async work but do not return the promise to the DOM.
  for (let i = 0; i < 5 && !modal.querySelector(".wtg-info-description"); i++) {
    await new Promise(setImmediate);
  }
  const card = modal.querySelector(".wtg-info-card");
  assert.ok(
    card?.querySelector(".wtg-info-description"),
    "click renders the card, not only a loading modal",
  );
  return card;
}

test("172 px row: +N matches actual hidden tags and popover rows in order", async () => {
  const { row } = await setup();
  assert.equal(tags(row).length, 6);
  const hidden = tags(row).filter((tag) => tag.hidden);
  // 2.59: the capsule carries one genre pill; the +N counter lists the rest.
  assert.equal(hidden.length, 5);
  const { chip, items } = open(row);
  assert.equal(chip.textContent, `+${hidden.length}`);
  assert.equal(chip.getAttribute("aria-expanded"), "true");
  assert.deepEqual(
    items.map((item) => item.textContent),
    hidden.map((tag) => tag.textContent),
  );
  assert.equal(document.activeElement === items[0], true);
});

test("wide capsule: one full genre pill and the rest counted", async () => {
  const { row } = await setup({ width: 640 });
  assert.equal(tags(row).filter((tag) => !tag.hidden).length, 1);
  assert.equal(row.querySelector(CHIP).textContent, "+5");
});

for (const [chipTop, chipLeft, expectedTop, expectedLeft] of [
  [690, 150, 570, 150],
  [250, 955, 272, 862],
]) {
  test(`popover anchors to chip at ${chipLeft},${chipTop} within the viewport`, async () => {
    const { row } = await setup({ chipTop, chipLeft });
    const { list } = open(row);
    assert.equal(list.style.top, `${expectedTop}px`);
    assert.equal(list.style.left, `${expectedLeft}px`);
  });
}

test("selecting a hidden genre closes the list and opens that genre's card", async () => {
  const { row, modal } = await setup();
  const { chip, items } = open(row);
  items[0].click();
  assert.equal(Boolean(document.querySelector(LIST)), false);
  assert.equal(chip.getAttribute("aria-expanded"), "false");
  const shelf = row.closest(".wtg-shelf");
  assert.equal(
    shelf.querySelector(".wtg-shelf-title").textContent,
    items[0].textContent,
  );
  shelf.querySelector(".wtg-shelf-card").click();
  assert.equal(modal.title, items[0].textContent);
  await cardReady(modal);
});

test("pointerdown outside closes the list and resets the chip", async () => {
  const { row } = await setup();
  const { chip } = open(row);
  document.fire("pointerdown");
  assert.equal(Boolean(document.querySelector(LIST)), false);
  assert.equal(chip.getAttribute("aria-expanded"), "false");
});

test("Space opens the list; Escape closes it and restores chip focus", async () => {
  const { row } = await setup();
  const chip = row.querySelector(CHIP);
  assert.ok(chip);
  assert.equal(chip.fire("keydown", { key: " " }).defaultPrevented, true);
  assert.equal(Boolean(document.querySelector(LIST)), true);
  document.fire("keydown", { key: "Escape" });
  assert.equal(Boolean(document.querySelector(LIST)), false);
  assert.equal(chip.getAttribute("aria-expanded"), "false");
  assert.equal(document.activeElement === chip, true);
});

test("hidden label markup is displayed literally, not as a child element", async () => {
  const { row } = await setup({
    genres: [...ordinary.slice(0, 5), "<em>literal</em>"],
  });
  const hidden = tags(row).at(-1);
  assert.equal(hidden.hidden, true);
  const { items } = open(row);
  assert.equal(items.at(-1).textContent, hidden.textContent);
  assert.equal(items.at(-1).children.length, 0);
});

for (const lang of ["tr", "en"]) {
  test(`${lang}: tag hover keeps the source and makes no network requests`, async () => {
    const { row, queries } = await setup({ lang, genres: ["Downtempo"] });
    const [tag] = tags(row);
    tag.fire("pointerover");
    tag.fire("mouseover");
    tag.fire("mouseenter");
    await new Promise(setImmediate);
    assert.deepEqual(queries, []);
    assert.equal(
      tag.title,
      lang === "tr" ? `${downtempo}\nSource: Discogs` : "Source: Discogs",
    );
  });
}

test("English card never renders a Turkish seed note even for a known genre", async () => {
  const { row, modal } = await setup({ lang: "en", genres: ["Downtempo"] });
  explore(row, tags(row)[0]);
  const card = await cardReady(modal);
  assert.equal(Boolean(card.querySelector(LINE)), false);
  assert.equal(card.textContent.includes(downtempo), false);
});

for (const genre of ["Zorbling Core"]) {
  test(`${genre}: missing or source-only note does not draw a line or tooltip`, async () => {
    const { row, modal } = await setup({ genres: [genre] });
    const [tag] = tags(row);
    explore(row, tag);
    const card = await cardReady(modal);
    assert.equal(Boolean(card.querySelector(LINE)), false);
    assert.equal(tag.title, "Source: Discogs");
  });
}

for (const [genre, expected] of [
  ["Ambient", /^Ritimden cok atmosfer ve doku/],
  ["Progressive Trance", /^Uzun yukselisler ve tekrarli melodilerle/],
  ["Downtempo", /^Dusuk tempolu, rahatlatici/],
  ["Hardcore Hip-Hop", /sert vuruşlar/],
  ["Dance-Pop", /dans ritimleri/],
  ["Pop rock", /Rock gitarlarını popun/],
  ["Electro", /^Robotik sentezleyici sesleri/],
  ["Acid", /^Roland TB-303/],
  ["Synth-Pop", /^Ana enstruman olarak sentezleyiciyi/],
]) {
  test(`${genre}: Turkish note is shown in the card and on the tag`, async () => {
    const { row, modal } = await setup({ genres: [genre] });
    const [tag] = tags(row);
    explore(row, tag);
    const card = await cardReady(modal);
    const line = card.querySelector(LINE);
    // 2.83: the flyout's line is the provenance line; the definition lives in
    // the card alone (SPEC §6), so the shelf draws no second paragraph.
    assert.equal(
      row.closest(".wtg-shelf").querySelector(".wtg-shelf-desc"),
      null,
    );
    assert.equal(
      row.closest(".wtg-shelf").querySelector(".wtg-shelf-why").textContent,
      "Discogs etiketi",
      "the why line names the source once",
    );
    assert.ok(line, `missing Turkish note for ${genre}`);
    assert.equal(line.lang, "tr");
    assert.match(line.textContent, expected);
    assert.equal(tag.title, `${line.textContent}\nSource: Discogs`);
  });
}

test("now-playing shows persisted sibling chips on recording miss without a full ladder", async (t) => {
  const { row, queries } = await setup({ genres: [], width: 400 });
  const id = "A".repeat(22);
  const uri = (n) => `spotify:track:${String(n).padStart(22, "0")}`;
  const sibling = {
    genres: ["Jazz", "Modal Jazz"],
    source: "MusicBrainz",
    confidence: 0.95,
  };
  window.localStorage.setItem(
    "wtg:artist-genres:v1",
    JSON.stringify({
      [id]: { [uri(1)]: { at: Date.now(), result: sibling } },
    }),
  );
  Spicetify.Player = {
    data: {
      item: {
        name: "Second recording",
        uri: uri(2),
        album: { name: "Second album" },
        artists: [{ name: "Lead", uri: `spotify:artist:${id}` }],
      },
    },
  };
  // Suppress the unrelated daily canary in this case, not the recording probe.
  window.localStorage.setItem(
    "wtg:health:v1",
    JSON.stringify({ v: 1, s: {}, canaryAt: Date.now() }),
  );
  const previous = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = previous;
  });
  let resolveRecording;
  let captureStart;
  const started = new Promise((resolve) => {
    captureStart = resolve;
  });
  globalThis.fetch = (address) => {
    const url = new URL(address);
    queries.push(url.hostname + url.pathname);
    if (!url.searchParams.get("query")?.includes("Second recording"))
      return Promise.resolve(new Response(null, { status: 404 }));
    return new Promise((resolve) => {
      resolveRecording = resolve;
      captureStart();
    });
  };
  const painting = injectGenres(row);
  await Promise.race([started, painting]);
  assert.deepEqual(
    tags(row).map((chip) => chip.getAttribute("genre")),
    ["Jazz", "Modal Jazz"],
  );
  assert.equal(typeof resolveRecording, "function");
  resolveRecording(Response.json({ recordings: [] }));
  await painting;
  assert.deepEqual(
    tags(row).map((chip) => chip.getAttribute("genre")),
    ["Jazz", "Modal Jazz"],
  );
  assert.deepEqual(queries, ["musicbrainz.org/ws/2/recording"]);
  assert.equal(window.localStorage.getItem("wtg:genre-cache:v1"), null);
});
