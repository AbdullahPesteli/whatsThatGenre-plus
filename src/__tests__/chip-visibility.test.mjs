import { test } from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";

const run = promisify(execFile);

test(
  "playback chip row stays visible with native status decoration",
  { timeout: 120_000 },
  async () => {
    const scratch = resolve(".scratch");
    await mkdir(scratch, { recursive: true });
    const out = await mkdtemp(`${scratch}/chip-visibility-`);
    try {
      await run(process.execPath, ["qa/discovery-headless.mjs", out], {
        timeout: 110_000,
        env: {
          ...process.env,
          WTG_QA_HITBOX: "1",
          WTG_QA_VISIBILITY: "1",
          WTG_QA_COMPARE: "",
          WTG_QA_MUTANT: "",
        },
      });
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  },
);
