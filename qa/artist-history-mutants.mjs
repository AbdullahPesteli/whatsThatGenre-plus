import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';

const scratch = resolve('.scratch');
mkdirSync(scratch,{recursive:true});
const work = mkdtempSync(join(scratch, 'artist-history-mutants-'));
const cases = [
  ['control'],
  ['back-hidden', 'back.hidden = !entry?.historyIds.length;', 'back.hidden = true;', 'Geçmişli gezinmede geri düğmesi var'],
  ['unbounded', 'if (historyIds.length > 10) historyIds.shift();', '', 'Geçmiş en çok 10 geri adımı tutar'],
  ['duplicate', 'previous?.artistId === artist.spotifyId && request','false','Aynı sanatçı için yeniden istek yok'],
  ['clear-on-close', 'changedVisibility = true;\n    if (debug) debug.dismiss', 'changedVisibility = true;\n    state()?.historyIds.splice(0);\n    if (debug) debug.dismiss', '× öncesindeki geçmiş korunur'],
];
for (const [name, before, after, error] of cases) {
  const cwd = join(work,name);
  mkdirSync(cwd);
  for (const path of ['src','package.json','tsconfig.json']) cpSync(path,join(cwd,path),{recursive:true});
  symlinkSync(resolve('node_modules'),join(cwd,'node_modules'),'dir');
  if (before) {
    const path = join(cwd,'src/app.tsx'), source = readFileSync(path,'utf8');
    assert.equal(source.split(before).length,2,`Tek mutant noktası: ${name}`);
    cpSync(path,`${path}.orig`);
    writeFileSync(path,source.replace(before,after));
  }
  const build = spawnSync('npm',['run','build-local'],{cwd,encoding:'utf8',timeout:30000});
  assert.equal(build.status,0,build.stdout+build.stderr);
  const dist = join(cwd,'dist/whatsThatGenre-plus.js');
  if (!error) assert.ok(readFileSync(dist).equals(readFileSync('dist/whatsThatGenre-plus.js')),'Kontrol derlemesi bayt bayt aynı');
  const run = spawnSync(process.execPath,['qa/discovery-headless.mjs',join(cwd,'out')],{
    encoding:'utf8',timeout:45000,env:{...process.env,WTG_QA_PANEL_HISTORY:'1',WTG_QA_HISTORY_NO_IMAGES:'1',WTG_QA_DIST:dist},
  });
  const log = run.stdout+run.stderr;
  writeFileSync(join(cwd,'result.log'),log);
  assert.equal(run.status,error ? 1 : 0,log);
  if (error) assert.ok(log.includes(`AssertionError [ERR_ASSERTION]: ${error}`),log);
  console.log(`${name}: exit ${run.status} · ${error ?? 'bayt bayt aynı; kabul yeşil'}`);
}
