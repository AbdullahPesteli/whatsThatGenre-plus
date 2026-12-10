#!/bin/zsh
set -u
SCRATCH=".scratch/mutants"
cp src/shelf.ts "$SCRATCH/shelf.ts.bak"
perl -0pi -e 's/(\s+)item\.append\(slot, text\);/$1item.append(slot, text);\n    if (track.duration !== undefined) item.append(el("span", "wtg-shelf-du", String(track.duration)));/' src/shelf.ts
out=$(node --test --test-concurrency=1 src/__tests__/design-283.test.mjs 2>&1)
if echo "$out" | grep -q "fail 0"; then echo "MUTANT M3: GREEN (unexpected)"; else echo "MUTANT M3: RED — $(echo "$out" | grep -m1 'AssertionError' | cut -c1-80)"; fi
cp "$SCRATCH/shelf.ts.bak" src/shelf.ts
