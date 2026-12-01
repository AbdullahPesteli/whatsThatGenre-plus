import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Mutate a disposable copy of the build, never the source tree or delivered dist.
const original = readFileSync('dist/whatsThatGenre-plus.js', 'utf8');
mkdirSync('.scratch', {recursive:true});
const dir = mkdtempSync(resolve('.scratch', 'disclosure-mutants-'));
const mutants = [
  ['no-scroll-into-view', /(?<=\.focus\(\{preventScroll:!0\}\),\w\)\))\.scrollIntoView\(\{block:"nearest"\}\)(?=\}\),\w\.before)/, '', /first new artist must be fully visible after a trusted pointer click/],
  ['single-state', /(?<=\.textContent=)\w\?\w\("Show less",\w\):\w/, '"+34 daha"', /the same disclosure must offer collapse/],
  ['no-inner-limit', /max-height:320px;overflow-y:auto/, 'max-height:none;overflow-y:auto', /long disclosure must cap and scroll its own grid/],
];
for (const [name, pattern, replacement, failure] of mutants) {
  assert.equal([...original.matchAll(new RegExp(pattern, 'g'))].length,1,`${name}: mutation must match exactly once`);
  const bundle = join(dir,`${name}.js`);
  writeFileSync(bundle,original.replace(pattern,replacement));
  const run = spawnSync(process.execPath,['qa/discovery-headless.mjs',join(dir,name)],{
    encoding:'utf8',timeout:40000,env:{...process.env,WTG_QA_DISCLOSURE:'1',WTG_QA_DIST:bundle},
  });
  writeFileSync(join(dir,`${name}.log`),`${run.stdout ?? ''}\n${run.stderr ?? ''}`);
  assert.equal(run.status,1,run.stderr || String(run.error));
  assert.match(run.stderr,/AssertionError/);
  assert.match(run.stderr,failure);
  console.log(`${name}: KIRMIZI (${failure.source})`);
}
console.log(dir);
