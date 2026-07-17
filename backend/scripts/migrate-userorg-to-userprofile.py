#!/usr/bin/env python3
"""Rename UserProfile → UserProfile across backend after schema change."""
from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TARGETS = [
    ROOT / "src",
    ROOT / "prisma" / "seed.ts",
    ROOT / "prisma" / "seed-prod.ts",
    ROOT / "scripts",
]

REPLACEMENTS = [
    (r"\bPrisma\.UserProfile", "Prisma.UserProfile"),
    (r"\buserOrg\b", "userProfile"),
    (r"\bUserOrgs\b", "UserProfiles"),
    (r"\bUserOrg\b", "UserProfile"),
    (r"\buser_org\b", "user_profile"),
]


def transform(text: str) -> str:
    out = text
    for pattern, repl in REPLACEMENTS:
        out = re.sub(pattern, repl, out)
    return out


def main() -> None:
    changed = 0
    for base in TARGETS:
        if not base.exists():
            continue
        files = [base] if base.is_file() else list(base.rglob("*"))
        for path in files:
            if not path.is_file():
                continue
            if path.suffix not in {".ts", ".tsx", ".js", ".md", ".py"}:
                continue
            if "node_modules" in path.parts or "dist" in path.parts:
                continue
            raw = path.read_text(encoding="utf-8")
            new = transform(raw)
            if new != raw:
                path.write_text(new, encoding="utf-8")
                changed += 1
                print(path.relative_to(ROOT))
    print(f"Updated {changed} files")


if __name__ == "__main__":
    main()
