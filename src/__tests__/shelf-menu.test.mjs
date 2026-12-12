import test from "node:test";
import assert from "node:assert/strict";
import { shelfDom, shelfModel, tracks, flush } from "./shelf-harness.mjs";

const { buildSync } = await import("esbuild");
const bundle = buildSync({
  stdin: {
    resolveDir: process.cwd(),
    contents: `export {bindCoverMenu} from "./src/cover-menu.ts"; export {createShelf} from "./src/shelf.ts";`,
  },
  bundle: true,
  format: "esm",
  write: false,
});
const { bindCoverMenu, createShelf } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

test("shelf actions portal outside the shelf; arrows and Escape return focus without folding it", async (t) => {
  const { storage } = shelfDom(t);
  const shelf = createShelf(() => storage);
  shelf.show(true);
  shelf.setModel(
    shelfModel("spotify:track:a", ["House"], {
      radio: () => {},
      neighbors: async () => tracks(4),
    }),
  );
  shelf.select("House");
  await flush();
  const trigger = document.createElement("button");
  shelf.root.append(trigger);
  bindCoverMenu(
    trigger,
    "Cover",
    () => [
      { label: "Open cover", run() {} },
      { label: "View artist", run() {} },
    ],
    new AbortController().signal,
  );
  trigger.dispatchEvent(new Event("contextmenu", { cancelable: true }));
  const menu = document.body.find("wtg-cover-menu");
  assert.ok(menu);
  assert.equal(menu.parentElement === document.body, true);
  const [radio, near] = menu.children;
  assert.equal(radio.textContent, "Open cover");
  assert.equal(radio.getAttribute("aria-checked"), null);
  assert.equal(document.activeElement === radio, true);
  radio.press("ArrowDown");
  assert.equal(document.activeElement === near, true);
  near.press("Escape");
  assert.equal(Boolean(document.body.find("wtg-cover-menu")), false);
  assert.equal(document.activeElement === trigger, true);
  assert.equal(trigger.getAttribute("aria-expanded"), "false");
  assert.equal(shelf.root.dataset.state, "open");
});
