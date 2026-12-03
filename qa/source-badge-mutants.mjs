import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const scratch = resolve('.scratch');
mkdirSync(scratch, {recursive: true});
const work = mkdtempSync(join(scratch, 'source-badge-mutants-'));
const distFile = 'dist/whatsThatGenre-plus.js';
const candidate = readFileSync(distFile);
const cases = [
  ['control'],
  ['8px', 'font-size: 10px;', 'font-size: 8px;', /^MANUAL: 8px < 10px$/],
  ['opacity', 'opacity: 1;', 'opacity: 0.5;', /^MANUAL: [\d.]+:1 < 7:1$/],
  ['green', 'color: #fff;', 'color: #1db954;', /^MANUAL: [\d.]+:1 < 7:1$/],
];
for (const [name, before, after, expected] of cases) {
  const cwd = join(work, name);
  mkdirSync(cwd);
  for (const path of ['src', 'package.json', 'tsconfig.json']) cpSync(path, join(cwd, path), {recursive: true});
  symlinkSync(resolve('node_modules'), join(cwd, 'node_modules'), 'dir');
  if (before) {
    const path = join(cwd, 'src/styles.scss');
    const source = readFileSync(path, 'utf8');
    const rule = /(?<=^\.genre-source-badge \{\n)[\s\S]+?(?=^\})/m;
    const badge = source.match(rule)?.[0];
    assert.equal(badge?.split(before).length, 2, `Rozet içinde tek mutasyon hedefi: ${before}`);
    cpSync(path, join(cwd, 'styles.orig.scss'));
    writeFileSync(path, source.replace(rule, badge.replace(before, after)));
  }
  const build = spawnSync('npm', ['run', 'build-local'], {
    cwd, encoding: 'utf8', timeout: 30000, env: {...process.env, TMPDIR: scratch},
  });
  assert.equal(build.status, 0, build.stdout + build.stderr);
  const dist = join(cwd, distFile);
  assert.equal(readFileSync(dist).equals(candidate), !before, `${name}: dist kontrolü`);
  const out = join(cwd, 'out');
  const run = spawnSync(process.execPath, ['qa/discovery-headless.mjs', out], {
    encoding: 'utf8', timeout: 30000,
    env: {...process.env, WTG_QA_DIST: dist, WTG_QA_POINTER: '1', WTG_QA_SOURCE_BADGE: '1'},
  });
  const log = run.stdout + run.stderr;
  writeFileSync(join(cwd, 'result.log'), log);
  assert.equal(run.status, expected ? 1 : 0, log);
  const {violations} = JSON.parse(readFileSync(join(out, 'source-badge.json'), 'utf8'));
  if (expected) {
    assert.equal(violations.length, 1, log);
    assert.match(violations[0], expected);
  } else assert.deepEqual(violations, []);
  console.log(`${name}: ${expected ? `KIRMIZI (${violations[0]})` : 'YEŞİL · dist bayt-eş'}`);
}
console.log(work);
