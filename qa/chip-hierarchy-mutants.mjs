import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const scratch = resolve('.scratch');
mkdirSync(scratch,{recursive:true});
const work = mkdtempSync(join(scratch,'chip-hierarchy-mutants-'));
const dist = 'dist/whatsThatGenre-plus.js';
const run = (cmd,args,options = {}) => {
  const r = spawnSync(cmd,args,{encoding:'utf8',timeout:30000,...options});
  if (r.error) throw r.error;
  return {status:r.status,log:r.stdout+r.stderr};
};
function variant(name,file,before,after) {
  const root = join(work,name);
  mkdirSync(root);
  for (const path of ['src','package.json','tsconfig.json']) cpSync(path,join(root,path),{recursive:true});
  symlinkSync(resolve('node_modules'),join(root,'node_modules'),'dir');
  if (file) {
    const path = join(root,file);
    const original = readFileSync(path,'utf8');
    assert.equal(original.split(before).length,2,`${name}: one mutation anchor`);
    writeFileSync(path,original.replace(before,after));
  }
  return root;
}
function build(root) {
  const result = run('npm',['run','build-local'],{cwd:root,env:{...process.env,TMPDIR:scratch}});
  assert.equal(result.status,0,result.log);
  return join(root,dist);
}
const control = variant('control');
assert.ok(readFileSync(build(control)).equals(readFileSync(dist)),'control: byte-identical dist');
const border = variant('badge-border','src/styles.scss','.genre-source-badge {\n  flex:', '.genre-source-badge {\n  border: 1px solid rgba(255, 255, 255, 0.16);\n  flex:');
const lint = run(process.execPath,['qa/design-lint.mjs','--root',border]);
writeFileSync(join(border,'result.log'),lint.log);
assert.equal(lint.status,1,lint.log);
assert.match(lint.log,/\[source-label-box\] \.genre-source-badge border:/);
const size = variant('chip-15px','src/track-family.scss','font-size: 12px;\n  line-height: 16px;','font-size: 15px;\n  line-height: 16px;');
const browser = run(process.execPath,['qa/discovery-headless.mjs',join(size,'out')],{
  env:{...process.env,WTG_QA_DIST:build(size),WTG_QA_CHIP_HIERARCHY:'1'},
});
writeFileSync(join(size,'result.log'),browser.log);
assert.equal(browser.status,1,browser.log);
assert.match(browser.log,/chip hierarchy: Komşular must be 12px/);
assert.match(browser.log,/['"]15px['"] !== ['"]12px['"]/);
const dot = variant('badge-dot','src/styles.scss','.genre-source-badge {\n  flex:', '.genre-source-badge {\n  &::before { content: ""; display: inline-block; width: 5px; height: 5px; background: var(--wtg-accent); }\n  flex:');
const dotResult = run(process.execPath,['qa/discovery-headless.mjs',join(dot,'out')],{
  env:{...process.env,WTG_QA_DIST:build(dot),WTG_QA_CHIP_HIERARCHY:'1'},
});
writeFileSync(join(dot,'result.log'),dotResult.log);
assert.equal(dotResult.status,1,dotResult.log);
assert.match(dotResult.log,/source badge must not generate a dot/);
console.log('badge dot: computed hierarchy RED');
console.log('control: byte-identical · badge border: design-lint RED · chip 15px: computed hierarchy RED');
console.log(work);
