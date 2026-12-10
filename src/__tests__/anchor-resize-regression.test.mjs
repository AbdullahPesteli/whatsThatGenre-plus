import test from "node:test";
import assert from "node:assert/strict";
import { loadShelf, shelfDom, shelfModel } from "./shelf-harness.mjs";

// 2.59: the shelf is a fixed overlay anchored above the playback bar, not a
// grid item. The former dock-anchor scenarios are kept one for one: nothing in
// the bar may move, resize or re-parent the overlay, and the drop stays 8 px.
const { createShelf, watchShelf, shelfBottom } = await loadShelf();

function fixture(t, metadata = {}) {
  const dom = shelfDom(t);
  const bar = Object.assign(document.createElement("footer"), {
    className: "Root__now-playing-bar",
    height: 72,
    native: metadata,
  });
  dom.host.append(bar);
  const shelf = createShelf(() => dom.storage);
  shelf.setModel(shelfModel("spotify:track:a", ["House"]));
  shelf.show(true);
  let covers = 0,
    layouts = 0,
    moves = 0;
  const insert = dom.host.insertBefore.bind(dom.host);
  dom.host.insertBefore = (...args) => {
    moves++;
    return insert(...args);
  };
  const mount = () =>
    watchShelf(
      shelf,
      () => covers++,
      () => layouts++,
    );
  const dispose = mount();
  dom.closing.push(dispose);
  return {
    ...dom,
    shelf,
    bar,
    mount,
    dispose,
    get covers() {
      return covers;
    },
    get layouts() {
      return layouts;
    },
    get moves() {
      return moves;
    },
    order: () => dom.host.children.map((el) => el.className),
  };
}
const SHELL = ["Root__globalNav", "Root__main-view", "Root__now-playing-bar"];

test("anchor: the overlay drops to bar.top - 8 and falls back to a 72 px bar", () => {
  assert.equal(shelfBottom({ top: 712 }, 800), 96);
  assert.equal(shelfBottom({ top: 728 }, 800), 80);
  assert.equal(shelfBottom(undefined, 800), 88);
});

for (const tag of ["span", "button"]) {
  for (const wrapped of [false, true]) {
    test(`a ${tag} byline in the bar cannot move the shelf (${wrapped ? "wrapped" : "direct"})`, (t) => {
      const byline = { tag, height: 16 };
      const f = fixture(t, wrapped ? { child: byline } : byline);
      byline.height += 18;
      f.mutate(f.bar);
      assert.deepEqual(f.order(), SHELL);
      assert.equal(f.moves, 0);
      assert.equal(f.shelf.root.parentElement, f.body);
    });
  }
}
for (const variant of ["empty", "ambiguous", "row-only"]) {
  test(`the shell grid alone hosts the shelf for ${variant} metadata`, (t) => {
    const f = fixture(t, { variant });
    // The overlay lives on body; Spotify's grid keeps its own children.
    assert.equal(f.shelf.root.parentElement, f.body);
    assert.deepEqual(f.order(), SHELL);
  });
}
for (const width of [200, 320, 457]) {
  test(`metadata scope ${width} gives the shelf no inline geometry`, (t) => {
    const f = fixture(t, { width });
    // Placement is the bar's rect only: the product writes no width or offset.
    assert.equal(f.shelf.root.getAttribute("style"), null);
    assert.equal(f.bar.getAttribute("data-wtg-strip-dock"), null);
  });
  test(`dock shrinks without window resize (metadata scope ${width})`, (t) => {
    const f = fixture(t, { width });
    f.bar.height = 64;
    f.mutate(f.bar);
    assert.deepEqual(f.order(), SHELL);
    assert.equal(f.layouts, 0);
    assert.equal(f.moves, 0);
    assert.equal(f.shelf.root.parentElement, f.body);
  });
}

test("a wrapped metadata host cannot become the shelf anchor", (t) => {
  const f = fixture(t, { child: { height: 36 } });
  const wrapper = document.createElement("div");
  wrapper.className = "main-nowPlayingWidget-trackInfo";
  f.bar.append(wrapper);
  f.mutate(wrapper);
  assert.equal(f.shelf.root.parentElement, f.body);
  assert.equal(f.bar.contains(f.shelf.root), false);
});
test("wrapper reflow leaves the shelf where it is", (t) => {
  const f = fixture(t, { child: { height: 36 } });
  f.bar.native.child.height += 18;
  f.mutate(f.bar);
  assert.deepEqual(f.order(), SHELL);
  assert.equal(f.moves, 0);
});
test("shell replacement re-attaches the shelf above the new bar", (t) => {
  const f = fixture(t, { className: "main-nowPlayingWidget-trackInfo" });
  f.host.remove();
  const next = document.createElement("div");
  next.className = "Root__top-container";
  const nav = document.createElement("div");
  nav.className = "Root__globalNav";
  const main = document.createElement("div");
  main.className = "Root__main-view";
  next.append(nav, main);
  f.body.append(next);
  f.mutate(f.body);
  assert.deepEqual(
    next.children.map((el) => el.className),
    ["Root__globalNav", "Root__main-view"],
  );
  assert.equal(f.shelf.root.parentElement, f.body);
});
test("without the shell the shelf is detached, never floated over the page", (t) => {
  const f = fixture(t, { width: 1280, seek: { height: 4 } });
  f.host.remove();
  f.mutate(f.body);
  assert.equal(f.shelf.root.parentElement, null);
  assert.equal(f.body.contains(f.shelf.root), false);
});
test("2.61 the watcher tracks the library rail and the main view, not only the bar", (t) => {
  const f = fixture(t);
  const rail = document.createElement("div");
  rail.className = "Root__nav-bar";
  f.host.append(rail);
  // Spotify rebuilds its shell: the watcher picks the new anchors up.
  f.mutate(f.body);
  const resizer = f.resizers.find((r) => r.active);
  assert.ok(resizer, "a ResizeObserver is watching the shell");
  assert.deepEqual(
    [...resizer.targets].map((el) => el.className).sort(),
    ["Root__main-view", "Root__nav-bar", "Root__now-playing-bar"],
    "the bar, the main view and the library rail are all watched",
  );
  // A narrower rail is the same element resizing: the observer re-anchors.
  resizer.callback([{ target: rail }]);
  assert.equal(f.shelf.root.parentElement, f.body);
});

test("one watcher, no shelf feedback, clean dispose and remount", (t) => {
  const f = fixture(t);
  const covers = f.covers;
  f.mutate(f.shelf.root.find("wtg-shelf-panel"));
  assert.equal(f.covers, covers, "the shelf's own repaint is ignored");
  assert.equal(f.observers.filter((o) => o.active).length, 1);
  f.dispose();
  assert.equal(f.observers.filter((o) => o.active).length, 0);
  assert.equal(f.listeners.size, 0);
  assert.equal(f.shelf.root.parentElement, null);
  const disposeAgain = f.mount();
  assert.equal(f.observers.filter((o) => o.active).length, 1);
  assert.deepEqual(f.order(), SHELL);
  disposeAgain();
});
