// 2.73 born-red + mutants: the label contract must be red on the tree before
// this card (the model carried `reason`, the row never drew it) and green on the
// candidate; a mutant that restores either defect goes red again.
//   node qa/reason-273-born-red.mjs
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

const root = resolve(process.argv[2] ?? "_tmp/reason-273-born-red");
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });

/** A build of `src` as the tree has it now — the base is HEAD's own source. */
function build(dir, source) {
  mkdirSync(dir, { recursive: true });
  if (source === "head")
    execFileSync("sh", [
      "-c",
      `git archive HEAD src | tar -x -C ${JSON.stringify(dir)}`,
    ]);
  else cpSync("src", join(dir, "src"), { recursive: true });
  for (const extra of ["package.json", "tsconfig.json"])
    cpSync(extra, join(dir, extra));
  symlinkSync(resolve("node_modules"), join(dir, "node_modules"), "dir");
  const run = spawnSync("npm", ["run", "build-local"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  return join(dir, "dist/whatsThatGenre-plus.js");
}

function probe(dist, label) {
  const dest = join(root, label);
  const run = spawnSync(process.execPath, ["qa/discovery-headless.mjs", dest], {
    env: {
      ...process.env,
      WTG_QA_REASON_273: "1",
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
  const run = spawnSync("npm", ["run", "build-local"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  return join(dir, "dist/whatsThatGenre-plus.js");
}

// 1) Born-red: HEAD draws no reason, so the label assertion must fail.
const baseDist = build(join(root, "base-272"), "head");
const base = probe(baseDist, "base");
assert.equal(base.status, 1, `base stayed green\n${base.stdout}${base.stderr}`);
assert.match(
  base.stderr,
  /no row draws its «why» label/,
  `base must fail the label contract\n${base.stderr}`,
);
console.log(
  `base (HEAD): KIRMIZI — ${base.stderr.match(/no row draws its «why» label[^\n]*/)[0].slice(0, 160)}`,
);

// 2) Candidate: every frame is green.
const candidate = probe(resolve("dist/whatsThatGenre-plus.js"), "candidate");
assert.equal(
  candidate.status,
  0,
  `candidate went red\n${candidate.stdout}${candidate.stderr}`,
);
assert.match(candidate.stdout, /Reason 2\.73: \d+ rows/);
console.log(
  `candidate: YEŞİL — ${candidate.stdout.match(/Reason 2\.73: .*/)[0]}`,
);

// 3) Mutant: the row forgets to draw the label it has.
const hidden = mutant("mutant-hidden", (dir) => {
  const file = join(dir, "src/shelf.ts");
  let text = readFileSync(file, "utf8");
  const anchor = `    if (track.reason) sub.append(el("span", "wtg-shelf-reason", track.reason));`;
  assert.equal(text.split(anchor).length, 2, "unique mutation anchor");
  text = text.replace(anchor, "");
  writeFileSync(file, text);
});
const hiddenRun = probe(hidden, "mutant-hidden");
assert.equal(
  hiddenRun.status,
  1,
  `the hidden-label mutant stayed green\n${hiddenRun.stdout}${hiddenRun.stderr}`,
);
assert.match(hiddenRun.stderr, /no row draws its «why» label/);
console.log(
  `mutant hidden: KIRMIZI — ${hiddenRun.stderr.match(/no row draws its «why» label[^\n]*/)[0].slice(0, 160)}`,
);

// 4) Mutant: the tag is drawn without knowing the language.
const guessing = mutant("mutant-guessing", (dir) => {
  const file = join(dir, "src/shelf.ts");
  let text = readFileSync(file, "utf8");
  const anchor = `      if (current.lang === "tr" && lang === "en") {`;
  assert.equal(text.split(anchor).length, 2, "unique mutation anchor");
  text = text.replace(anchor, `      if (current.lang === "tr") {`);
  writeFileSync(file, text);
});
const guessingRun = probe(guessing, "mutant-guessing");
assert.equal(
  guessingRun.status,
  1,
  `the guessing-tag mutant stayed green\n${guessingRun.stdout}${guessingRun.stderr}`,
);
assert.match(guessingRun.stderr, /a Turkish definition draws no tag/);
console.log(
  `mutant guessing: KIRMIZI — ${guessingRun.stderr.match(/a Turkish definition draws no tag[^\n]*/)[0].slice(0, 160)}`,
);
