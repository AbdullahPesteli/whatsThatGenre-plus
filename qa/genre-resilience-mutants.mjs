import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cp, mkdtemp, mkdir, readFile, rm, symlink, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';

const root = resolve('.');
const scratch = join(root, '.scratch');
await mkdir(scratch, {recursive:true});
const dest = await mkdtemp(join(scratch, 'genre-resilience-mutants-'));
const cases = [
  ['no-cache','cache','const saved = manual ? undefined : savedTrackGenre(track, deps);','const saved = undefined;'],
  ['error-over-cache','cache','} else if (!visible) {\n      const message','} else {\n      const message'],
  ['no-dictionary','dictionary','const local = [','const local = false && ['],
  ['retry-does-not-fetch','retry','button.addEventListener("click", () => void run());','button.addEventListener("click", () => {});'],
];
const source = await readFile(join(root,'src/app.tsx'),'utf8');
const dist = await readFile(join(root,'dist/whatsThatGenre-plus.js'));
for (const [label,scenario,before,after] of [['control','cache'],...cases]) {
  const folder = join(dest,label);
  await mkdir(folder);
  await cp(join(root,'src'),join(folder,'src'),{recursive:true});
  await cp(join(root,'package.json'),join(folder,'package.json'));
  await cp(join(root,'tsconfig.json'),join(folder,'tsconfig.json'));
  await symlink(join(root,'node_modules'),join(folder,'node_modules'),'dir');
  if (before) {
    assert.equal(source.split(before).length,2,`Unique mutation anchor: ${label}`);
    await writeFile(join(folder,'src/app.tsx'),source.replace(before,after));
  }
  try {
    const build = spawnSync(join(root,'node_modules/.bin/spicetify-creator'),['--out=dist','--minify'],{cwd:folder,encoding:'utf8',timeout:30_000});
    assert.equal(build.status,0,build.stderr);
    const bundle = join(folder,'dist/whatsThatGenre-plus.js');
    const actual = await readFile(bundle);
    assert.equal(actual.equals(dist), !before, `Bundle comparison: ${label}`);
    const run = spawnSync(process.execPath,['qa/discovery-headless.mjs',folder],{cwd:root,env:{...process.env,WTG_QA_RESILIENCE:'1',WTG_RESILIENCE_CASE:scenario,WTG_QA_DIST:bundle},encoding:'utf8',timeout:25_000});
    await writeFile(join(folder,'result.log'),run.stdout+run.stderr);
    assert.equal(run.status,before ? 1 : 0,`${label}: ${run.stdout}`);
    const report = JSON.parse(await readFile(join(folder,'genre-resilience.json'),'utf8'));
    assert.deepEqual(report.failures,before ? [scenario] : []);
    console.log(`${label}: ${before ? 'KIRMIZI' : 'YEŞİL'} (${scenario})`);
  } finally {
    await rm(join(folder,'src'),{recursive:true,force:true});
    await rm(join(folder,'dist'),{recursive:true,force:true});
  }
}
console.log(dest);
