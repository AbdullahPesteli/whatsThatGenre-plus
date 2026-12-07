import test from "node:test";
import { verifyStrip } from "./strip-harness.mjs";

// Keep the former quality/byline scenarios, but measure the real strip
// against the dock and the native text instead of asserting anchor internals.
const variants = [
  "plain",
  "inset",
  "transparent",
  "clipped",
  "zero-width",
  "tiny",
  "oversized",
  "timer",
  "absent",
  "outside",
  "multiple",
  "button",
  "role-button",
  "hidden",
  "empty",
];
const matrix = verifyStrip({ quality: variants.join(",") });
for (const quality of variants) {
  test(
    `quality layout: ${quality} native content cannot enter the strip`,
    { timeout: 120_000 },
    async () => {
      const results = await matrix;
      if (!results.includes(quality))
        throw new Error(`Unmeasured quality variant: ${quality}`);
    },
  );
}
