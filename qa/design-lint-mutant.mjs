import assert from "node:assert/strict";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const target = mkdtempSync(join(process.cwd(), ".spacing-mutant-"));
try {
  cpSync("src", join(target, "src"), { recursive: true });
  const path = join(target, "src/styles.scss");
  const source = readFileSync(path, "utf8");
  const declaration =
    ".genre-more-popover button {\n  border: 0;\n  padding: 8px 12px;";
  assert.equal(source.split(declaration).length, 2);
  writeFileSync(
    path,
    source.replace(declaration, declaration.replace("8px", "7px")),
  );
  const result = spawnSync(
    "npm",
    ["run", "design-lint", "--", "--root", target],
    { encoding: "utf8" },
  );
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /\[spacing\].*\.genre-more-popover button padding: 7px 12px/,
  );
  assert.equal(readFileSync("src/styles.scss", "utf8"), source);
} finally {
  rmSync(target, { recursive: true, force: true });
}
