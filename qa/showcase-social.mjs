// Renders docs/social-preview.png from qa/showcase-258/social.html, which
// embeds the S2 shelf frame. Headless Chrome only; no window, no GUI.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const scratch = resolve('.scratch');
const dir = await mkdtemp(join(scratch, 'wtg-social-'));
const out = resolve(process.argv[2] ?? 'docs/social-preview.png');
const page = 'file://' + resolve('qa/showcase-258/social.html');

const child = spawn(chrome, [
  '--headless=new',
  '--mute-audio',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-background-networking',
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  '--window-size=1280,640',
  `--user-data-dir=${dir}`,
  `--screenshot=${out}`,
  page,
], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, TMPDIR: scratch } });

let diagnostics = '';
child.stderr.on('data', (chunk) => { diagnostics += chunk; });
const [code] = await once(child, 'exit');
await rm(dir, { recursive: true, force: true });
if (code !== 0) throw new Error(`chrome exited ${code}: ${diagnostics.slice(0, 400)}`);
const { size } = await stat(out);
console.log(`social-preview: ${out} ${size} bytes`);
