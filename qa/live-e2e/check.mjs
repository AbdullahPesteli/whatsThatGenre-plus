#!/usr/bin/env node
// qa/live-e2e/check.mjs — AX dökümü + kare → PASS/FAIL değerlendirici.
//
// Kullanım:
//   node qa/live-e2e/check.mjs <run-dir> [--expect <expect.json>]
//   node qa/live-e2e/check.mjs --ax <ax.txt> --frame <frame.png> --out <dir>
//
// <run-dir>: içinde `ax.txt` + `frame.png` (+ opsiyonel `expect.json`) olan dizin.
// Çıktı: <run-dir|--out>/result.md + result.json. Konsola tek satır özet yazar.
// Çıkış kodu: 0 PASS, 1 FAIL, 2 UNVERIFIED, 64 kullanım hatası.
//
// expect.json (opsiyonel, hepsi opsiyonel alanlar):
//   { "scenario": "open" | "deep" | "collapsed", "neighbors": 5 }
// AX izni yoksa ya da yakalama yapılmadıysa sonuç UNVERIFIED kalır — sahte PASS üretilmez.

import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { basename, join, resolve } from "node:path";
import { parseAx, observe, evaluate, renderResult, verdict, pngInfo } from "./core.mjs";

const EXIT = { PASS: 0, FAIL: 1, UNVERIFIED: 2 };

function usage(message) {
  if (message) console.error(`check: ${message}`);
  console.error("kullanım: node qa/live-e2e/check.mjs <run-dir> | --ax <ax.txt> --frame <frame.png> --out <dir>");
  process.exit(64);
}

function parseArgs(argv) {
  const args = { positional: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const item = argv[i];
    if (item.startsWith("--")) {
      const key = item.slice(2);
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) usage(`${item} için değer yok`);
      args.flags[key] = value;
      i++;
    } else args.positional.push(item);
  }
  return args;
}

async function inspectFrame(path) {
  try {
    const info = await stat(path);
    if (!info.isFile()) return { path, exists: false };
    const bytes = await readFile(path);
    return { path, exists: true, sha256: createHash("sha256").update(bytes).digest("hex"), ...pngInfo(bytes) };
  } catch {
    return { path, exists: false };
  }
}

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw new Error(`${path}: geçersiz JSON — ${error.message}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const runDir = args.positional[0] ?? args.flags.out;
  if (!runDir && !args.flags.ax) usage("run-dir ya da --ax/--out gerekli");
  if (args.positional.length > 1) usage("tek run-dir alınır");

  const axPath = args.flags.ax ? resolve(args.flags.ax) : join(resolve(runDir), "ax.txt");
  const framePath = args.flags.frame ? resolve(args.flags.frame) : join(resolve(runDir), "frame.png");
  const expectPath = args.flags.expect ? resolve(args.flags.expect) : join(resolve(runDir), "expect.json");
  const outDir = resolve(args.flags.out ?? runDir);
  const label = basename(resolve(args.flags.out ?? runDir));

  const expect = await readJson(expectPath);
  let axText = null;
  try {
    axText = await readFile(axPath, "utf8");
  } catch {
    axText = null;
  }
  const frame = await inspectFrame(framePath);
  const obs = axText === null ? null : observe(parseAx(axText));
  if (obs) obs.source = "ax";

  const checks = evaluate(obs, { expect, frame, source: "ax" });
  const axSha256 = axText === null ? null : createHash("sha256").update(axText).digest("hex");
  const { markdown, overall } = renderResult({
    runDir: label,
    source: "ax",
    obs,
    checks,
    frame,
    expect,
    extra: { axSha256, note: axText === null ? `ax.txt okunamadı (${axPath})` : null },
  });

  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, "result.md"), markdown);
  await writeFile(
    join(outDir, "result.json"),
    `${JSON.stringify({ run: label, source: "ax", verdict: overall, generatedAt: new Date().toISOString(), inputs: { ax: axPath, axSha256, frame: framePath, frameSha256: frame.sha256 ?? null }, expect, observation: obs ? { ...obs, descriptions: obs.descriptions.length } : null, checks }, null, 2)}\n`,
  );

  const counts = ["PASS", "FAIL", "UNVERIFIED"].map((status) => `${checks.filter((c) => c.status === status).length} ${status}`).join(" / ");
  console.log(`check ${label}: ${overall} — ${counts} → ${join(outDir, "result.md")}`);
  for (const item of checks.filter((c) => c.status !== "PASS")) console.log(`  ${item.status} ${item.id}: ${item.detail}`);
  process.exit(EXIT[verdict(checks)]);
}

main().catch((error) => {
  console.error(`check: ${error.message}`);
  process.exit(64);
});
