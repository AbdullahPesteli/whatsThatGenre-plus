import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const original = readFileSync('dist/whatsThatGenre-plus.js','utf8');
mkdirSync('.scratch',{recursive:true});
const dir = mkdtempSync(resolve('.scratch','artist-panel-mutants-'));
for (const [name,pattern,replacement,expected] of [
  ['photo-route',/(\.className="wtg-artist-photo",)(\w+)\.append\((\w+)\)/,'$1$2.addEventListener("click",e=>{e.stopPropagation();Spicetify.Platform.History.push("/artist/0000000000000000000101")}),$2.append($3)',/photo: route unchanged/],
  ['multi-panel',/(\w+)\.hidden=!1,(\w+)\.focus\(\)/g,(match,panel,heading,offset)=>original.slice(offset-350,offset).includes('Open profile') ? `${panel}.hidden=!1,${panel}.after(${panel}.cloneNode(true)),${heading}.focus()` : match,/single visible panel/],
  ['track-no-play',/await \w+\.playUri\(\w+,\{\},\{seekTo:0,skipTo:\{uri:\w+\.uri\}\}\)/,'void 0',/full track with artist context/],
  ['esc-no-focus',/,\w+&&\w+\?\.focus\(\),(\w+)=void 0(\}function \w+\()/,',$1=void 0$2',/Esc restores opener/],
]) {
  const bundle=join(dir,`${name}.js`);
  const changed=original.replace(pattern,replacement);
  assert.notEqual(changed,original,`${name}: mutation anchor`);
  writeFileSync(bundle,changed);
  const r=spawnSync(process.execPath,['qa/discovery-headless.mjs',join(dir,name)],{timeout:35000,encoding:'utf8',env:{...process.env,WTG_QA_ARTIST:'1',WTG_QA_DIST:bundle}});
  const log=`${r.stdout??''}\n${r.stderr??''}`;
  writeFileSync(join(dir,`${name}.log`),log);
  assert.equal(r.status,1,r.error?.message??log);
  assert.match(log,/AssertionError/);
  assert.match(log,expected);
  console.log(`${name}: KIRMIZI (rc=${r.status})`);
}
console.log(dir);
