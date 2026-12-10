#!/usr/bin/env node
// qa/live-e2e/selftest.mjs — hat kendini sınar (born-red kanıtı).
//
// Her vaka, geçici bir run-dir'de fikstürü bozar ve `check.mjs`'in BEKLENEN sonucu
// verdiğini doğrular. Amaç: değerlendiricinin gerçekten kırmızıya döndüğünü göstermek;
// "her şeye PASS" diyen bir hat bu testte düşer.
//
// Kullanım: node qa/live-e2e/selftest.mjs          (scratch dizini: $WTG_LIVE_E2E_TMP ya da ~/.hermes/.../scratch)
// Çıkış kodu: 0 tüm beklentiler tuttu, 1 ters giden var.

import { spawnSync } from "node:child_process";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const checkScript = join(here, "check.mjs");
const fixtureAx = join(here, "fixtures", "ax-258-open.txt");
const fixtureFrame = join(here, "fixtures", "frame.png");
const tmpRoot = process.env.WTG_LIVE_E2E_TMP ?? join(homedir(), ".hermes", "profiles", "renderer-engineer", "cache", "scratch");

const fixture = await readFile(fixtureAx, "utf8");
const base = await mkdtemp(join(tmpRoot, "live-e2e-selftest-"));

async function run(name, { ax = fixture, expect = null, frame = true, omitAx = false }) {
  const dir = join(base, name);
  await import("node:fs/promises").then((fs) => fs.mkdir(dir, { recursive: true }));
  if (!omitAx) await writeFile(join(dir, "ax.txt"), ax);
  if (frame) await copyFile(fixtureFrame, join(dir, "frame.png"));
  if (expect) await writeFile(join(dir, "expect.json"), `${JSON.stringify(expect, null, 2)}\n`);
  const proc = spawnSync(process.execPath, [checkScript, dir], { encoding: "utf8" });
  const result = JSON.parse(await readFile(join(dir, "result.json"), "utf8"));
  return { code: proc.status, stdout: proc.stdout + proc.stderr, result, dir };
}

const cases = [
  {
    name: "00-fixture",
    why: "fikstür (2.58 canlı, açık) → PASS",
    input: {},
    expectVerdict: "PASS",
    expectCode: 0,
  },
  {
    name: "01-missing-neighbors-line",
    why: "`37 düğme Komşular` satırı silinmiş → FAIL (actions)",
    input: { ax: fixture.replace(/^37 düğme Komşular\n/m, "") },
    expectVerdict: "FAIL",
    expectCode: 1,
    expectFailed: ["actions"],
    expectDetail: "neighbors",
  },
  {
    name: "02-missing-toggle-line",
    why: "raf düğmesi satırı silinmiş → FAIL (toggle)",
    input: { ax: fixture.replace(/^29 düğme \(expanded\) Bir kademe kapat\n/m, "") },
    expectVerdict: "FAIL",
    expectCode: 1,
    expectFailed: ["scenario", "toggle"],
  },
  {
    name: "03-missing-genre-chip",
    why: "tür düğmesi (Help: Source) satırı silinmiş → FAIL (genre)",
    input: { ax: fixture.replace(/^26 düğme Electronica Help:.*\n/m, "") },
    expectVerdict: "FAIL",
    expectCode: 1,
    expectFailed: ["genre", "conflict"],
  },
  {
    name: "04-neighbor-expectation",
    why: "expect.json 5 komşu bekliyor ama dökümde 0 → FAIL (neighbors)",
    input: { expect: { scenario: "open", neighbors: 5 } },
    expectVerdict: "FAIL",
    expectCode: 1,
    expectFailed: ["neighbors"],
  },
  {
    name: "05-no-frame",
    why: "kare yok → FAIL (frame); kanıtsız PASS yok",
    input: { frame: false },
    expectVerdict: "FAIL",
    expectCode: 1,
    expectFailed: ["frame"],
  },
  {
    name: "06-no-ax",
    why: "AX dökümü yok (izinsiz yakalama) → UNVERIFIED, sahte PASS yok",
    input: { omitAx: true },
    expectVerdict: "UNVERIFIED",
    expectCode: 2,
    expectFailed: ["ax"],
  },
  {
    name: "07-definition-conflict",
    why: '"Urban contemporary" tanımı Hip-Hop düğmesiyle → FAIL (conflict)',
    input: {
      ax: [
        "26 düğme Hip-Hop Help: … Source: Discogs",
        "29 düğme (expanded) Bir kademe kapat",
        "36 düğme Parça radyosu",
        "37 düğme Komşular",
        "38 düğme Tür kartı",
        "44 metin Urban contemporary is a radio format that includes hip hop, R&B and dance music.",
      ].join("\n"),
    },
    expectVerdict: "FAIL",
    expectCode: 1,
    expectFailed: ["conflict"],
  },
];

let bad = 0;
for (const item of cases) {
  const outcome = await run(item.name, item.input);
  const failed = outcome.result.checks.filter((c) => c.status !== "PASS").map((c) => c.id);
  const problems = [];
  if (outcome.result.verdict !== item.expectVerdict) problems.push(`verdict=${outcome.result.verdict} beklenen=${item.expectVerdict}`);
  if (outcome.code !== item.expectCode) problems.push(`exit=${outcome.code} beklenen=${item.expectCode}`);
  if (item.expectFailed && JSON.stringify(failed) !== JSON.stringify(item.expectFailed)) problems.push(`kırmızı=${JSON.stringify(failed)} beklenen=${JSON.stringify(item.expectFailed)}`);
  if (item.expectDetail) {
    const line = outcome.result.checks.find((c) => c.id === item.expectFailed[0]);
    if (!String(line?.detail).includes(item.expectDetail)) problems.push(`ayrıntı "${item.expectDetail}" yok: ${line?.detail}`);
  }
  if (problems.length) {
    bad++;
    console.error(`✗ ${item.name} — ${item.why}\n    ${problems.join("\n    ")}`);
    if (outcome.stdout.trim()) console.error(`    check çıktısı: ${outcome.stdout.trim().split("\n").join("\n    ")}`);
  } else {
    console.log(`✓ ${item.name}: ${outcome.result.verdict} (exit ${outcome.code}) — ${item.why}`);
  }
}

await rm(base, { recursive: true, force: true });
console.log(bad ? `\nselftest: ${bad}/${cases.length} vaka beklenenden farklı` : `\nselftest: ${cases.length}/${cases.length} vaka beklendiği gibi (born-red kanıtlı)`);
process.exit(bad ? 1 : 0);
