import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root=resolve('.scratch');
mkdirSync(root,{recursive:true});
const runRoot=mkdtempSync(join(root,'family-seed-mutants-'));
const evidence='src/sources/family-evidence.ts';
const cases=[
  ['control'],
  ['broad-wins','src/sources/track-family.ts','genres.find((g) => g.broad === broad)','genres.find((g) => g.source === "Apple Music")',/assert\.ok\(!result\.rows\.slice/],
  ['missing-source','src/app.tsx','badge.textContent = prefix + text;','badge.textContent = "";',/French House · Discogs/],
  ['name-identity',evidence,'if (!merged.has(row[key])) merged.set(row[key], row);','if (!merged.has(String((row as T & {name:string}).name))) merged.set(String((row as T & {name:string}).name), row);',/family merges by spotifyId, not names/,true],
  ['reverse-fine',evidence,'Number(a.broad) - Number(b.broad)','Number(b.broad) - Number(a.broad)',/French House · Discogs/],
];
for(const [name,file,before,after,expected,unit] of cases){
  const cwd=join(runRoot,name);
  mkdirSync(cwd);
  for(const path of ['src','package.json','tsconfig.json']) cpSync(path,join(cwd,path),{recursive:true});
  symlinkSync(resolve('node_modules'),join(cwd,'node_modules'),'dir');
  if(file){
    const path=join(cwd,file), text=readFileSync(path,'utf8');
    assert.equal(text.split(before).length,2,name);
    cpSync(path,join(cwd,'original.txt'));
    writeFileSync(path,text.replace(before,after));
  }
  const build=spawnSync('npm',['run','build-local'],{cwd,encoding:'utf8',timeout:30000,env:{...process.env,TMPDIR:root}});
  assert.equal(build.status,0,build.stdout+build.stderr);
  const dist=join(cwd,'dist/whatsThatGenre-plus.js');
  if(!file) assert.ok(readFileSync(dist).equals(readFileSync('dist/whatsThatGenre-plus.js')),'control is byte-identical');
  const run=unit ? spawnSync(process.execPath,['--test','src/__tests__/family-evidence.test.mjs'],{cwd,encoding:'utf8',timeout:30000}) : spawnSync(process.execPath,['qa/discovery-headless.mjs',join(cwd,'out')],{encoding:'utf8',timeout:35000,env:{...process.env,WTG_QA_SEED:'1',WTG_QA_SEED_CASE:'modjo',WTG_QA_POINTER:'1',WTG_QA_DIST:dist}});
  const log=run.stdout+run.stderr;
  writeFileSync(join(cwd,'result.log'),log);
  assert.equal(run.status,expected?1:0,log);
  if(expected) assert.match(log,expected,name);
  if(name==='broad-wins') assert.match(log,/Shake It Off/);
  console.log(`${name}: exit ${run.status}`);
}
