import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const run = promisify(execFile);

/**
 * qa/discovery-headless.mjs links to Chromium through the readiness line Chrome
 * prints on stderr («DevTools listening on ws://…»). Before 2.98.2 it polled the
 * DevToolsActivePort file and sat there silently for 30 s when the file never
 * appeared — the CI red the shelf contract kept producing (three times). These
 * cases pin the two guarantees that replaced that wait: a browser that dies at
 * once fails the run immediately with its exit code and stderr, and a browser
 * that lives but never prints the line fails at a bounded ceiling instead of
 * waiting forever.
 */

const scratch = resolve(".scratch", "headless-launch");

/** A stand-in executable that plays a broken Chromium. */
async function fakeChrome(name, body) {
  await mkdir(scratch, { recursive: true });
  const file = join(scratch, `${name}-${process.pid}.sh`);
  await writeFile(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return file;
}

async function launchSuite(chrome, env = {}) {
  const out = join(scratch, `out-${process.pid}`);
  const started = Date.now();
  const options = {
    timeout: 60_000,
    env: { ...process.env, CHROME: chrome, ...env },
  };
  try {
    const { stdout, stderr } = await run(
      process.execPath,
      ["qa/discovery-headless.mjs", out],
      options,
    );
    return { code: 0, stdout, stderr, ms: Date.now() - started };
  } catch (error) {
    return {
      code: error.code,
      stdout: error.stdout ?? "",
      stderr: error.stderr ?? "",
      ms: Date.now() - started,
    };
  }
}

test("headless launch: a browser that dies at once fails fast with its code and stderr", async () => {
  const chrome = await fakeChrome(
    "dies",
    'echo "FATAL: the browser refused to start" >&2\nexit 7',
  );
  const result = await launchSuite(chrome);
  assert.notEqual(result.code, 0);
  assert.ok(result.ms <= 5000, `gave up after ${result.ms} ms`);
  // The exit code is named, and the browser's own last words come with it.
  assert.match(
    result.stderr,
    /Chromium exited before its debugging endpoint was ready \(code 7/,
  );
  assert.match(result.stderr, /FATAL: the browser refused to start/);
});

test("headless launch: a browser alive but silent fails at the ceiling, not forever", async () => {
  const chrome = await fakeChrome("silent", "exec sleep 30");
  const result = await launchSuite(chrome, {
    WTG_QA_LAUNCH_TIMEOUT_MS: "600",
  });
  assert.notEqual(result.code, 0);
  assert.ok(result.ms <= 15_000, `gave up after ${result.ms} ms`);
  assert.match(result.stderr, /printed no «DevTools listening on …» line/);
  assert.match(result.stderr, /process alive but silent/);
});
