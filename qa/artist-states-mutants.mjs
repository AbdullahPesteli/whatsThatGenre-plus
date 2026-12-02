import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const scratch = resolve('.scratch');
mkdirSync(scratch, {recursive:true});
const work = mkdtempSync(join(scratch, 'artist-states-mutants-'));
const app = 'src/app.tsx';
const cases = [
  ['control'],
  ['no-skeleton', 'loading', app, 'artistBody.replaceChildren(artistSkeleton());', 'artistBody.replaceChildren();', /three visible skeletons/],
  ['remove-on-error', 'reject', app, 'artistBody.replaceChildren(row);', 'artistBody.replaceChildren(row); artists.group.remove();', /artist section retained after failure/],
  ['retry-no-call', 'retry', app, 'void loadArtists();', '', /retry did not issue a new artist request/],
  ['source-55', 'contrast', 'src/styles.scss', '--wtg-info-source: var(--wtg-info-label);', '--wtg-info-source: rgb(255 255 255 / 55%);', /source contrast 6\.08 < 7:1/],
];
for (const [name, scenario, file, before, after, error] of cases) {
  const cwd = join(work, name);
  mkdirSync(cwd);
  for (const path of ['src', 'package.json', 'tsconfig.json']) cpSync(path, join(cwd,path), {recursive:true});
  symlinkSync(resolve('node_modules'), join(cwd,'node_modules'), 'dir');
  if (file) {
    const path = join(cwd,file), source = readFileSync(path,'utf8');
    assert.equal(source.split(before).length, 2, `Unique mutation anchor: ${name}`);
    cpSync(path, `${path}.orig`);
    writeFileSync(path, source.replace(before,after));
  }
  const build = spawnSync('npm',['run','build-local'],{cwd, encoding:'utf8',timeout:30000});
  assert.equal(build.status, 0, build.stdout+build.stderr);
  const dist = join(cwd,'dist/whatsThatGenre-plus.js');
  if (!error) assert.ok(readFileSync(dist).equals(readFileSync('dist/whatsThatGenre-plus.js')), 'Isolated control bundle is byte-identical');
  const run = spawnSync(process.execPath,['qa/discovery-headless.mjs',join(cwd,'out')],{
    encoding:'utf8', timeout:45000,
    env:{...process.env, WTG_QA_ARTIST_STATES:'1', WTG_QA_ARTIST_CASE:scenario ?? '', WTG_QA_DIST:dist},
  });
  const log = run.stdout+run.stderr;
  writeFileSync(join(cwd,'result.log'),log);
  assert.equal(run.status, error ? 1 : 0, log);
  if (error) assert.match(log, error);
  console.log(`${name}: exit ${run.status} · ${error ?? 'bayt bayt aynı; kabul yeşil'}`);
}
