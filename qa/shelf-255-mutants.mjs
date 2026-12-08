// Each mutant is a real build of a one-line product change; the shelf contract
// must go red on it. Usage: node qa/shelf-255-mutants.mjs <new-directory>
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '_tmp/shelf-255-mutants');
mkdirSync(root, {recursive:true});
for (const [name,file,from,to,cases,expected] of [
  // The shelf floats over the page, at the same spot, instead of taking a grid row.
  ['overlay','src/shelf.scss','  grid-area: global-nav;\n  align-self: start;\n  margin-block-start: calc(48px + var(--panel-gap, 8px));\n  margin-block-end: calc(var(--panel-gap, 8px) * -1);\n  margin-inline: calc(var(--panel-gap, 8px) * -1);','  position: absolute;\n  z-index: 9;\n  inset: calc(48px + var(--panel-gap, 8px) * 3) 0 auto;','layout',/main is pushed below the shelf/],
  // The level is no longer written.
  ['no-write','src/shelf.ts','      storage()?.setItem(SHELF_STATE_KEY, state);\n','','state',/open survives reload/],
  // The level is written but never read back.
  ['no-read','src/shelf.ts','    if (LEVELS.includes(saved)) state = saved;\n','','state',/open survives reload/],
  // A pinned shelf may come back closed.
  ['pin-ignored','src/shelf.ts','  if (pinned && state === "collapsed") state = "open";\n  return { state, pinned };','  return { state, pinned };','state',/a pinned shelf never restores closed/],
  // Esc closes everything at once.
  ['esc-all','src/shelf.ts','    set(closeOne(state), true);\n  });\n  toggle','    set("collapsed", true);\n  });\n  toggle','state',/Esc ladder/],
  // The keyboard ring goes back to the text colour.
  ['white-ring','src/shelf.scss','  outline: 2px solid #e5484d;\n  outline-offset: 2px;','  outline: 2px solid currentColor;\n  outline-offset: 2px;','keyboard',/red 2px ring, no white outline/],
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
    env:{...process.env, WTG_QA_SHELF:'1', WTG_QA_SHELF_CASES:cases, WTG_QA_SHELF_WRITE:'', WTG_QA_DIST:join(dir,'dist/whatsThatGenre-plus.js')},encoding:'utf8',
  });
  writeFileSync(join(dir,'result.log'),probe.stdout+probe.stderr);
  assert.equal(probe.status,1,`${name} stayed green\n`+probe.stdout+probe.stderr);
  assert.match(probe.stderr,expected,name);
  console.log(`${name}: KIRMIZI — ${probe.stderr.match(expected)[0]}`);
}
