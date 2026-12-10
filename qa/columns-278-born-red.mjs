// 2.78 born-red — the columns' broken art must be RED on the build that is
// installed live (2.77, commit b26a1f5) and GREEN on the candidate; two mutants
// that put one defect back must go red again.
//   node qa/columns-278-born-red.mjs [root]
// Writes the before/after frames under qa/columns-278/{once,sonra}.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(process.argv[2] ?? "_tmp/columns-278-born-red");
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });

// The installed 2.77 source, built here: the shipped dist predates several
// releases, so the honest base is the commit's own tree.
const baseDir = join(root, "base-277");
mkdirSync(baseDir, { recursive: true });
const archive = execFileSync(
  "git",
  ["archive", "b26a1f5", "src", "package.json", "tsconfig.json"],
  { maxBuffer: 64 * 1024 * 1024 },
);
const untar = spawnSync("tar", ["-x", "-C", baseDir], { input: archive });
assert.equal(untar.status, 0, String(untar.stderr));
symlinkSync(resolve("node_modules"), join(baseDir, "node_modules"), "dir");
const built = spawnSync("npm", ["run", "build-local"], {
  cwd: baseDir,
  encoding: "utf8",
});
assert.equal(built.status, 0, built.stdout + built.stderr);
const baseDist = join(baseDir, "dist/whatsThatGenre-plus.js");
assert.ok(
  readFileSync(baseDist, "utf8").includes("wtg-col-art") === false,
  "the 2.77 base build must not carry the 2.78 art builder",
);

function probe(dist, label, dest = join("qa/columns-278", label)) {
  const run = spawnSync(process.execPath, ["qa/discovery-headless.mjs", dest], {
    env: {
      ...process.env,
      WTG_QA_COLUMNS_278: "1",
      WTG_QA_DIST: dist,
    },
    encoding: "utf8",
    timeout: 900_000,
  });
  writeFileSync(join(root, `${label}.log`), run.stdout + run.stderr);
  return run;
}

/** A copy of the sources with one fix undone, rebuilt to a dist. */
function mutant(label, edit) {
  const dir = join(root, label);
  mkdirSync(dir);
  cpSync("src", join(dir, "src"), { recursive: true });
  for (const extra of ["package.json", "tsconfig.json"])
    cpSync(extra, join(dir, extra));
  symlinkSync(resolve("node_modules"), join(dir, "node_modules"), "dir");
  edit(dir);
  const build = spawnSync("npm", ["run", "build-local"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(build.status, 0, build.stdout + build.stderr);
  return join(dir, "dist/whatsThatGenre-plus.js");
}

const failures = [];
const record = (label, run, expected) => {
  const red = run.status !== 0;
  const lines = (run.stdout + run.stderr)
    .split("\n")
    .filter((line) => /^\s+'|^\s+"/.test(line) || /Columns 2\.78/.test(line))
    .slice(0, 8);
  console.log(
    `${label}: ${red ? "RED" : "GREEN"} (expected ${expected})` +
      (lines.length ? `\n  ${lines.join("\n  ")}` : ""),
  );
  if (red !== (expected === "red")) failures.push(label);
};

// 1. The installed 2.77 build: the <img> paints at 640 and the letter stays.
const before = probe(baseDist, "once");
record("2.77 (installed) → candidate suite", before, "red");

// 2. The candidate, built from this tree into the run's own directory: the
// repository's `dist/` is not part of a release commit, so it may be stale.
const candidateDir = join(root, "candidate");
mkdirSync(candidateDir, { recursive: true });
const candidateBuild = spawnSync(
  "npx",
  ["spicetify-creator", "--out", candidateDir, "--minify"],
  { encoding: "utf8" },
);
assert.equal(
  candidateBuild.status,
  0,
  candidateBuild.stdout + candidateBuild.stderr,
);
const candidate = probe(
  join(candidateDir, "whatsThatGenre-plus.js"),
  "sonra",
);
record("candidate (2.78)", candidate, "green");

// 3. Mutants — each puts one live defect back.
const sizeAgain = mutant("mutant-img-natural", (dir) => {
  const scss = join(dir, "src/flyout-columns.scss");
  const source = readFileSync(scss, "utf8");
  const block = `.wtg-col-cover img,
.wtg-col-avatar img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
`;
  assert.ok(source.includes(block), "mutant: the img sizing rule was found");
  writeFileSync(scss, source.replace(block, ""));
});
record(
  "mutant: the <img> paints at its own size again",
  probe(sizeAgain, "mutant-img-natural", join(root, "mutant-img-natural")),
  "red",
);

const letterAgain = mutant("mutant-letter-stays", (dir) => {
  const file = join(dir, "src/flyout-columns.ts");
  const source = readFileSync(file, "utf8");
  const line = `      img.addEventListener("load", () => letter.remove(), { once: true });\n`;
  assert.ok(source.includes(line), "mutant: the load listener was found");
  writeFileSync(file, source.replace(line, ""));
});
record(
  "mutant: the fallback letter stays beside the image",
  probe(letterAgain, "mutant-letter-stays", join(root, "mutant-letter-stays")),
  "red",
);

if (failures.length) {
  console.error(`born-red failures: ${failures.join(", ")}`);
  process.exit(1);
}
console.log(
  "Columns 2.78 born-red: 2.77 red, candidate green, 2 mutants red again",
);
