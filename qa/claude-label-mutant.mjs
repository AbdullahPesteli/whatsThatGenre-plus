import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const target = mkdtempSync(join(process.cwd(), '.label-mutant-'));
try {
  cpSync('src', join(target, 'src'), { recursive: true });
  const path = join(target, 'src/claude-surfaces.scss');
  const source = readFileSync(path, 'utf8');
  const anchor = ':is(.wtg-design-label, h3, h5) {\n    font-size: 11px;';
  assert.equal(source.split(anchor).length, 2);
  writeFileSync(path, source.replace(anchor, anchor.replace('11px', '13px')));
  const result = spawnSync(process.execPath, ['qa/design-lint.mjs', '--root', target], { encoding: 'utf8' });
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\[section-label\].*font-size: 13px/);
} finally {
  rmSync(target, { recursive: true, force: true });
}
