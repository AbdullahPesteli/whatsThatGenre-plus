import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const scratch = resolve('.scratch');
mkdirSync(scratch,{recursive:true});
const work = mkdtempSync(join(scratch,'family-entry-mutants-'));
const app = 'src/app.tsx';
const cases = [
  ['no-open','chip',app,'button.addEventListener("click", () => void openFamily(button));','button.addEventListener("click", () => {});','A: Komşular paneli açmadı'],
  ['old-icon','icon',app,'container.append(button);','container.append(button);\n      const old = document.createElement("button");\n      old.className = "wtg-family-trigger";\n      container.append(old);','B: aile ikonu DOM’da'],
  ['targetless-radio','targets',app,'run: () => void startRadio(),','run: () => {},','C: Radyo başlat hedefsiz'],
  ['no-escape','keyboard','src/cover-menu.ts','if (ev.key === "Escape") {','if (ev.key === "Unidentified") {','D: Esc menüyü kapatmadı'],
];
for (const [name,scenario,file,before,after,message] of cases) {
  const cwd = join(work,name);
  mkdirSync(cwd);
  for (const path of ['src','package.json','tsconfig.json']) cpSync(path,join(cwd,path),{recursive:true});
  symlinkSync(resolve('node_modules'),join(cwd,'node_modules'),'dir');
  const path = join(cwd,file), source = readFileSync(path,'utf8');
  assert.equal(source.split(before).length,2,name);
  cpSync(path,join(cwd,'source.orig'));
  writeFileSync(path,source.replace(before,after));
  const build = spawnSync('npm',['run','build-local'],{cwd,encoding:'utf8',timeout:30000,env:{...process.env,TMPDIR:scratch}});
  assert.equal(build.status,0,build.stdout+build.stderr);
  const run = spawnSync(process.execPath,['qa/discovery-headless.mjs',join(cwd,'out')],{encoding:'utf8',timeout:30000,env:{...process.env,WTG_QA_POINTER:'1',WTG_QA_FAMILY_ENTRY:'1',WTG_ENTRY_CASE:scenario,WTG_QA_DIST:join(cwd,'dist/whatsThatGenre-plus.js')}});
  const log = run.stdout+run.stderr;
  writeFileSync(join(cwd,'result.log'),log);
  assert.equal(run.status,1,log);
  assert.ok(log.includes(message),log);
  console.log(`${name}: exit ${run.status} (${message})`);
}
