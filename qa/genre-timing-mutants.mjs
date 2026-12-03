import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve('.');
await mkdir('.scratch',{recursive:true});
const work = await mkdtemp(resolve('.scratch/genre-timing-mutants-'));
const candidate = await readFile('dist/whatsThatGenre-plus.js');
const cases = [
  {name:'control', scenario:'ladder'},
  {name:'no-ladder', scenario:'ladder', file:'utils.ts', from:'      if (\n        !result &&\n        albumIds.size &&', to:'      if (!result) return;\n      if (\n        !result &&\n        albumIds.size &&', red:/undefined.*Jazz/s},
  {name:'early-error', scenario:'nothing', file:'sources/resilience.ts', from:'const remaining = TOTAL_MS -', to:'const remaining = LADDER_MS -', red:/error rendered at 6\d{3}/},
  {name:'no-searching', scenario:'fast', file:'app.tsx', from:'    span.className = "genre-loading";', to:'    span.hidden = true;', red:/aranıyor/},
  {name:'central-clock-control', scenario:'immediate', file:'sources/resilience.ts', from:'TOTAL_MS = 8000', to:'TOTAL_MS = 3000', total:'3000'},
  {name:'split-clock', scenario:'immediate', file:'sources/resilience.ts', from:'TOTAL_MS = 8000', to:'TOTAL_MS = 3000', second:['const remaining = TOTAL_MS -','const remaining = 8000 -'], total:'3000', red:/error rendered at 8\d{3}/},
];
for (const {name,scenario,file,from,to,second,total,red} of cases) {
  const folder = join(work,name);
  await mkdir(folder);
  await cp('src',join(folder,'src'),{recursive:true});
  await cp('package.json',join(folder,'package.json'));
  await cp('tsconfig.json',join(folder,'tsconfig.json'));
  await symlink(join(root,'node_modules'),join(folder,'node_modules'),'dir');
  if (file) {
    const path = join(folder,'src',file);
    const original = await readFile(path,'utf8');
    await writeFile(`${path}.original`,original);
    let mutant = original;
    for (const [old,replacement] of [[from,to],...(second ? [second] : [])]) {
      assert.equal(mutant.split(old).length,2,`Unique mutation anchor: ${name}`);
      mutant = mutant.replace(old,replacement);
    }
    await writeFile(path,mutant);
  }
  const build = spawnSync(join(root,'node_modules/.bin/spicetify-creator'),['--out=dist','--minify'],{cwd:folder,encoding:'utf8',timeout:30_000});
  assert.equal(build.status,0,build.stderr);
  const bundle = join(folder,'dist/whatsThatGenre-plus.js');
  assert.equal((await readFile(bundle)).equals(candidate),!file);
  const run = spawnSync(process.execPath,['qa/discovery-headless.mjs',folder],{encoding:'utf8',timeout:25_000,env:{...process.env,WTG_QA_POINTER:'1',WTG_QA_TIMING:'1',WTG_TIMING_REPEATS:'1',WTG_TIMING_CASE:scenario,WTG_TIMING_TOTAL_MS:total ?? '8000',WTG_QA_DIST:bundle}});
  const log = run.stdout + run.stderr;
  await writeFile(join(folder,'result.log'),log);
  assert.equal(run.status,red ? 1 : 0,log);
  const {failures} = JSON.parse(await readFile(join(folder,'genre-timing.json'),'utf8'));
  assert.deepEqual(failures.map(x=>x.scenario),red ? [scenario] : []);
  if (red) assert.match(failures[0].message,red);
  console.log(`${name}: ${red ? 'KIRMIZI' : 'YEŞİL'} ${failures[0]?.message ?? ''}`);
}
console.log(work);
