import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync,mkdirSync,mkdtempSync,readFileSync,symlinkSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';

const scratch=resolve('.scratch');
mkdirSync(scratch,{recursive:true});
const work=mkdtempSync(join(scratch,'panel-click-mutants-'));
const cases=[
  ['control',null,null,null],
  ['bubble','    event.stopPropagation();\n    if (debug) debug.click++;','    if (debug) debug.click++;','steady','Benzer satır paneli kapattı'],
  ['early-return','    if (!open) return;\n    const wasCustom','    if (!open || !current()) return;\n    const wasCustom','click-detach','Benzer satır yeni başlığı çizmedi'],
  ['one-sample','      else if (++missing === 2) retire("popup-detached");\n    }, 500);\n  }\n  if (tasting)', '      else if (++missing === 1) retire("popup-detached");\n    }, 500);\n  }\n  if (tasting)','sample','Tek kopuk ölçüm paneli kapattı'],
];
for (const [name,before,after,scenario,message] of cases) {
  const cwd=join(work,name);
  mkdirSync(cwd);
  for (const path of ['src','package.json','tsconfig.json']) cpSync(path,join(cwd,path),{recursive:true});
  symlinkSync(resolve('node_modules'),join(cwd,'node_modules'),'dir');
  if (before) {
    const file=join(cwd,'src/app.tsx');
    cpSync(file,`${file}.orig`);
    const source=readFileSync(file,'utf8');
    assert.equal(source.split(before).length,2,`Tek mutant noktası: ${name}`);
    writeFileSync(file,source.replace(before,after));
  }
  const build=spawnSync('npm',['run','build-local'],{cwd,encoding:'utf8',timeout:30000,env:{...process.env,TMPDIR:scratch}});
  assert.equal(build.status,0,build.stdout+build.stderr);
  const dist=join(cwd,'dist/whatsThatGenre-plus.js');
  if (!before) assert.ok(readFileSync(dist).equals(readFileSync('dist/whatsThatGenre-plus.js')),'Kontrol dist bayt bayt aynı');
  const env={...process.env,WTG_QA_PANEL_CLICK:'1',WTG_QA_CLICK_NO_IMAGES:'1',WTG_QA_DIST:dist};
  if (scenario) env.WTG_QA_CLICK_CASE=scenario;
  else delete env.WTG_QA_CLICK_CASE;
  const run=spawnSync(process.execPath,['qa/discovery-headless.mjs',join(cwd,'out')],{encoding:'utf8',timeout:45000,env});
  const log=run.stdout+run.stderr;
  writeFileSync(join(cwd,'result.log'),log);
  assert.equal(run.status,message ? 1 : 0,log);
  if (message) assert.ok(log.includes(`FAIL ${scenario}: ${message}`),log);
  console.log(`${name}: exit ${run.status} · ${message ?? 'bayt bayt aynı; kabul yeşil'}`);
}
