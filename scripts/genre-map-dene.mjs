import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

// Isolated, muted headless fixture; does not read the user's Spotify session.
const root = fileURLToPath(new URL('../', import.meta.url));
const dest = resolve(process.argv[2] ?? `${root}qa`);
const run = spawnSync(process.execPath, ['qa/discovery-headless.mjs', dest], {
  cwd: root,
  env: {...process.env, WTG_QA_GENRE_MAP:process.env.WTG_QA_GENRE_MAP || 'batch', WTG_QA_POINTER:'1'},
  stdio:'inherit',
  timeout:900_000,
});
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;
