import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Never modify src/ or the delivered bundle for a mutation.
const file = 'dist/whatsThatGenre-plus.js';
const original = readFileSync(file,'utf8');
mkdirSync('.scratch',{recursive:true});
const dir = mkdtempSync(resolve('.scratch','pointer-mutants-'));
function run(name,cmd,args,pattern,env={}) {
  const result=spawnSync(cmd,args,{encoding:'utf8',timeout:60000,env:{...process.env,...env}});
  const log=`${result.stdout??''}\n${result.stderr??''}`;
  writeFileSync(join(dir,`${name}.log`),log);
  assert.equal(result.status,1,result.error?.message??log);
  assert.match(log,pattern);
  console.log(`${name}: KIRMIZI (çıkış ${result.status})`);
}
function browser(name,pattern,replacement,expected) {
  assert.equal([...original.matchAll(new RegExp(pattern,'g'))].length,1,`${name}: unique mutation anchor`);
  const bundle=join(dir,`${name}.js`);
  writeFileSync(bundle,original.replace(pattern,replacement));
  run(name,process.execPath,['qa/discovery-headless.mjs',join(dir,name)],expected,{WTG_QA_POINTER:'1',WTG_QA_DIST:bundle});
}
// For the fixture's missing target, explicitly represent absence with null and
// bypass its rendering guard. The negative case must see the dead play surface.
browser('m1-null-drawn',/let (\w+)=await (\w+);if\(\1&&([\w$]+)\(\)\)\{(?=let \w+=document.createElement\("button"\);\w+.className="wtg-tasting")/,
  'let $1=(await $2)??null;if($3()){',/AssertionError.*no row\/button wrapper without a target/);
const scanRoot=join(dir,'m2');
for (const folder of ['scripts','src','dist']) mkdirSync(join(scanRoot,folder),{recursive:true});
copyFileSync('scripts/generic-veri-tara.py',join(scanRoot,'scripts/generic-veri-tara.py'));
writeFileSync(join(scanRoot,'src','test-input.ts'),'export const sample = "Midnight Circuit";\n');
copyFileSync(file,join(scanRoot,file));
run('m2-fixture-in-scan','python3',[join(scanRoot,'scripts/generic-veri-tara.py')],/src\/test-input\.ts:1: Midnight Circuit[\s\S]*1 eşleşme/);
// Preserve the 40 DOM rows and the focused row, but break actual painting.
browser('m3-first-new-invisible',/\.wtg-info-related-name\{overflow:hidden/,'.wtg-info-related-artist:nth-child(7){visibility:hidden}.wtg-info-related-name{overflow:hidden',/AssertionError.*first new artist must be fully visible/);
console.log(dir);
