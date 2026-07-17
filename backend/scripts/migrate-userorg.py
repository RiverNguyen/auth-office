#!/usr/bin/env python3
"""Careful User → UserProfile migration for backend/src."""
from __future__ import annotations

from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent / "src" if False else Path("src")

# Prisma field renames: only as object KEYS (after { or ,)
FIELD_KEYS = [
    ("createdBy", "createdByUsername"),
    ("uploadedBy", "uploadedByUsername"),
    ("approverId", "approverUsername"),
    ("signerId", "signerUsername"),
    ("publishedBy", "publishedByUsername"),
    ("changedBy", "changedByUsername"),
    ("delegatedToUserId", "delegatedToUsername"),
    ("delegatorId", "delegatorUsername"),
    ("delegateId", "delegateUsername"),
    ("managerId", "managerUsername"),
]

# Actor userId keys → username (Notification, DocHistory, SystemLog, AiChat, etc.)
# Only as object keys, never touching toUserId/currentUserId/supplierUserId/viewerUserId
ACTOR_USERID_KEY = re.compile(r"(?<=[\{,])(\s*)userId(\s*:)")

PRISMA_TYPES = [
    (r"\bPrisma\.UserWhereInput\b", "Prisma.UserProfileWhereInput"),
    (r"\bPrisma\.UserWhereUniqueInput\b", "Prisma.UserProfileWhereUniqueInput"),
    (r"\bPrisma\.UserCreateInput\b", "Prisma.UserProfileCreateInput"),
    (r"\bPrisma\.UserUpdateInput\b", "Prisma.UserProfileUpdateInput"),
    (r"\bPrisma\.UserUncheckedCreateInput\b", "Prisma.UserProfileUncheckedCreateInput"),
    (r"\bPrisma\.UserUncheckedUpdateInput\b", "Prisma.UserProfileUncheckedUpdateInput"),
    (r"\bPrisma\.UserOrderByWithRelationInput\b", "Prisma.UserProfileOrderByWithRelationInput"),
    (r"\bPrisma\.UserSelect\b", "Prisma.UserProfileSelect"),
    (r"\bPrisma\.UserInclude\b", "Prisma.UserProfileInclude"),
    (r"\bPrisma\.UserGetPayload\b", "Prisma.UserProfileGetPayload"),
]

REL_USER_TO_USERORG = [
    # include/select relation named User → UserProfile
    (re.compile(r"([\{,]\s*)User(\s*:\s*\{)"), r"\1UserOrg\2"),
    (re.compile(r"([\{,]\s*)User(\s*:\s*true\b)"), r"\1UserOrg\2"),
    (re.compile(r"([\{,]\s*)User(\s*:\s*\{)"), r"\1UserOrg\2"),
    # Position/Department/Branch Users[] → UserProfiles[]
    (re.compile(r"([\{,]\s*)Users(\s*:)"), r"\1UserOrgs\2"),
    (re.compile(r"\._count\.Users\b"), "._count.UserProfiles"),
]


def rename_field_keys(text: str) -> str:
    for old, new in FIELD_KEYS:
        # key after { or , ; negative lookahead already Username
        pat = re.compile(rf"([\{{\,]\s*){old}(?!Username)(\s*:)")
        text = pat.sub(rf"\1{new}\2", text)
        # also property access .createdBy → .createdByUsername (not .createdByUsername already)
        text = re.sub(rf"\.{old}(?!Username)\b", f".{new}", text)
    return text


def fix_userorg_select_id(text: str) -> str:
    """In UserProfile-related select objects, change id: true to username: true without duplicating."""

    def fix_select(m: re.Match) -> str:
        prefix, body, suffix = m.group(1), m.group(2), m.group(3)
        # Only rewrite if this looks like a user select (has fullName/username/email/avatarUrl)
        userish = any(
            k in body
            for k in ("fullName", "username", "avatarUrl", "email", "roleId", "employeeCode")
        )
        if not userish and "UserProfile" not in prefix and "Creator" not in prefix and "Approver" not in prefix:
            # still rewrite when relation prefix is user-like
            rel_ok = any(
                r in prefix
                for r in (
                    "UserProfile",
                    "Creator",
                    "Approver",
                    "Signer",
                    "Publisher",
                    "Uploader",
                    "Changer",
                    "Manager",
                    "Delegat",
                )
            )
            if not rel_ok:
                return m.group(0)

        parts = [p.strip() for p in body.split(",") if p.strip()]
        seen = set()
        out = []
        has_username = any(p.startswith("username") for p in parts)
        for p in parts:
            key = p.split(":")[0].strip()
            if key == "id":
                if has_username:
                    continue  # drop id if username already present
                p = p.replace("id", "username", 1)
                key = "username"
                has_username = True
            if key in seen:
                continue
            seen.add(key)
            out.append(p)
        return prefix + ", ".join(out) + suffix

    # Match Relation: { select: { ... } }
    text = re.sub(
        r"((?:UserProfile|Creator|Approver|Signer|Publisher|Uploader|Changer|Manager|DelegatedToUser|Delegator|Delegatee)\s*:\s*\{\s*select\s*:\s*\{\s*)([^{}]+)(\s*\})",
        fix_select,
        text,
    )
    return text


def fix_userorg_where_id(text: str) -> str:
    # prisma.userProfile.findX({ where: { id: → username:
    text = re.sub(
        r"(userProfile\.find(?:Unique|First|Many)\(\s*\{\s*where:\s*\{\s*)id(\s*:)",
        r"\1username\2",
        text,
    )
    text = re.sub(
        r"(userProfile\.update\(\s*\{\s*where:\s*\{\s*)id(\s*:)",
        r"\1username\2",
        text,
    )
    text = re.sub(
        r"(userProfile\.delete\(\s*\{\s*where:\s*\{\s*)id(\s*:)",
        r"\1username\2",
        text,
    )
    # where: { id: user.sub } generic already often user lookups
    text = re.sub(
        r"where:\s*\{\s*id:\s*(user\.sub|currentUser\.sub)\s*\}",
        r"where: { username: \1 }",
        text,
    )
    return text


def transform(text: str) -> str:
    # delegates
    text = text.replace("this.prisma.user.", "this.prisma.userProfile.")
    text = text.replace("prisma.user.", "prisma.userProfile.")
    text = text.replace("tx.user.", "tx.userProfile.")

    for pat, rep in PRISMA_TYPES:
        text = re.sub(pat, rep, text)

    for pat, rep in REL_USER_TO_USERORG:
        text = pat.sub(rep, text)

    text = rename_field_keys(text)
    text = ACTOR_USERID_KEY.sub(r"\1username\2", text)
    text = fix_userorg_select_id(text)
    text = fix_userorg_where_id(text)

    # Number(user.sub) for PK
    text = re.sub(r"Number\(\s*user\.sub\s*\)", "user.sub", text)
    text = re.sub(r"Number\(\s*currentUser\.sub\s*\)", "currentUser.sub", text)

    # Common UserProfile result .id → .username when selecting users mapped to ids
    text = re.sub(r"\.map\(\((u|user)\)\s*=>\s*\1\.id\)", r".map((\1) => \1.username)", text)

    return text


def main() -> None:
    changed = []
    skip = {
        # already rewritten manually
        "modules/auth/auth.service.ts",
        "core/decorators/current-user.decorator.ts",
        "core/strategies/jwt.strategy.ts",
    }
    for path in sorted(ROOT.rglob("*.ts")):
        rel = str(path.relative_to(ROOT))
        if rel in skip:
            continue
        orig = path.read_text(encoding="utf-8")
        text = transform(orig)
        if text != orig:
            path.write_text(text, encoding="utf-8")
            changed.append(rel)
    print(f"Updated {len(changed)} files")
    for f in changed:
        print(f"  {f}")


if __name__ == "__main__":
    main()
