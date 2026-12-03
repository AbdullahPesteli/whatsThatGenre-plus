import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, cpSync, readFileSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';

const repo = resolve(import.meta.dirname, '..');
const dest = resolve(process.argv[2] ?? '.scratch/density-mutants');
mkdirSync(dest, { recursive: true });
const scratch = mkdtempSync(join(dest, 'build-'));
try {
  for (const path of ['src','package.json','manifest.json','tsconfig.json']) {
    cpSync(join(repo,path),join(scratch,path),{recursive:true});
  }
  symlinkSync(join(repo,'node_modules'),join(scratch,'node_modules'),'dir');
  const cases = [
    ['listener-hidden','src/claude-surfaces.scss','  .wtg-info-artist-tile {','  .wtg-info-artist .wtg-design-meta { display: none; }\n  .wtg-info-artist-tile {',/6 visible listener rows required/],
    ['radio-in-tile','src/app.tsx','    tile.append(a);','    tile.append(a, document.querySelector(".wtg-info-radio")!.cloneNode(true));',/no Radio node inside artist tile/],
  ];
  for (const [name, path, original, change, reason] of cases) {
    const file = join(scratch,path);
    const clean = readFileSync(file,'utf8');
    assert.equal(clean.split(original).length,2,`${name}: ambiguous mutation point`);
    writeFileSync(file,clean.replace(original,change));
    try {
      const build = spawnSync('npm',['run','build-local'],{cwd:scratch,encoding:'utf8'});
      assert.equal(build.status,0,build.stdout+build.stderr);
      const env = {...process.env, WTG_QA_DENSITY:'1', WTG_QA_DIST:join(scratch,'dist/whatsThatGenre-plus.js')};
      const qa = spawnSync(process.execPath,['qa/discovery-headless.mjs',join(dest,name)],{cwd:repo,env,encoding:'utf8',timeout:60000});
      const log = qa.stdout+qa.stderr;
      writeFileSync(join(dest,`${name}.log`),log);
      assert.equal(qa.status,1,log);
      assert.match(log,reason);
      console.log(`${name}: KIRMIZI (exit 1; ${reason.source})`);
    } finally { writeFileSync(file,clean); }
  }
} finally { rmSync(scratch,{recursive:true,force:true}); }
