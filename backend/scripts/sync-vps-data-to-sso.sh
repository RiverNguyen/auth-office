#!/usr/bin/env bash
# Sync DATA from eoffice_vps → eoffice_sso, giữ schema/migrations của eoffice_sso.
# Chạy trên máy local (Postgres Docker container tên "postgres").
#
# Yêu cầu: đã restore eoffice_vps từ dump VPS.
# Usage: ./backend/scripts/sync-vps-data-to-sso.sh

set -euo pipefail

PG_CONTAINER="${PG_CONTAINER:-postgres}"
PG_USER="${PG_USER:-bateco_admin}"
PG_PASSWORD="${PG_PASSWORD:-secretpassword}"
TARGET_DB="${TARGET_DB:-eoffice_sso}"
SOURCE_DB="${SOURCE_DB:-eoffice_vps}"

run_psql() {
  local db="$1"
  shift
  docker exec -i -e PGPASSWORD="$PG_PASSWORD" "$PG_CONTAINER" \
    psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$db" "$@"
}

echo "==> Sync $SOURCE_DB (data) → $TARGET_DB (schema SSO)"

run_psql "$TARGET_DB" -c "SELECT 1 FROM pg_database WHERE datname = '$SOURCE_DB';" >/dev/null
run_psql "$SOURCE_DB" -c "SELECT 1;" >/dev/null

SQL_FILE="$(mktemp /tmp/sync-vps-to-sso.XXXXXX.sql)"
trap 'rm -f "$SQL_FILE"' EXIT

python3 - "$SQL_FILE" "$SOURCE_DB" "$TARGET_DB" "$PG_USER" "$PG_PASSWORD" <<'PY'
import subprocess
import sys
from pathlib import Path

out_path = Path(sys.argv[1])
source_db = sys.argv[2]
target_db = sys.argv[3]
pg_user = sys.argv[4]
pg_password = sys.argv[5]

DIRECT = [
    "ai_search_index", "branches", "customers", "department_domains",
    "department_groups", "digital_signature_apps", "document_archives",
    "document_categories", "domains", "permissions", "positions",
    "role_permissions", "roles", "system_settings",
]

# Cột khác thứ tự / kiểu so với VPS — copy tay, không SELECT *
CUSTOM = {
    "workflow_step_assignees": (
        'INSERT INTO "workflow_step_assignees" '
        '("id", "step_id", "sign_order", "assignee_type", "deadline_hours", '
        '"allow_delegate", "created_at", "assignee_id") '
        'SELECT "id", "step_id", "sign_order", "assignee_type", "deadline_hours", '
        '"allow_delegate", "created_at", "assignee_id"::varchar '
        'FROM vps_sync."workflow_step_assignees";'
    ),
    "workflow_steps": (
        'INSERT INTO "workflow_steps" '
        '("id", "workflow_id", "step_order", "step_name", "action_type", '
        '"assignee_type", "deadline_hours", "allow_delegate", "conditions", '
        '"created_at", "send_back_to_step", "assignee_id") '
        'SELECT "id", "workflow_id", "step_order", "step_name", "action_type", '
        '"assignee_type", "deadline_hours", "allow_delegate", "conditions", '
        '"created_at", "send_back_to_step", "assignee_id"::varchar '
        'FROM vps_sync."workflow_steps";'
    ),
}

TRANSFORMS = {
    "ai_chat_histories": [("user_id", "username")],
    "department_group_members": [("user_id", "username")],
    "departments": [("manager_id", "manager_username")],
    "doc_approvals": [
        ("approver_id", "approver_username"),
        ("delegated_to_user_id", "delegated_to_username"),
    ],
    "doc_attachments": [("uploaded_by", "uploaded_by_username")],
    "doc_history": [("user_id", "username")],
    "doc_publish": [("published_by", "published_by_username")],
    "doc_revisions": [("changed_by", "changed_by_username")],
    "doc_signatures": [("signer_id", "signer_username")],
    "document_repository_file_viewers": [("user_id", "username")],
    "document_repository_files": [("uploaded_by", "uploaded_by_username")],
    "document_repository_folders": [("created_by", "created_by_username")],
    "document_types": [("created_by", "created_by_username")],
    "documents": [("created_by", "created_by_username")],
    "notifications": [("user_id", "username")],
    "sign_delegations": [
        ("delegator_id", "delegator_username"),
        ("delegate_id", "delegate_username"),
    ],
    "signing_sessions": [("user_id", "username")],
    "system_logs": [("user_id", "username")],
    "user_certificates": [("user_id", "username")],
    "user_device_tokens": [("user_id", "username")],
    "workflows": [("created_by", "created_by_username")],
}

# Newer SSO columns that did not exist in the VPS dump but are required locally.
DEFAULT_EXPRESSIONS = {
    "department_ids": "ARRAY[]::integer[]",
}


def get_cols(table: str, which: str) -> list[str]:
    db = target_db if which == "sso" else source_db
    cmd = (
        f'docker exec -e PGPASSWORD={pg_password} postgres psql -U {pg_user} -d {db} -Atc '
        f'"SELECT column_name FROM information_schema.columns '
        f"WHERE table_schema='public' AND table_name='{table}' ORDER BY ordinal_position;\""
    )
    raw = subprocess.check_output(cmd, shell=True, text=True).strip()
    return [c for c in raw.split("\n") if c]


lines: list[str] = []
lines.append("BEGIN;")
lines.append("CREATE EXTENSION IF NOT EXISTS postgres_fdw;")
lines.append("DROP SERVER IF EXISTS vps_sync_server CASCADE;")
lines.append(
    f"CREATE SERVER vps_sync_server FOREIGN DATA WRAPPER postgres_fdw "
    f"OPTIONS (host '127.0.0.1', dbname '{source_db}', port '5432');"
)
lines.append(
    'CREATE USER MAPPING IF NOT EXISTS FOR "bateco_admin" '
    "SERVER vps_sync_server OPTIONS (user 'bateco_admin');"
)
lines.append("CREATE SCHEMA IF NOT EXISTS vps_sync;")
lines.append("SET session_replication_role = replica;")

all_tables = DIRECT + list(CUSTOM.keys()) + list(TRANSFORMS.keys()) + ["user_roles"]
quoted = ", ".join(f'"{t}"' for t in all_tables)
lines.append(f"TRUNCATE TABLE {quoted} RESTART IDENTITY CASCADE;")

for table in DIRECT:
    lines.append(f'DROP FOREIGN TABLE IF EXISTS vps_sync."{table}";')
    lines.append(
        f'IMPORT FOREIGN SCHEMA public LIMIT TO ("{table}") '
        f"FROM SERVER vps_sync_server INTO vps_sync;"
    )
    lines.append(f'INSERT INTO "{table}" SELECT * FROM vps_sync."{table}";')

for table, insert_sql in CUSTOM.items():
    lines.append(f'DROP FOREIGN TABLE IF EXISTS vps_sync."{table}";')
    lines.append(
        f'IMPORT FOREIGN SCHEMA public LIMIT TO ("{table}") '
        f"FROM SERVER vps_sync_server INTO vps_sync;"
    )
    lines.append(insert_sql)

lines.append('DROP FOREIGN TABLE IF EXISTS vps_sync."users";')
lines.append(
    'IMPORT FOREIGN SCHEMA public LIMIT TO ("users") '
    "FROM SERVER vps_sync_server INTO vps_sync;"
)
lines.append(
    'INSERT INTO "user_roles" ("username", "role_id", "status", "created_at", "updated_at", "deleted_at") '
    'SELECT "username", "role_id", "status", "created_at", "updated_at", "deleted_at" '
    'FROM vps_sync."users" '
    "WHERE \"username\" IS NOT NULL AND btrim(\"username\") <> '';"
)

for table, mappings in TRANSFORMS.items():
    sso_cols = get_cols(table, "sso")
    vps_cols = get_cols(table, "vps")
    target_to_source = {sso: src for src, sso in mappings}

    select_exprs: list[str] = []
    joins: list[str] = []
    for col in sso_cols:
        if col in target_to_source:
            src = target_to_source[col]
            alias = f"u_{src}"
            select_exprs.append(f'{alias}."username" AS "{col}"')
            joins.append(
                f'LEFT JOIN vps_sync."users" {alias} ON {alias}."id" = t."{src}"'
            )
        elif col in vps_cols:
            if table == "documents" and col == "specific_assignees":
                select_exprs.append(
                    "CASE WHEN t.\"specific_assignees\" IS NULL THEN NULL "
                    "WHEN jsonb_typeof(t.\"specific_assignees\") <> 'object' "
                    "THEN t.\"specific_assignees\" "
                    "ELSE t.\"specific_assignees\" || jsonb_build_object("
                    "'__uploadRecipientUserIds', COALESCE(("
                    "SELECT jsonb_agg(COALESCE(u.\"username\", value #>> '{}') ORDER BY ord) "
                    "FROM jsonb_array_elements(t.\"specific_assignees\"->'__uploadRecipientUserIds') "
                    "WITH ORDINALITY AS values(value, ord) "
                    "LEFT JOIN vps_sync.\"users\" u "
                    "ON u.\"id\" = NULLIF(value #>> '{}', '')::integer"
                    "), '[]'::jsonb)) END AS \"specific_assignees\""
                )
            else:
                select_exprs.append(f't."{col}"')
        elif col in DEFAULT_EXPRESSIONS:
            select_exprs.append(f'{DEFAULT_EXPRESSIONS[col]} AS "{col}"')
        else:
            select_exprs.append(f'NULL AS "{col}"')

    join_sql = "\n  ".join(dict.fromkeys(joins))
    cols_sql = ", ".join(f'"{c}"' for c in sso_cols)
    sel_sql = ",\n  ".join(select_exprs)

    lines.append(f'DROP FOREIGN TABLE IF EXISTS vps_sync."{table}";')
    lines.append(
        f'IMPORT FOREIGN SCHEMA public LIMIT TO ("{table}") '
        f"FROM SERVER vps_sync_server INTO vps_sync;"
    )
    lines.append(
        f'INSERT INTO "{table}" ({cols_sql})\n'
        f"SELECT\n  {sel_sql}\n"
        f'FROM vps_sync."{table}" t\n'
        f"  {join_sql};"
    )

lines.append("DROP SCHEMA IF EXISTS vps_sync CASCADE;")
lines.append("DROP SERVER IF EXISTS vps_sync_server CASCADE;")
lines.append("SET session_replication_role = DEFAULT;")
lines.append("COMMIT;")

out_path.write_text("\n\n".join(lines) + "\n")
PY

echo "==> Chạy SQL sync..."
run_psql "$TARGET_DB" -f - < "$SQL_FILE"

echo "==> Reset sequences (tránh P2002 Unique constraint trên id)..."
run_psql "$TARGET_DB" -c "
DO \$\$
DECLARE
  r RECORD;
  max_id bigint;
BEGIN
  FOR r IN
    SELECT c.relname AS table_name,
           a.attname AS column_name,
           pg_get_serial_sequence(format('%I.%I', n.nspname, c.relname), a.attname) AS seq
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND pg_get_serial_sequence(format('%I.%I', n.nspname, c.relname), a.attname) IS NOT NULL
  LOOP
    EXECUTE format('SELECT COALESCE(MAX(%I), 0) FROM %I', r.column_name, r.table_name)
      INTO max_id;
    PERFORM setval(r.seq, GREATEST(max_id, 1), max_id > 0);
  END LOOP;
END \$\$;
"

echo "==> Xong. Kiểm tra nhanh:"
run_psql "$TARGET_DB" -c "
SELECT 'user_roles' AS tbl, COUNT(*)::text FROM user_roles
UNION ALL SELECT 'documents', COUNT(*)::text FROM documents
UNION ALL SELECT 'departments', COUNT(*)::text FROM departments;
"

echo "Nhớ trỏ backend/.env về $TARGET_DB và restart backend."
