import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '_tmp/capsule-mutants');
mkdirSync(root, {recursive:true});
for (const [name,file,from,to,expected] of [
  ['third-tag','src/layout.ts','const limit = 2;','const limit = 3;',/capsule third tag @ 1280/],
  ['narrow-text','src/app.tsx','Boolean(capsule && matchMedia("(width < 900px)").matches)','false',/source mode @ 760/],
]) {
  const dir = join(root,name);
  mkdirSync(dir);
  cpSync('src',join(dir,'src'),{recursive:true});
  for (const file of ['package.json','tsconfig.json']) cpSync(file,join(dir,file));
  symlinkSync(resolve('node_modules'),join(dir,'node_modules'),'dir');
  const path = join(dir,file);
  const text = readFileSync(path,'utf8');
  assert.equal(text.split(from).length,2,`unique mutation anchor: ${name}`);
  writeFileSync(path,text.replace(from,to));
  const build = spawnSync('npm',['run','build-local'],{cwd:dir,encoding:'utf8'});
  assert.equal(build.status,0,build.stdout+build.stderr);
  const probe = spawnSync(process.execPath,['qa/discovery-headless.mjs',dir],{
    env:{...process.env, WTG_QA_CAPSULE:'1', WTG_QA_DIST:join(dir,'dist/whatsThatGenre-plus.js')},encoding:'utf8',
  });
  writeFileSync(join(dir,'result.log'),probe.stdout+probe.stderr);
  assert.equal(probe.status,1,probe.stdout+probe.stderr);
  assert.match(probe.stderr,expected);
  console.log(`${name}: KIRMIZI — ${expected.source}`);
}
