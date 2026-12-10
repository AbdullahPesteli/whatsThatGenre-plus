// Deezer fikstürünün deezerRelatedNames'ten geçip geçmediğini ölçer.
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const at = args.indexOf("--src");
const srcRoot = resolve(at === -1 ? resolve(root, "src") : args[at + 1]);
const recorded = JSON.parse(
  await readFile(resolve(root, "qa/fixtures/deezer-nujabes-recorded.json"), "utf8"),
);
const { outputFiles } = await build({
  entryPoints: [resolve(srcRoot, "utils.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  target: "es2022",
});
const utils = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);
const memory = new Map();
const store = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
  key: (i) => [...memory.keys()][i] ?? null,
  get length() {
    return memory.size;
  },
};
const asked = [];
const names = await utils.deezerRelatedNames("Nujabes", {
  storage: store,
  isOnline: () => true,
  now: () => Date.now(),
  fetch: async (url) => {
    asked.push(String(url));
    const { pathname } = new URL(url);
    if (pathname === "/search/artist") return Response.json(recorded.search.body);
    if (/^\/artist\/\d+\/related$/.test(pathname))
      return Response.json(recorded.related.body);
    return Response.json({ data: [] });
  },
});
console.log("names", names.length, names.join(" | "));
console.log("asked", asked);
console.log("storage", [...memory.keys()]);
