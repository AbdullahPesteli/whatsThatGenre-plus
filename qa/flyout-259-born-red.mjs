// 2.59 born-red + mutant: the compact flyout must be red on the 2.58 band and
// on any build whose panel returns to full width.
//   node qa/flyout-259-born-red.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '_tmp/flyout-259');
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });

const baseDist = join(root, 'base-258/whatsThatGenre-plus.js');
mkdirSync(join(root, 'base-258'), { recursive: true });
writeFileSync(baseDist, execFileSync('git', ['show', 'eba65f2:dist/whatsThatGenre-plus.js'], { maxBuffer: 64 * 1024 * 1024 }));

function probe(dist, label) {
  const dest = join(root, label);
  const run = spawnSync(process.execPath, ['qa/discovery-headless.mjs', dest], {
    env: {
      ...process.env,
      WTG_QA_SHELF: '1',
      WTG_QA_FLYOUT: '1',
      WTG_QA_SHELF_CASES: 'bornred',
      WTG_QA_DIST: dist,
    },
    encoding: 'utf8',
    timeout: 120_000,
  });
  writeFileSync(join(root, `${label}.log`), run.stdout + run.stderr);
  return run;
}

// 1) Born-red: the published 2.58 dist draws a full-width band.
const base = probe(baseDist, 'base');
assert.equal(base.status, 1, `base 2.58 stayed green\n${base.stdout}${base.stderr}`);
assert.match(base.stderr, /S2 width \d+ > 380/, 'base must fail the compact-width test');
console.log(`base 2.58 (eba65f2): KIRMIZI — ${base.stderr.match(/S2 width \d+ > 380/)[0]}`);

// 2) Candidate: the same probe is green.
const candidate = probe(resolve('dist/whatsThatGenre-plus.js'), 'candidate');
assert.equal(candidate.status, 0, `candidate went red\n${candidate.stdout}${candidate.stderr}`);
assert.match(candidate.stdout, /S2 width \d+ ≤ 380/);
console.log(`candidate: YEŞİL — ${candidate.stdout.match(/S2 width \d+ ≤ 380/)[0]}`);

// 3) Mutant: the panel returns to the full viewport width.
const dir = join(root, 'mutant-width');
mkdirSync(dir);
cpSync('src', join(dir, 'src'), { recursive: true });
for (const extra of ['package.json', 'tsconfig.json']) cpSync(extra, join(dir, extra));
symlinkSync(resolve('node_modules'), join(dir, 'node_modules'), 'dir');
const scss = join(dir, 'src/shelf.scss');
const text = readFileSync(scss, 'utf8');
const anchor = '.wtg-shelf-open {\n  width: 360px;';
assert.equal(text.split(anchor).length, 2, 'unique mutation anchor');
writeFileSync(scss, text.replace(anchor, '.wtg-shelf-open {\n  width: 100vw;'));
const build = spawnSync('npm', ['run', 'build-local'], { cwd: dir, encoding: 'utf8' });
assert.equal(build.status, 0, build.stdout + build.stderr);
const mutant = probe(join(dir, 'dist/whatsThatGenre-plus.js'), 'mutant');
assert.equal(mutant.status, 1, `full-width mutant stayed green\n${mutant.stdout}${mutant.stderr}`);
assert.match(mutant.stderr, /S2 width \d+ > 380/, 'the mutant must fail the compact-width test');
console.log(`mutant full-width: KIRMIZI — ${mutant.stderr.match(/S2 width \d+ > 380/)[0]}`);
