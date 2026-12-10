/**
 * 2.95 — dist/ın tazeliği KAPIDIR.
 *
 * Canlı ölçüm (yayın kartı `t_996cd45c`, `RELEASE-294.md`): izlenen
 * `dist/whatsThatGenre-plus.js` 7854c35'ten (2.90) beri yeniden derlenmemişti,
 * yani Chromium testleri **2.90 kodunu** ölçtü — 2.91–2.94'ün 551/551'i eski
 * dist'le alınmıştı. Taze dist ile aynı ağaçta iki test kırmızıydı.
 *
 * Kural: testlerin yüklediği bundle, depodaki kaynağın kendisinden derlenmiş
 * olmak zorunda. `pretest` her koşuda `dist/`i tazeler; bu test de taze bir
 * derlemenin depodakiyle BAYT BAYT aynı olduğunu doğrular — yani `pretest`
 * atlanırsa (ya da CI'da başka bir yol dist'i eskitirse) kırmızı olur.
 *
 * Born-red: 2.90 dist'i (7854c35) depoda dururken bu test kırmızı.
 * Mutant: dist'i bir bayt değiştir → kırmızı (aşağıda `mutant` testi).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const scratch = path.join(root, ".scratch");
const DIST = path.join(root, "dist/whatsThatGenre-plus.js");

/** A fresh compile of today's source, in a throwaway directory. */
function freshBundle(label) {
  mkdirSync(scratch, { recursive: true });
  const out = path.join(scratch, `dist-${label}`);
  rmSync(out, { recursive: true, force: true });
  const built = spawnSync(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["spicetify-creator", `--out=${out}`, "--minify"],
    {
      cwd: root,
      encoding: "utf8",
      timeout: 120_000,
      env: { ...process.env, TMPDIR: scratch },
    },
  );
  const file = path.join(out, "whatsThatGenre-plus.js");
  let bytes;
  try {
    bytes = readFileSync(file);
  } catch {
    assert.fail(
      `the bundle was not produced (${label}): ${built.stderr || built.stdout}`,
    );
  }
  return bytes;
}

test("dist/ bugünkü kaynaktan derlenmiş (bayt bayt)", () => {
  const fresh = freshBundle("guard");
  const shipped = readFileSync(DIST);
  assert.equal(
    shipped.length,
    fresh.length,
    "dist/whatsThatGenre-plus.js is stale: `npm run build-local` and commit it " +
      "(Chromium tests load this file, so a stale dist tests yesterday's code)",
  );
  assert.ok(
    shipped.equals(fresh),
    "dist/whatsThatGenre-plus.js differs from a fresh build of src/ (stale dist)",
  );
});

test("mutant: eski bir dist baytı bu kapıyı kırmızıya çevirir", () => {
  // The guard must be able to fail: a bundle with one changed byte is what a
  // stale dist effectively is.
  const fresh = freshBundle("mutant");
  const tampered = Buffer.from(fresh);
  tampered[tampered.length - 2] ^= 0x01;
  assert.ok(
    !tampered.equals(fresh),
    "the mutant bundle must differ from the fresh one",
  );
  // The real dist is the fresh one here (pretest just built it): the mutant is
  // rejected by the same comparison the guard makes.
  const shipped = readFileSync(DIST);
  assert.ok(shipped.equals(fresh), "control: the shipped dist is fresh");
  assert.ok(!shipped.equals(tampered), "mutant: an off-by-one-byte dist fails");
});
