// Each mutant is a real build of a one-line product change; the 2.56 row
// contract must go red on it. Usage: node qa/shelf-256-mutants.mjs <new-dir>
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '_tmp/shelf-256-mutants');
mkdirSync(root, { recursive: true });
for (const [name, file, from, to, expected] of [
  // The bordered pill loses its border: the row collapses to two levels.
  ['no-border', 'src/shelf.scss', '    border: 1px solid rgba(255, 255, 255, 0.16);\n    border-radius: 999px;\n    background: transparent;', '    border: 0;\n    border-radius: 999px;\n    background: transparent;', /Komşular has no 1px border/],
  // The source climbs back up to the neighbours' brightness.
  ['bright-source', 'src/shelf.scss', '    white-space: nowrap;\n    color: rgba(255, 255, 255, 0.5);\n  }\n', '    white-space: nowrap;\n    color: rgba(255, 255, 255, 0.9);\n  }\n', /source text alpha/],
  // The filled pill goes heavier than 10%.
  ['heavy-pill', 'src/shelf.scss', '    background: rgba(255, 255, 255, 0.1);\n    color: rgba(255, 255, 255, 0.96);', '    background: rgba(255, 255, 255, 0.24);\n    color: rgba(255, 255, 255, 0.96);', /genre pill background alpha/],
  // The source label gives up its micro tracking.
  ['loose-tracking', 'src/shelf.scss', '    letter-spacing: 0.08em;\n    text-transform: uppercase;\n    white-space: nowrap;', '    letter-spacing: 0.02em;\n    text-transform: uppercase;\n    white-space: nowrap;', /source letter-spacing/],
  // The group gap closes: Komşular sticks to the source.
  ['tight-source', 'src/shelf.scss', '    flex: 1;\n    min-width: 0;\n    gap: 10px;', '    flex: 1;\n    min-width: 0;\n    gap: 4px;', /Komşular → source gap/],
  // The strip loses its edge: the row sits flush on the panel again.
  ['flat-strip', 'src/shelf.scss', '  border-bottom: 1px solid rgba(255, 255, 255, 0.08);\n', '  border-bottom: 0;\n', /strip has no 1px bottom edge/],
  // The row stops centring its items in the 32 px band.
  ['top-aligned', 'src/shelf.scss', '.wtg-shelf-bar {\n  height: 32px;\n  display: flex;\n  align-items: center;', '.wtg-shelf-bar {\n  height: 32px;\n  display: flex;\n  align-items: flex-start;', /not centred in the band/],
]) {
  const dir = join(root, name);
  mkdirSync(dir);
  cpSync('src', join(dir, 'src'), { recursive: true });
  for (const extra of ['package.json', 'tsconfig.json']) cpSync(extra, join(dir, extra));
  symlinkSync(resolve('node_modules'), join(dir, 'node_modules'), 'dir');
  const path = join(dir, file);
  const text = readFileSync(path, 'utf8');
  assert.equal(text.split(from).length, 2, `unique mutation anchor: ${name}`);
  writeFileSync(path, text.replace(from, to));
  const build = spawnSync('npm', ['run', 'build-local'], { cwd: dir, encoding: 'utf8' });
  assert.equal(build.status, 0, build.stdout + build.stderr);
  const probe = spawnSync(process.execPath, ['qa/discovery-headless.mjs', join(dir, 'evidence')], {
    env: { ...process.env, WTG_QA_SHELF_ROW: '1', WTG_QA_DIST: join(dir, 'dist/whatsThatGenre-plus.js') },
    encoding: 'utf8',
  });
  writeFileSync(join(dir, 'result.log'), probe.stdout + probe.stderr);
  assert.equal(probe.status, 1, `${name} stayed green\n` + probe.stdout + probe.stderr);
  assert.match(probe.stderr, expected, name);
  console.log(`${name}: KIRMIZI — ${probe.stderr.match(expected)[0]}`);
}
