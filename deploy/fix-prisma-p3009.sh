#!/usr/bin/env bash
# Gỡ Prisma P3009: đánh dấu migration failed là rolled-back rồi recreate backend.
# Usage (trên VPS, trong thư mục deploy):
#   sudo bash deploy/fix-prisma-p3009.sh
#   sudo bash deploy/fix-prisma-p3009.sh 20261007033000_backfill_doc_attachment_is_supporting
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

MIGRATION="${1:-20261007033000_backfill_doc_attachment_is_supporting}"

echo "→ Mark migration as rolled-back: ${MIGRATION}"
docker compose run --rm --no-deps --entrypoint "" backend \
  npx prisma migrate resolve --rolled-back "${MIGRATION}"

echo "→ Recreate backend (entrypoint sẽ chạy migrate deploy lại)"
docker compose up -d --no-deps --force-recreate backend

echo "→ Recent backend logs:"
docker compose logs backend --tail 40
echo "Done."
