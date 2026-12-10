#!/bin/zsh
# Copy this card's changed files onto a clean HEAD worktree and run the FULL
# suite there — the other lane's uncommitted sources stay out of the verdict.
set -eu
SRC=${WTG_SRC:-$HOME/wtg-s12}
DST=$SRC/.scratch/head-baseline
cd "$SRC"
for f in src/shelf.ts src/shelf.scss src/flyout-columns.ts src/flyout-columns.scss \
  src/__tests__/shelf-layout.test.mjs src/__tests__/shelf-state.test.mjs \
  src/__tests__/shelf-reason.test.mjs src/__tests__/flyout-261.test.mjs \
  src/__tests__/flyout-columns.test.mjs src/__tests__/columns-278.test.mjs \
  src/__tests__/interaction-contract.test.mjs src/__tests__/wtg-now-playing-dom.test.mjs \
  src/__tests__/design-283.test.mjs qa/flyout-259.mjs qa/interaction-282.mjs \
  qa/design-283.mjs qa/discovery-headless.mjs; do
  mkdir -p "$DST/$(dirname "$f")"
  cp "$SRC/$f" "$DST/$f"
done
cd "$DST"
npm run build-local >/dev/null 2>&1
npm test 2>&1 | tail -12
