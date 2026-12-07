import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [new URL("../strip.ts", import.meta.url).pathname],
  bundle: true,
  format: "esm",
  write: false,
});
const { watchStrip } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

function fixture(t, metadata = {}) {
  const makeDock = (height, native) => ({
    height,
    native,
    attrs: new Set(),
    getBoundingClientRect() {
      return { height: this.height };
    },
    setAttribute(name) {
      this.attrs.add(name);
    },
    removeAttribute(name) {
      this.attrs.delete(name);
    },
  });
  let bar = makeDock(72, metadata);
  const body = {};
  const globals = {};
  const watchers = [];
  const style = new Map();
  const listeners = new Map();
  const strip = {
    contains: (node) => node === strip,
    style: {
      setProperty: style.set.bind(style),
      removeProperty: style.delete.bind(style),
    },
  };
  class Observer {
    targets = new Set();
    constructor(callback) {
      this.callback = callback;
      watchers.push(this);
    }
    observe(target) {
      this.targets.add(target);
    }
    disconnect() {
      this.targets.clear();
    }
    emit(target, records) {
      if (this.targets.has(target)) this.callback(records);
    }
  }
  for (const [key, value] of Object.entries({
    ResizeObserver: Observer,
    MutationObserver: Observer,
    document: {
      body,
      querySelector: (selector) =>
        selector.includes('data-testid="now-playing-bar"') ? bar : null,
    },
    window: {
      addEventListener: listeners.set.bind(listeners),
      removeEventListener: listeners.delete.bind(listeners),
    },
  })) {
    globals[key] = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  t.after(() => {
    dispose();
    for (const [key, descriptor] of Object.entries(globals)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  let covers = 0,
    layouts = 0;
  const mount = () =>
    watchStrip(
      strip,
      () => covers++,
      () => layouts++,
    );
  const dispose = mount();
  return {
    strip,
    makeDock,
    watchers,
    mount,
    dispose,
    listeners,
    get bar() {
      return bar;
    },
    get covers() {
      return covers;
    },
    get layouts() {
      return layouts;
    },
    offset: () => style.get("--wtg-bar-h"),
    replace(next) {
      bar = next;
      this.mutate(body);
    },
    mutate(target) {
      watchers.at(-1).emit(body, [{ target }]);
    },
    resize(target) {
      watchers[0].emit(target);
    },
  };
}

for (const tag of ["span", "button"]) {
  for (const wrapped of [false, true]) {
    test(`dock does not observe a ${tag} byline (${wrapped ? "wrapped" : "direct"})`, (t) => {
      const byline = { tag, height: 16 };
      const f = fixture(t, wrapped ? { child: byline } : byline);
      assert.deepEqual([...f.watchers[0].targets], [f.bar]);
      byline.height += 18;
      f.mutate(byline);
      assert.equal(f.offset(), "72px");
    });
  }
}
for (const variant of ["empty", "ambiguous", "row-only"]) {
  test(`dock alone supplies offset for ${variant} metadata`, (t) => {
    const f = fixture(t, { variant });
    assert.equal(f.offset(), "72px");
    assert.deepEqual([...f.watchers[0].targets], [f.bar]);
  });
}
for (const width of [200, 320, 457]) {
  test(`metadata scope ${width} does not affect strip offset`, (t) => {
    const f = fixture(t, { width });
    assert.equal(f.offset(), "72px");
    assert.ok(f.bar.attrs.has("data-wtg-strip-dock"));
    assert.ok(!f.watchers[0].targets.has(f.strip));
  });
  test(`dock shrinks without window resize (metadata scope ${width})`, (t) => {
    const f = fixture(t, { width });
    f.bar.height = 64;
    f.resize(f.bar);
    assert.equal(f.offset(), "64px");
    assert.equal(f.layouts, 0);
  });
}

test("a wrapped metadata host cannot become the strip anchor", (t) => {
  const f = fixture(t, { child: { height: 36 } });
  assert.deepEqual([...f.watchers[0].targets], [f.bar]);
  assert.equal(f.offset(), "72px");
});
test("wrapper reflow leaves the strip offset unchanged", (t) => {
  const f = fixture(t, { child: { height: 36 } });
  f.bar.native.child.height += 18;
  f.mutate(f.bar.native.child);
  assert.equal(f.offset(), "72px");
});
test("legacy host replacement rebinds to the new dock", (t) => {
  const f = fixture(t, { className: "main-nowPlayingWidget-trackInfo" });
  const previous = f.bar;
  f.replace(f.makeDock(64, previous.native));
  assert.ok(!previous.attrs.has("data-wtg-strip-dock"));
  assert.deepEqual([...f.watchers[0].targets], [f.bar]);
  assert.equal(f.offset(), "64px");
});
test("wide metadata and a nearby seek control never determine strip offset", (t) => {
  const seek = { height: 4 };
  const f = fixture(t, { width: 1280, seek });
  f.resize(seek);
  assert.equal(f.offset(), "72px");
  f.replace(null);
  assert.equal(f.offset(), undefined, "CSS fallback must take over");
});
test("one dock watcher, no strip feedback, clean dispose and remount", (t) => {
  const f = fixture(t);
  const covers = f.covers;
  f.mutate(f.strip);
  assert.equal(f.covers, covers);
  assert.equal(f.watchers[0].targets.size, 1);
  f.dispose();
  assert.ok(f.watchers.every((watcher) => watcher.targets.size === 0));
  assert.equal(f.listeners.size, 0);
  assert.ok(!f.bar.attrs.has("data-wtg-strip-dock"));
  const disposeAgain = f.mount();
  assert.equal(f.watchers[0].targets.size, 0);
  assert.deepEqual([...f.watchers[2].targets], [f.bar]);
  disposeAgain();
});
