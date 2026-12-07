import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";

const run = promisify(execFile);

export async function verifyStrip({ quality = "" } = {}) {
  const scratch = resolve(".scratch");
  await mkdir(scratch, { recursive: true });
  const out = await mkdtemp(`${scratch}/chip-visibility-`);
  try {
    await run(process.execPath, ["qa/discovery-headless.mjs", out], {
      timeout: 110_000,
      env: {
        ...process.env,
        WTG_QA_HITBOX: "1",
        WTG_QA_STRIP: "1",
        WTG_QA_VISIBILITY: quality,
        WTG_QA_COMPARE: "",
        WTG_QA_MUTANT: "",
      },
    });
    return quality.split(",");
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}
