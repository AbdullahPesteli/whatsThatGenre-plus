import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync,mkdirSync,mkdtempSync,readFileSync,symlinkSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';

const scratch=resolve('.scratch');
mkdirSync(scratch,{recursive:true});
const work=mkdtempSync(join(scratch,'panel-state-mutants-'));
const cases=[
  ['control'],
  ['dom-authority','if (open) repaint?.();','if (open && !heading.textContent) repaint?.();','B/C: blank host content must be rebuilt from model'],
  ['keep-stale-card','if (node !== card) removeGenreCard(node);','if (node !== card) node.inert = true;','A2: old genre card must be removed'],
  ['no-ttl','if (now - entry.at >= panelTtl) panelState.delete(genreId);','void entry;','TTL: restore must not refresh timestamp'],
  ['request-key','const stateKey = () => genreId;','const stateKey = () => String(requestId);','A1: same genre must restore artist'],
];
for (const [name,before,after,expected] of cases) {
  const cwd=join(work,name);
  mkdirSync(cwd);
  for (const path of ['src','package.json','tsconfig.json']) cpSync(path,join(cwd,path),{recursive:true});
  symlinkSync(resolve('node_modules'),join(cwd,'node_modules'),'dir');
  if (before) {
    const path=join(cwd,'src/app.tsx'), source=readFileSync(path,'utf8');
    assert.equal(source.split(before).length,2,`Tek mutant noktası: ${name}`);
    cpSync(path,`${path}.orig`);
    writeFileSync(path,source.replace(before,after));
  }
  const build=spawnSync('npm',['run','build-local'],{cwd,encoding:'utf8',timeout:30000,env:{...process.env,TMPDIR:scratch}});
  assert.equal(build.status,0,build.stdout+build.stderr);
  const dist=join(cwd,'dist/whatsThatGenre-plus.js');
  if (!expected) assert.ok(readFileSync(dist).equals(readFileSync('dist/whatsThatGenre-plus.js')),'Kontrol dist bayt bayt aynı');
  const run=spawnSync(process.execPath,['qa/discovery-headless.mjs',join(cwd,'out')],{
    encoding:'utf8',timeout:45000,env:{...process.env,WTG_QA_PANEL_STATE:'1',WTG_QA_STATE_NO_IMAGES:'1',WTG_QA_DIST:dist},
  });
  const log=run.stdout+run.stderr;
  writeFileSync(join(cwd,'result.log'),log);
  assert.equal(run.status,expected ? 1 : 0,log);
  if (expected) assert.ok(log.split('\n').some(line=>line.startsWith('FAIL ') && line.endsWith(expected)),log);
  console.log(`${name}: exit ${run.status} · ${expected ?? 'bayt bayt aynı; kabul yeşil'}`);
}
