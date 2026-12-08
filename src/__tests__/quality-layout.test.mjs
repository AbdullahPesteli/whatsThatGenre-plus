import test from "node:test";
import { verifyShelf } from "./shelf-harness.mjs";

// Keep the former quality/byline scenarios, but measure the real shelf
// against the dock and the native content instead of asserting anchor internals.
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
const matrix = verifyShelf({
  cases: "native",
  quality: variants.join(","),
});
for (const quality of variants) {
  test(
    `quality layout: ${quality} native content cannot enter or move the shelf`,
    { timeout: 120_000 },
    async () => {
      const results = await matrix;
      if (!results.includes(quality))
        throw new Error(`Unmeasured quality variant: ${quality}`);
    },
  );
}
