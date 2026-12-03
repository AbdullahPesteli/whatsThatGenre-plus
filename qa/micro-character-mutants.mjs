import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const scratch = resolve('.scratch');
mkdirSync(scratch,{recursive:true});
const work = mkdtempSync(join(scratch,'micro-mutants-'));
const app = 'src/app.tsx', css = 'src/micro-character.scss';
const cases = [
  ['old-label','ENTRY','chip',app,'button.textContent = familyChipLabel(safeStorage(), lang);', 'button.textContent = "T\\u00fcm\\u00fc";', 'A: varsayılan Komşular etiketi'],
  ['extra-accent','MICRO','accent',css,'  isolation: isolate;', '  isolation: isolate;\n  color: var(--wtg-accent);', 'C: aksan yalnız şerit, hover kenarı ve odak'],
  ['host-grain','MICRO','surfaces',app,'  surface.append(grain);','  document.body.append(grain);','B: grain yalnız panel/kart yüzeyinde'],
  ['hover-shadow','MICRO','motion',css,'      transform: translateY(-1px);','      transform: translateY(-1px);\n      box-shadow: 0 0 6px #000;', 'D: hover 1 px, doğru kenar ve gölge yok'],
];
for (const [name,group,scenario,file,before,after,message] of cases) {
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
  const run = spawnSync(process.execPath,['qa/discovery-headless.mjs',join(cwd,'out')],{
    encoding:'utf8',timeout:30000,
    env:{...process.env,WTG_QA_POINTER:'1',WTG_QA_FAMILY_ENTRY:group==='ENTRY'?'1':'',WTG_QA_MICRO:group==='MICRO'?'1':'',[`WTG_${group}_CASE`]:scenario,WTG_QA_DIST:join(cwd,'dist/whatsThatGenre-plus.js')},
  });
  const log = run.stdout+run.stderr;
  writeFileSync(join(cwd,'result.log'),log);
  assert.equal(run.status,1,log);
  assert.ok(log.includes(message),log);
  console.log(`${name}: KIRMIZI (${message})`);
}
console.log(work);
