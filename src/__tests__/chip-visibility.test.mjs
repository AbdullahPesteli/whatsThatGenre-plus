import { test } from "node:test";
import { verifyShelf } from "./shelf-harness.mjs";

test(
  "genre chip row stays visible with native status decoration",
  { timeout: 120_000 },
  async () => {
    await verifyShelf({ cases: "native", quality: "button" });
  },
);
