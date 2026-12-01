import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';

const root = process.cwd();
const scratch = resolve('.scratch');
mkdirSync(scratch,{recursive:true});
const work = mkdtempSync(join(scratch,'sidebar-mutants-'));
const style = 'src/artist-panel.scss';
const cases = [
  ['control','all'],
  ['no-gutter','geometry',style,'column-gap: 12px;','column-gap: 0;','Gutter: DOM kenarları'],
  ['bottom','geometry',style,
    'grid-template-columns: minmax(0, 1fr) 340px;',
    'grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);',
    'Panel alt değil, sağ kolon'],
  ['uncapped','geometry','src/styles.scss',
    'height: min(760px, max(0px, calc(100vh - 48px)));\n  max-height: max(0px, calc(100vh - 48px));',
    'height: 1000px; max-height: none;',
    'Viewport yükseklik tavanı'],
  ['no-trap','focus','src/app.tsx',
    'event.key === "Tab"', 'event.key === "NeverTab"',
    'Tab panel içinde'],
  ['no-scrim','drawer',style,
    'background: rgba(0, 0, 0, 0.45);','background: transparent;',
    'Drawer karartması'],
];
for (const [name, scenario, file, before, after, failure] of cases) {
  const cwd = join(work,name);
  mkdirSync(cwd);
  cpSync('src',join(cwd,'src'),{recursive:true});
  for (const metadata of ['package.json','tsconfig.json']) cpSync(metadata,join(cwd,metadata));
  symlinkSync(resolve('node_modules'),join(cwd,'node_modules'),'dir');
  if (file) {
    const path = join(cwd,file), source = readFileSync(path,'utf8');
    assert.equal(source.split(before).length,2,`unique mutation: ${name}`);
    cpSync(path,`${path}.orig`);
    writeFileSync(path,source.replace(before,after));
  }
  const build = spawnSync('npm',['run','build-local'],{cwd,encoding:'utf8',timeout:30000});
  assert.equal(build.status,0,build.stdout+build.stderr);
  const bundle = join(cwd,'dist/whatsThatGenre-plus.js');
  if (!failure) assert.ok(readFileSync(bundle).equals(readFileSync('dist/whatsThatGenre-plus.js')),'control is byte-identical');
  const run = spawnSync(process.execPath,['qa/discovery-headless.mjs',join(cwd,'out')],{
    cwd:root,encoding:'utf8',timeout:30000,env:{...process.env,WTG_QA_SIDEBAR:scenario,WTG_QA_DIST:bundle},
  });
  const log = run.stdout+run.stderr;
  writeFileSync(join(cwd,'result.log'),log);
  assert.equal(run.status,failure ? 1 : 0,log);
  if (failure) assert.ok(log.includes(failure),log);
  console.log(`${name}: exit ${run.status}${failure ? ` (${failure})` : ' (byte-identical)'}`);
}
console.log(work);
