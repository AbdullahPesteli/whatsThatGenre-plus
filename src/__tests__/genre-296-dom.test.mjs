/**
 * 2.96 hakem #2 — the lock test, measured in the product's own DOM.
 *
 * The 2.95 test asserted the rule by matching `app.tsx`'s text. The hakem's
 * mutant (keep the sibling block, put the old `paint(saved)` path in front of
 * it) stayed GREEN there while headless Chromium drew «Ambient».
 *
 * This test runs the built extension in headless Chromium with every provider
 * request blocked and the store seeded with the live cold shape (the track
 * cache and the artist store say «Ambient / Apple Music», there is no decision
 * record). A MutationObserver plus a 20 Hz sampler record EVERY frame of the
 * row, so an intermediate frame may not draw the name either — not just the
 * final one.
 *
 * The dist is the one `npm test`'s `pretest` just built (`build-local`), which
 * is the artifact a user installs. `WTG_DOM_DIST` may point at another tree's
 * dist (`qa/genre-296/mutant-2.sh` uses that to prove the test catches the
 * mutant).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const harness = path.join(repo, "src/__tests__/fixtures/dom-harness-296.mjs");
const dist = process.env.WTG_DOM_DIST
  ? path.resolve(process.env.WTG_DOM_DIST)
  : path.join(repo, "dist/whatsThatGenre-plus.js");

test(
  "kilit: ağ bloklu + yalnız «Ambient · iTunes» kaydı → hiçbir kare «Ambient» değil (DOM)",
  { timeout: 180_000 },
  async () => {
    // A missing dist is a falsified measurement, not a skip: `pretest` builds it.
    const built = await stat(dist).catch(() => undefined);
    assert.ok(built?.size, `the built extension is missing at ${dist}`);

    let out;
    try {
      const { stdout } = await run(process.execPath, [harness], {
        cwd: repo,
        timeout: 170_000,
        maxBuffer: 16 * 1024 * 1024,
        env: { ...process.env, WTG_DOM_DIST: dist },
      });
      out = JSON.parse(String(stdout).trim().split("\n").pop());
    } catch (error) {
      // A red harness already names the frames it saw; re-state them here so
      // the failure reads as an assertion, not as a spawn error.
      const stdout = String(error.stdout ?? "").trim();
      const frames = stdout.split("\n").pop();
      assert.fail(
        `a frame drew the store's single-provider name: ${String(error.stderr ?? error.message).trim()}\n${frames}`,
      );
    }

    assert.ok(out.frameCount >= 1, "the row was watched at least once");
    assert.deepEqual(
      out.banned,
      [],
      "no frame may draw a name only one provider gave (hakem #2)",
    );
    // The store really did say «Ambient»: the premise of the test.
    assert.ok(
      out.frames.some((frame) => /moving on|roosevelt/i.test(frame.text ?? "")),
      "the row's host is the fixture track",
    );
    assert.deepEqual(
      out.final.tags,
      [],
      "with no decision and no sibling evidence the row draws nothing",
    );
  },
);
