#!/bin/zsh
# 2.83 mutant proof: each mutant restores a piece of the OLD look; the 2.83
# contracts must go red. Run from the repo root.
set -u
SCRATCH=".scratch/mutants"
mkdir -p "$SCRATCH"
cp src/shelf.scss "$SCRATCH/shelf.scss.bak"
cp src/shelf.ts "$SCRATCH/shelf.ts.bak"
cp src/flyout-columns.ts "$SCRATCH/flyout-columns.ts.bak"

restore() {
  cp "$SCRATCH/shelf.scss.bak" src/shelf.scss
  cp "$SCRATCH/shelf.ts.bak" src/shelf.ts
  cp "$SCRATCH/flyout-columns.ts.bak" src/flyout-columns.ts
}

run() {
  local name="$1"
  local out
  out=$(node --test --test-concurrency=1 src/__tests__/design-283.test.mjs src/__tests__/shelf-layout.test.mjs 2>&1)
  if echo "$out" | grep -q "fail 0"; then
    echo "MUTANT $name: GREEN (unexpected)"
  else
    echo "MUTANT $name: RED — $(echo "$out" | grep -m1 'AssertionError' | cut -c1-90)"
  fi
}

# M1 — the old 30 px row.
perl -0pi -e 's/(\.wtg-shelf-row \{[^}]*?)height: 52px/$1height: 30px/s' src/shelf.scss
run "M1-30px-satir"
restore

# M2 — the old 17/22 700 flyout title and 10 px caps label.
perl -0pi -e 's/(\.wtg-shelf-title \{[^}]*?)font-size: 20px;\n  line-height: 24px;\n  font-weight: 600;/$1font-size: 17px;\n  line-height: 22px;\n  font-weight: 700;/s' src/shelf.scss
perl -0pi -e 's/(\.wtg-shelf-lbl \{[^}]*?)font-size: 11px;/$1font-size: 10px;/s' src/shelf.scss
perl -0pi -e 's/(\.wtg-shelf-lbl \{[^}]*?)text-transform: none;/$1text-transform: uppercase;/s' src/shelf.scss
run "M2-17px-baslik-buyuk-harf"
restore

# M3 — the old duration column in the neighbour row.
perl -0pi -e 's/(\s+)item\.append\(slot, text\);/$1item.append(slot, text);\n    if (track.duration !== undefined) item.append(el("wtg-shelf-du", "", String(track.duration)));/' src/shelf.ts
run "M3-sure-kolonu"
restore

# M4 — the old full reason («Benzer sanatçı · Spotify») on the row.
perl -0pi -e 's/const cut = reason\?\.split\(" · "\)\[0\]\?\.trim\(\);/const cut = reason?.trim();/' src/shelf.ts
run "M4-tam-neden-etiketi"
restore

# M5 — the old 2×2 action grid instead of one Çal + one `…`.
perl -0pi -e 's/if \(extras\.length\) acts\.append\(moreMenu\(t\.more, extras\)\);/for (const entry of extras) acts.append(action(entry.label, entry.run));/' src/flyout-columns.ts
run "M5-dort-dugme-izgarasi"
restore

echo "restored: $(git diff --stat src/shelf.scss src/shelf.ts src/flyout-columns.ts | tail -1)"
