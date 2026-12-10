// 2.77 born-red — the four column defects must be RED on the build that is
// installed live (2.74, commit 15d2929) and GREEN on the candidate; two
// mutants that restore one defect each must go red again.
//   node qa/columns-277-born-red.mjs [root]
// Writes the before/after frames under qa/columns-277/{before,after}.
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

const root = resolve(process.argv[2] ?? "_tmp/columns-277-born-red");
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });

// The 2.74 source, built here: `15d2929`'s committed `dist/` predates the
// columns (it has no `wtg-col-btn`), so the honest base is that commit's tree.
const baseDir = join(root, "base-274");
mkdirSync(baseDir, { recursive: true });
const archive = execFileSync(
  "git",
  ["archive", "15d2929", "src", "package.json", "tsconfig.json"],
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
  readFileSync(baseDist, "utf8").includes("wtg-col-btn"),
  "the 2.74 base build carries the child columns",
);

function probe(dist, label, quick = "", dest = join("qa/columns-277", label)) {
  const run = spawnSync(process.execPath, ["qa/discovery-headless.mjs", dest], {
    env: {
      ...process.env,
      WTG_QA_COLUMNS_277: "1",
      WTG_QA_DIST: dist,
      ...(quick ? { WTG_QA_277_QUICK: quick } : {}),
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
    .filter((line) => /^\s+'|^\s+"/.test(line) || /Columns 2\.77/.test(line))
    .slice(0, 8);
  console.log(
    `${label}: ${red ? "RED" : "GREEN"} (expected ${expected})` +
      (lines.length ? `\n  ${lines.join("\n  ")}` : ""),
  );
  if (red !== (expected === "red")) failures.push(label);
};

// 1. The installed 2.74 build: every defect is a measured failure.
const before = probe(baseDist, "before");
record("2.74 (installed) → candidate suite", before, "red");

// 2. The candidate: green.
const candidate = probe(resolve("dist/whatsThatGenre-plus.js"), "after");
record("candidate (2.77)", candidate, "green");

// 3. Mutants — each puts one live defect back.
const playAgain = mutant("mutant-row-plays", (dir) => {
  const file = join(dir, "src/shelf.ts");
  const source = readFileSync(file, "utf8");
  const next = source.replace(
    "picked = 0;",
    "picked = 0; playNeighbor(track.uri);",
  );
  assert.notEqual(next, source, "mutant: the row's play line was inserted");
  writeFileSync(file, next);
});
record(
  "mutant: neighbour row plays again",
  probe(playAgain, "mutant-row-plays", "1-", join(root, "mutant-row-plays")),
  "red",
);

const cardAgain = mutant("mutant-chip-card", (dir) => {
  const file = join(dir, "src/shelf.ts");
  const source = readFileSync(file, "utf8");
  const next = source.replace(
    "cols.openGenre({ name: selected.name, label: selected.label });",
    "selected.explore();",
  );
  assert.notEqual(
    next,
    source,
    "mutant: the footer's column line was replaced",
  );
  writeFileSync(file, next);
});
record(
  "mutant: «Tümünü aç» opens the card again",
  probe(cardAgain, "mutant-chip-card", "2-", join(root, "mutant-chip-card")),
  "red",
);

if (failures.length) {
  console.error(`born-red failures: ${failures.join(", ")}`);
  process.exit(1);
}
console.log(
  "Columns 2.77 born-red: 2.74 red, candidate green, 2 mutants red again",
);
