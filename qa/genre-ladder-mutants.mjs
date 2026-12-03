import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const scratch = resolve('.scratch');
await mkdir(scratch, {recursive:true});
const root = await mkdtemp(join(scratch, 'genre-ladder-mutants-'));
const variants = 'sources/genre-variants.ts';
const mutants = [
  ['parentheses', variants, 'const clean = cleanGenreTitle(original);', 'const clean = original;', '^variant order: Thank You'],
  ['album', 'utils.ts', '        track.album &&\n        sourceAllowed', '        false &&\n        track.album &&\n        sourceAllowed', '^album:'],
  ['artist', 'utils.ts', '      if (!result)\n        result = await stage(1500', '      if (false && !result)\n        result = await stage(1500', '^artist: weighted'],
  ['order', variants, 'return candidates.flatMap', 'return candidates.reverse().flatMap', '^variant order: Thank You'],
];
for (const [name, file, old, replacement, pattern] of [['control'], ...mutants]) {
  const dir = join(root, name);
  await cp('src', dir, {recursive:true});
  if (file) {
    const path = join(dir, file);
    const text = await readFile(path, 'utf8');
    assert.equal(text.split(old).length, 2, `${name}: unique anchor`);
    await writeFile(`${path}.original`, text);
    await writeFile(path, text.replace(old, replacement));
  }
  const args = ['--test', '--test-reporter=tap', ...(pattern ? [`--test-name-pattern=${pattern}`] : []), 'src/__tests__/genre-ladder.test.mjs'];
  const run = spawnSync(process.execPath, args, {encoding:'utf8', env:{...process.env, WTG_LADDER_SRC:dir}});
  const log = run.stdout + run.stderr;
  await writeFile(join(root, `${name}.log`), log);
  assert.equal(run.status, file ? 1 : 0, log);
  if (file) {
    assert.match(log, /code: 'ERR_ASSERTION'/);
    assert.match(log, /# fail 1\b/);
  }
  console.log(`${name}: ${file ? 'KIRMIZI' : 'YEŞİL'}`);
}
console.log(root);
