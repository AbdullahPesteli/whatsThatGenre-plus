import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = process.cwd();
const scratch = resolve('.scratch');
mkdirSync(scratch, {recursive:true});
const work = mkdtempSync(join(scratch,'typography-mutants-'));
const css = 'src/styles.scss';
const cases = [
  ['control'],
  ['bio-11', 'src/artist-panel.scss', '.wtg-artist-bio {', '.wtg-artist-bio { font-size: 11px;', ['Biyografi etiketin üst kademesinde (en az 2 px)', 'Biyografi']],
  ['no-outline', css, 'outline: 1px solid rgba(255, 255, 255, 0.55);', 'outline: none;', ['Seçili hücre: aria-current, çerçeve ve ✓']],
  ['no-check', css, 'content: "✓";', 'content: none;', ['Seçili hücre: aria-current, çerçeve ve ✓']],
  ['track-28', 'src/artist-panel.scss', 'height: 36px;\n    padding: 4px 8px;', 'height: 28px;\n    padding: 0 8px;', ['Satır/öğe yüksekliği: track']],
  ['label-50', css, '--wtg-info-label: rgb(255 255 255 / 65%);', '--wtg-info-label: rgb(255 255 255 / 50%);', ['Sol bölüm etiketleri', 'Panel bölüm etiketleri', 'Kaynak']],
];
for (const [name, file, before, after, expected] of cases) {
  const cwd = join(work,name);
  mkdirSync(cwd);
  cpSync('src',join(cwd,'src'),{recursive:true});
  for (const metadata of ['package.json','tsconfig.json']) cpSync(metadata,join(cwd,metadata));
  symlinkSync(resolve('node_modules'),join(cwd,'node_modules'),'dir');
  if (file) {
    const path = join(cwd,file), source = readFileSync(path,'utf8');
    assert.equal(source.split(before).length,2,`Unique mutation: ${name}`);
    cpSync(path,`${path}.orig`);
    writeFileSync(path,source.replace(before,after));
  }
  const build = spawnSync('npm',['run','build-local'],{cwd,encoding:'utf8',timeout:30000});
  assert.equal(build.status,0,build.stdout+build.stderr);
  const bundle = join(cwd,'dist/whatsThatGenre-plus.js'), out = join(cwd,'out');
  if (!expected) assert.ok(readFileSync(bundle).equals(readFileSync('dist/whatsThatGenre-plus.js')),'Control is byte-identical');
  const run = spawnSync(process.execPath,['qa/discovery-headless.mjs',out],{
    cwd:root,encoding:'utf8',timeout:30000,env:{...process.env,WTG_QA_TYPOGRAPHY:'mutant',WTG_QA_DIST:bundle},
  });
  const log = run.stdout+run.stderr;
  writeFileSync(join(cwd,'result.log'),log);
  assert.equal(run.status,expected ? 1 : 0,log);
  const {failures} = JSON.parse(readFileSync(join(out,'olcum.json'),'utf8'));
  for (const check of expected ?? []) assert.ok(failures.includes(check),log);
  console.log(`${name}: exit ${run.status} (${failures.join(' · ') || 'bayt bayt aynı'})`);
}
console.log(work);
