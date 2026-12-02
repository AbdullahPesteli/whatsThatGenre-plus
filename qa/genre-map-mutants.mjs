import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync,mkdirSync,mkdtempSync,readFileSync,symlinkSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {coverageOf} from './genre-map.mjs';

const rows = [{fields:{title:'House',count:0}},{fields:{title:null,count:null}}];
assert.deepEqual(coverageOf(rows), {title:{count:1,total:2,example:'House'},count:{count:1,total:2,example:0}});
assert.deepEqual(coverageOf([...rows,rows[1]]).title,{count:1,total:3,example:'House'});

mkdirSync('.scratch',{recursive:true});
const root=mkdtempSync(resolve('.scratch/map-mutants-'));
for (const [name,file,from,to,failure] of [
  ['no-cache','src/sources/genre-discovery.ts','return cachedUri;','void cachedUri;','Sıcak lookup'],
  ['always-link','src/app.tsx','const path = pathForGenreUri(uri);','const path = pathForGenreUri(uri) ?? "/genre/fake";','Tür sayfası DOM: later'],
  ['fixed-count','qa/genre-map.mjs','count:values.length','count:0','Expected values to be strictly deep-equal'],
]) {
  const cwd=join(root,name);
  mkdirSync(cwd);
  for(const path of ['src','qa','scripts','package.json','tsconfig.json']) {
    if (name==='fixed-count' && path!=='qa') continue;
    if (path==='qa') {
      mkdirSync(join(cwd,path));
      for (const entry of ['discovery-fixture','discovery-headless','genre-map','genre-map-mutants','pointer-inventory','related-disclosure']) cpSync(`qa/${entry}.mjs`,join(cwd,`qa/${entry}.mjs`));
    } else cpSync(path,join(cwd,path),{recursive:true});
  }
  const target=join(cwd,file), original=readFileSync(target,'utf8');
  assert.equal(original.split(from).length,2,`mutation anchor ${name}`);
  cpSync(target,`${target}.orig`);
  writeFileSync(target,original.replace(from,to));
  let run;
  if(name==='fixed-count') {
    // The two behavioral assertions at the top run before the mutant loop.
    run=spawnSync(process.execPath,['qa/genre-map-mutants.mjs'],{cwd,encoding:'utf8',timeout:15000});
  } else {
    symlinkSync(resolve('node_modules'),join(cwd,'node_modules'),'dir');
    const build=spawnSync('npm',['run','build-local'],{cwd,encoding:'utf8',timeout:30000});
    assert.equal(build.status,0,build.stdout+build.stderr);
    run=spawnSync(process.execPath,['scripts/genre-map-dene.mjs',join(cwd,'out')],{cwd,encoding:'utf8',timeout:45000,env:{...process.env,WTG_QA_GENRE_MAP:'sample'}});
  }
  const log=run.stdout+run.stderr;
  writeFileSync(join(cwd,'result.log'),log);
  assert.equal(run.status,1,log);
  assert.ok(log.includes(failure),log);
  console.log(`${name}: KIRMIZI (${failure})`);
}
