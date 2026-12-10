// 2.74 born-red + mutants: the column contract must be red on the 2.71 build
// (a neighbour row opens no column, and a track with no neighbours never
// reaches S3) and green on the candidate; a mutant that restores one defect
// must go red again.
//   node qa/columns-274-born-red.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  readFileSync,
  mkdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(process.argv[2] ?? "_tmp/columns-274-born-red");
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });

// The published 2.71 build: the flyout exists, the columns do not.
const baseDist = join(root, "base-271/whatsThatGenre-plus.js");
mkdirSync(join(root, "base-271"), { recursive: true });
writeFileSync(
  baseDist,
  execFileSync("git", ["show", "b6cfad8:dist/whatsThatGenre-plus.js"], {
    maxBuffer: 64 * 1024 * 1024,
  }),
);

function probe(dist, label, mode = "full") {
  const dest = join(root, label);
  const run = spawnSync(process.execPath, ["qa/discovery-headless.mjs", dest], {
    env: {
      ...process.env,
      WTG_QA_COLUMNS_274: mode === "deep" ? "deep-probe" : "1",
      WTG_QA_DIST: dist,
    },
    encoding: "utf8",
    timeout: 900_000,
  });
  writeFileSync(join(root, `${label}.log`), run.stdout + run.stderr);
  return run;
}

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

// 1) Born-red, defect one: a neighbour row opens no column on 2.71.
const base = probe(baseDist, "base");
assert.equal(
  base.status,
  1,
  `base 2.71 stayed green\n${base.stdout}${base.stderr}`,
);
assert.match(
  base.stderr,
  /a: a neighbour row opens its track column/,
  `base must fail the column test\n${base.stderr}`,
);
console.log(
  `base 2.71 (b6cfad8): KIRMIZI — ${base.stderr.match(/a: a neighbour row opens its track column/)[0]}`,
);

// 2) Born-red, defect two: with no neighbours 2.71 never enters S3.
const baseDeep = probe(baseDist, "base-deep", "deep");
assert.equal(
  baseDeep.status,
  1,
  `base 2.71 stayed green on the deep probe\n${baseDeep.stdout}${baseDeep.stderr}`,
);
assert.match(
  baseDeep.stderr,
  /deep probe: S3 without neighbours/,
  `base must fail the deep probe\n${baseDeep.stderr}`,
);
console.log(
  `base 2.71 (b6cfad8): KIRMIZI — ${baseDeep.stderr.match(/deep probe: S3 without neighbours[^\n]*/)[0]}`,
);

// 3) Candidate: every frame is green.
const candidate = probe(resolve("dist/whatsThatGenre-plus.js"), "candidate");
assert.equal(
  candidate.status,
  0,
  `candidate went red\n${candidate.stdout}${candidate.stderr}`,
);
assert.match(candidate.stdout, /Columns 2\.74: \d+ frames/);
console.log(
  `candidate: YEŞİL — ${candidate.stdout.match(/Columns 2\.74: .*/)[0]}`,
);
const candidateDeep = probe(
  resolve("dist/whatsThatGenre-plus.js"),
  "candidate-deep",
  "deep",
);
assert.equal(
  candidateDeep.status,
  0,
  `candidate deep probe went red\n${candidateDeep.stderr}`,
);
console.log(
  `candidate: YEŞİL — ${candidateDeep.stdout.match(/Columns 2\.74 deep probe: .*/)[0]}`,
);

// 4) Mutant: an empty neighbour answer demotes S3 again (the 2.71 rule).
const gated = mutant("mutant-neighbour-gate", (dir) => {
  const file = join(dir, "src/shelf.ts");
  let text = readFileSync(file, "utf8");
  const anchor = `        neighbors = Array.isArray(rows) ? rows : [];
        paint();`;
  assert.equal(text.split(anchor).length, 2, "unique mutation anchor");
  text = text.replace(
    anchor,
    `        neighbors = Array.isArray(rows) ? rows : [];
        if (!neighbors.length && state === "deep") state = "open";
        paint();`,
  );
  writeFileSync(file, text);
});
const gatedRun = probe(gated, "mutant-neighbour-gate", "deep");
assert.equal(
  gatedRun.status,
  1,
  `neighbour-gated mutant stayed green\n${gatedRun.stdout}${gatedRun.stderr}`,
);
assert.match(gatedRun.stderr, /deep probe: S3 without neighbours/);
console.log(
  `mutant neighbour-gate: KIRMIZI — ${gatedRun.stderr.match(/deep probe: S3 without neighbours[^\n]*/)[0]}`,
);

// 5) Mutant: the chain never folds.
const nofold = mutant("mutant-no-fold", (dir) => {
  const file = join(dir, "src/flyout-columns.ts");
  let text = readFileSync(file, "utf8");
  const anchor = `    const room = available > 0 ? available : FLYOUT_WIDTH + COLUMN_WIDTH * 2;
    if (room >= flyout + COLUMN_WIDTH * 2) return VISIBLE_COLUMNS;
    if (room >= flyout + COLUMN_WIDTH) return 2;
    return 1;`;
  assert.equal(text.split(anchor).length, 2, "unique mutation anchor");
  text = text.replace(anchor, "    return 9;");
  writeFileSync(file, text);
});
const foldRun = probe(nofold, "mutant-no-fold");
assert.equal(
  foldRun.status,
  1,
  `no-fold mutant stayed green\n${foldRun.stdout}${foldRun.stderr}`,
);
// The mutant breaks the fold: at 1100 the three child columns no longer fit
// the three-column budget (or, when they do, (d) sees three visible children).
const foldFailure =
  /1100: two child columns visible/.exec(foldRun.stderr) ??
  /d: three visible columns means two children[^\n]*/.exec(foldRun.stderr);
assert.ok(
  foldFailure,
  `no-fold mutant must fail the fold contract\n${foldRun.stderr}`,
);
console.log(`mutant no-fold: KIRMIZI — ${foldFailure[0]}`);
