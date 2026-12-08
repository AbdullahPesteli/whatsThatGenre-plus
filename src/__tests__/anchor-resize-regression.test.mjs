import test from "node:test";
import assert from "node:assert/strict";
import { loadShelf, shelfDom, shelfModel } from "./shelf-harness.mjs";

// 2.55: the chips left the playback bar. The former dock-anchor scenarios are
// kept one for one, now asserting that nothing in the bar can place, move or
// size the shelf: Spotify's shell grid is its only anchor.
const { createShelf, watchShelf } = await loadShelf();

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
const SHELL = [
  "Root__globalNav",
  "wtg-shelf",
  "Root__main-view",
  "Root__now-playing-bar",
];

for (const tag of ["span", "button"]) {
  for (const wrapped of [false, true]) {
    test(`a ${tag} byline in the bar cannot move the shelf (${wrapped ? "wrapped" : "direct"})`, (t) => {
      const byline = { tag, height: 16 };
      const f = fixture(t, wrapped ? { child: byline } : byline);
      byline.height += 18;
      f.mutate(f.bar);
      assert.deepEqual(f.order(), SHELL);
      assert.equal(f.moves, 0);
    });
  }
}
for (const variant of ["empty", "ambiguous", "row-only"]) {
  test(`the shell grid alone hosts the shelf for ${variant} metadata`, (t) => {
    const f = fixture(t, { variant });
    assert.equal(f.shelf.root.parentElement, f.host);
    assert.deepEqual(f.order(), SHELL);
  });
}
for (const width of [200, 320, 457]) {
  test(`metadata scope ${width} gives the shelf no inline geometry`, (t) => {
    const f = fixture(t, { width });
    // Placement is CSS grid only: the product never writes a style or offset.
    assert.equal(f.shelf.root.style, undefined);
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
  });
}

test("a wrapped metadata host cannot become the shelf anchor", (t) => {
  const f = fixture(t, { child: { height: 36 } });
  const wrapper = document.createElement("div");
  wrapper.className = "main-nowPlayingWidget-trackInfo";
  f.bar.append(wrapper);
  f.mutate(wrapper);
  assert.equal(f.shelf.root.parentElement, f.host);
  assert.equal(f.bar.contains(f.shelf.root), false);
});
test("wrapper reflow leaves the shelf where it is", (t) => {
  const f = fixture(t, { child: { height: 36 } });
  f.bar.native.child.height += 18;
  f.mutate(f.bar);
  assert.deepEqual(f.order(), SHELL);
  assert.equal(f.moves, 0);
});
test("shell replacement re-attaches the shelf under the new top bar", (t) => {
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
    SHELL.slice(0, 3),
  );
});
test("without the shell the shelf is detached, never floated over the page", (t) => {
  const f = fixture(t, { width: 1280, seek: { height: 4 } });
  f.host.remove();
  f.mutate(f.body);
  assert.equal(f.shelf.root.parentElement, null);
  assert.equal(f.body.contains(f.shelf.root), false);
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
