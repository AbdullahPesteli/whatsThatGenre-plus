import { test } from "node:test";
import { verifyStrip } from "./strip-harness.mjs";

test(
  "playback chip row stays visible with native status decoration",
  { timeout: 120_000 },
  async () => {
    await verifyStrip({ quality: "button" });
  },
);
