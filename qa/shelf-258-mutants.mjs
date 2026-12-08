// Each mutant is a real build of a one-line product change; the 2.58 Esc
// layering contract must go red on it. Usage: node qa/shelf-258-mutants.mjs <dir>
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, symlinkSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '_tmp/shelf-258-mutants');
mkdirSync(root, { recursive: true });
for (const [name, from, to, expected] of [
  // The shelf stops checking what sits above it: one Esc closes both layers.
  ['no-layer-check', '    if (layerAbove()) return;\n', '', /modal Esc must not close the shelf/],
  // The +N popover drops out of the layer list: Esc closes the popover and the shelf.
  ['popover-not-a-layer', '  ".genre-more-popover",\n', '', /popover Esc must not close the shelf/],
]) {
  const dir = join(root, name);
  mkdirSync(dir);
  cpSync('src', join(dir, 'src'), { recursive: true });
  for (const extra of ['package.json', 'tsconfig.json']) cpSync(extra, join(dir, extra));
  symlinkSync(resolve('node_modules'), join(dir, 'node_modules'), 'dir');
  const path = join(dir, 'src/shelf.ts');
  const text = readFileSync(path, 'utf8');
  assert.equal(text.split(from).length, 2, `unique mutation anchor: ${name}`);
  writeFileSync(path, text.replace(from, to));
  const build = spawnSync('npm', ['run', 'build-local'], { cwd: dir, encoding: 'utf8' });
  assert.equal(build.status, 0, build.stdout + build.stderr);
  const probe = spawnSync(process.execPath, ['qa/discovery-headless.mjs', join(dir, 'evidence')], {
    env: { ...process.env, WTG_QA_SHELF_ESC: '1', WTG_QA_DIST: join(dir, 'dist/whatsThatGenre-plus.js') },
    encoding: 'utf8',
  });
  writeFileSync(join(dir, 'result.log'), probe.stdout + probe.stderr);
  assert.equal(probe.status, 1, `${name} stayed green\n` + probe.stdout + probe.stderr);
  assert.match(probe.stderr, expected, name);
  console.log(`${name}: KIRMIZI — ${probe.stderr.match(expected)[0]}`);
}
