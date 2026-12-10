// 2.61 born-red + mutants: the flyout experience tests must be red on the
// 2.60 build (empty body, library column covered) and green on the candidate,
// and each mutant that restores one defect must go red again.
//   node qa/flyout-261-born-red.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '_tmp/flyout-261-born-red');
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });

const baseDist = join(root, 'base-260/whatsThatGenre-plus.js');
mkdirSync(join(root, 'base-260'), { recursive: true });
writeFileSync(baseDist, execFileSync('git', ['show', '43114f7:dist/whatsThatGenre-plus.js'], { maxBuffer: 64 * 1024 * 1024 }));

function probe(dist, label, cases = '') {
  const dest = join(root, label);
  const run = spawnSync(process.execPath, ['qa/discovery-headless.mjs', dest], {
    env: {
      ...process.env,
      WTG_QA_FLYOUT_261: '1',
      WTG_QA_DIST: dist,
      ...(cases ? {WTG_QA_FLYOUT261_CASES: cases} : {}),
    },
    encoding: 'utf8',
    timeout: 300_000,
  });
  writeFileSync(join(root, `${label}.log`), run.stdout + run.stderr);
  return run;
}

function mutant(label, edit) {
  const dir = join(root, label);
  mkdirSync(dir);
  cpSync('src', join(dir, 'src'), { recursive: true });
  for (const extra of ['package.json', 'tsconfig.json']) cpSync(extra, join(dir, extra));
  symlinkSync(resolve('node_modules'), join(dir, 'node_modules'), 'dir');
  edit(dir);
  const build = spawnSync('npm', ['run', 'build-local'], { cwd: dir, encoding: 'utf8' });
  assert.equal(build.status, 0, build.stdout + build.stderr);
  return join(dir, 'dist/whatsThatGenre-plus.js');
}

// 1) Born-red: the published 2.60 build starts at the window's left edge, on
//    top of the library column.
const base = probe(baseDist, 'base', 'a');
assert.equal(base.status, 1, `base 2.60 stayed green\n${base.stdout}${base.stderr}`);
assert.match(base.stderr, /a\/280: the panel covers the library column \(-?\d+ px²\)/, `base must fail the library test\n${base.stderr}`);
console.log(`base 2.60 (43114f7): KIRMIZI — ${base.stderr.match(/a\/280: the panel covers the library column \(-?\d+ px²\)/)[0]}`);

// 1b) Born-red, second defect: the same build reserves its 292 px body with no
//     neighbors, so the panel is mostly empty.
const baseEmpty = probe(baseDist, 'base-c', 'c');
assert.equal(baseEmpty.status, 1, `base 2.60 (c) stayed green\n${baseEmpty.stdout}${baseEmpty.stderr}`);
assert.match(baseEmpty.stderr, /c\/280: empty body \d+ px > 16/, `base must fail the empty-body test\n${baseEmpty.stderr}`);
console.log(`base 2.60 (43114f7): KIRMIZI — ${baseEmpty.stderr.match(/c\/280: empty body \d+ px > 16/)[0]}`);

// 2) Candidate: every cell is green.
const candidate = probe(resolve('dist/whatsThatGenre-plus.js'), 'candidate');
assert.equal(candidate.status, 0, `candidate went red\n${candidate.stdout}${candidate.stderr}`);
assert.match(candidate.stdout, /Flyout 2\.61: 8 cells \(4 scenarios × 2 sidebars\), empty ≤ \d+ px/);
console.log(`candidate: YEŞİL — ${candidate.stdout.match(/Flyout 2\.61: .*/)[0]}`);

// 3) Mutant: the panel reserves its old 292 px body again.
const tall = mutant('mutant-empty-body', (dir) => {
  const file = join(dir, 'src/shelf.scss');
  const text = readFileSync(file, 'utf8');
  const anchor = '.wtg-shelf-open {\n  width: 360px;';
  assert.equal(text.split(anchor).length, 2, 'unique mutation anchor');
  writeFileSync(file, text.replace(anchor, '.wtg-shelf-open {\n  width: 360px;\n  min-height: 292px;'));
});
const tallRun = probe(tall, 'mutant-empty-body', 'c');
assert.equal(tallRun.status, 1, `empty-body mutant stayed green\n${tallRun.stdout}${tallRun.stderr}`);
assert.match(tallRun.stderr, /c\/280: empty body \d+ px > 16/, 'the mutant must fail the empty-body test');
console.log(`mutant min-height 292: KIRMIZI — ${tallRun.stderr.match(/c\/280: empty body \d+ px > 16/)[0]}`);

// 4) Mutant: the flyout is anchored to the window again.
const left = mutant('mutant-window-left', (dir) => {
  const file = join(dir, 'src/shelf.ts');
  const text = readFileSync(file, 'utf8');
  const anchor = `export function shelfLeft(main: { left: number; width: number } | undefined) {
  return main && main.width > 0
    ? Math.round(main.left) + SHELF_INSET
    : SHELF_INSET;
}`;
  assert.equal(text.split(anchor).length, 2, 'unique mutation anchor');
  writeFileSync(file, text.replace(anchor, `export function shelfLeft(_main: { left: number; width: number } | undefined) {
  return SHELF_INSET;
}`));
});
const leftRun = probe(left, 'mutant-window-left', 'a');
assert.equal(leftRun.status, 1, `window-anchored mutant stayed green\n${leftRun.stdout}${leftRun.stderr}`);
assert.match(leftRun.stderr, /a\/280: the panel covers the library column \(\d+ px²\)/, 'the mutant must fail the library test');
console.log(`mutant window-left: KIRMIZI — ${leftRun.stderr.match(/a\/280: the panel covers the library column \(\d+ px²\)/)[0]}`);
