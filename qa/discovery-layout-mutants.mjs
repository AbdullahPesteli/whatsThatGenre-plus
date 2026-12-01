import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const original = readFileSync('dist/whatsThatGenre-plus.js', 'utf8');
const scratch = mkdtempSync(resolve('.scratch', 'layout-mutants-'));
for (const {name, pattern, replacement, evidence} of [
  {name:'restore-zero-followers',pattern:/(\w+)=(\w+)\?(\w+)\.format\(\2\)\.replace(?=[^;]{1,120}follower)/,replacement:'$1=null!=$2?$3.format($2).replace',evidence:/Spotify · 0 takipçi/},
  {name:'scroll-disabled',pattern:'overflow-y:auto;overscroll-behavior-y:contain',replacement:'overflow-y:hidden;overscroll-behavior-y:contain',evidence:/"scrolled":0.*"overflow":"hidden"/},
  {name:'unbounded-height',pattern:'max-height:calc(100vh - 48px)',replacement:'max-height:none',evidence:/"panelHeight":(?:700|826)/},
]) {
  const matches = pattern instanceof RegExp
    ? [...original.matchAll(new RegExp(pattern, 'g'))].length
    : original.split(pattern).length - 1;
  assert.equal(matches,1,String(pattern));
  const bundle = join(scratch, `${name}.js`);
  writeFileSync(bundle, original.replace(pattern, replacement));
  const run = spawnSync(process.execPath, ['qa/discovery-headless.mjs',join(scratch,name)], {encoding:'utf8',timeout:50000,env:{...process.env,WTG_QA_DIST:bundle}});
  assert.equal(run.status,1,run.stderr || String(run.error));
  assert.match(run.stderr,/AssertionError/);
  assert.match(run.stderr,evidence);
  console.log(`${name}: KIRMIZI`);
}
