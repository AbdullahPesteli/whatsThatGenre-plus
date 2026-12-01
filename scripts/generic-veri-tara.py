#!/usr/bin/env python3
"""Fail closed if src/ or dist/ contains a banned sample literal."""

from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
BANNED = re.compile(
    rb"Midnight Circuit|Floor Archives|Doc Halliday|Signal Room|Narrow Groove|"
    rb"lorem|example\.com|TODO|placeholder",
    re.IGNORECASE,
)


def main() -> int:
    matches = files = 0
    for name in ("src", "dist"):
        paths = sorted(path for path in (ROOT / name).rglob("*") if path.is_file())
        if not paths:
            print(f"{name}/: taranacak dosya yok", file=sys.stderr)
            return 1
        for path in paths:
            files += 1
            for number, line in enumerate(path.read_bytes().splitlines(), 1):
                for hit in BANNED.finditer(line):
                    matches += 1
                    print(f"{path.relative_to(ROOT)}:{number}: {hit[0].decode('ascii')}")
    print(f"src + dist: {files} dosya, {matches} eşleşme")
    return int(matches != 0)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except OSError as error:
        sys.exit(str(error))
