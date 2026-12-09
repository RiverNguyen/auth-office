#!/usr/bin/env bash
# Cài cron backup DB (+ uploads/minio) hàng ngày 02:15 trên server prod.
# Chạy TRÊN server (user có docker), trong thư mục chứa backup-prod.sh:
#   bash install-backup-cron.sh
#   STACK=eoffice2 bash install-backup-cron.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STACK="${STACK:-eoffice}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups/$STACK}"
KEEP="${KEEP:-14}"
LOG="${LOG:-$HOME/backups/$STACK/cron.log}"
SCRIPT="$ROOT/backup-prod.sh"

[[ -x "$SCRIPT" || -f "$SCRIPT" ]] || { echo "Không thấy $SCRIPT"; exit 1; }
chmod +x "$SCRIPT"
mkdir -p "$(dirname "$LOG")" "$BACKUP_DIR"

# Một dòng cron; thay nếu đã có cùng marker
MARKER="# eoffice-backup:$STACK"
LINE="15 2 * * * STACK=$STACK BACKUP_DIR=$BACKUP_DIR KEEP=$KEEP bash $SCRIPT >>$LOG 2>&1 $MARKER"

tmp="$(mktemp)"
crontab -l 2>/dev/null | grep -v "$MARKER" >"$tmp" || true
echo "$LINE" >>"$tmp"
crontab "$tmp"
rm -f "$tmp"

echo "Đã cài cron backup:"
echo "  $LINE"
echo "Chạy thử ngay: STACK=$STACK BACKUP_DIR=$BACKUP_DIR KEEP=$KEEP bash $SCRIPT"
