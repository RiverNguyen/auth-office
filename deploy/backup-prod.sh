#!/usr/bin/env bash
# =========================================================================
# Backup E-Office trên server (chạy TRÊN server prod/test, không chạy ở máy local)
#
#   bash backup-prod.sh                 # DB + file đính kèm (uploads) + file S3 (minio)
#   STACK=eoffice2 bash backup-prod.sh  # bản khác trên cùng server (STACK_NAME trong .env)
#   BACKUP_DIR=/mnt/bk KEEP=20 bash backup-prod.sh
#
# Ra thư mục $BACKUP_DIR/<thời gian>/:
#   db.dump            pg_dump -Fc (khôi phục: xem RESTORE.txt cùng thư mục)
#   uploads.tar.gz     volume file đính kèm của backend
#   minio.tar.gz       volume object storage (File chung + Hồ sơ nhân sự), nếu có
# Giữ $KEEP bản mới nhất, bản cũ hơn bị xoá.
# =========================================================================
set -euo pipefail

STACK="${STACK:-eoffice}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups/$STACK}"
KEEP="${KEEP:-10}"
[[ "$KEEP" =~ ^[1-9][0-9]*$ ]] || { echo "❌ KEEP phải >= 1" >&2; exit 1; }
DB="${STACK}_db_prod"
BACKEND="${STACK}_backend_prod"
MINIO="${STACK}_minio_prod"

die() { echo "❌ $*" >&2; exit 1; }
docker inspect "$DB" >/dev/null 2>&1 || die "Không thấy container $DB (đặt STACK=... nếu tên khác)"

# Lấy user/DB từ chính container để không cần mật khẩu, không đọc .env
env_of() { docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$1" | sed -n "s/^$2=//p" | head -1; }
PG_USER="$(env_of "$DB" POSTGRES_USER)"
# Tên DB lấy từ DATABASE_URL của backend (DB đang thật sự dùng). POSTGRES_DB của container
# postgres chỉ là DB tạo lúc khởi tạo lần đầu, có thể đã khác (vd prod: eoffice_sso cũ vs eoffice_prod).
PG_DB="$(env_of "$BACKEND" DATABASE_URL | sed -E 's#^[^/]*//[^/]*/([^?]+).*#\1#')"
[[ -n "$PG_DB" ]] || PG_DB="$(env_of "$DB" POSTGRES_DB)"
[[ -n "$PG_USER" && -n "$PG_DB" ]] || die "Không đọc được POSTGRES_USER/POSTGRES_DB từ $DB"

# Volume gắn vào đường dẫn trong container (tên volume có tiền tố project nên không đoán)
volume_of() { docker inspect -f "{{range .Mounts}}{{if eq .Destination \"$2\"}}{{.Name}}{{end}}{{end}}" "$1" 2>/dev/null || true; }
UPLOADS_VOL="$(volume_of "$BACKEND" /usr/src/app/uploads)"
MINIO_VOL="$(volume_of "$MINIO" /data)"

TS="$(date +%Y%m%d_%H%M%S)"
OUT="$BACKUP_DIR/$TS"
mkdir -p "$OUT"
echo "📦 Backup $STACK → $OUT"

echo "→ DB $PG_DB"
docker exec "$DB" pg_dump -U "$PG_USER" -d "$PG_DB" -Fc > "$OUT/db.dump"
# File hỏng/rỗng thì pg_restore -l lỗi → dừng, không xoá bản cũ
docker exec -i "$DB" pg_restore -l < "$OUT/db.dump" > /dev/null || die "db.dump không đọc được"

tar_volume() { # $1 volume, $2 file ra
  docker run --rm -v "$1":/data:ro -v "$OUT":/backup alpine tar czf "/backup/$2" -C /data .
}
if [[ -n "$UPLOADS_VOL" ]]; then
  echo "→ uploads ($UPLOADS_VOL)"
  tar_volume "$UPLOADS_VOL" uploads.tar.gz
else
  echo "⚠️  Không thấy volume uploads của $BACKEND — bỏ qua"
fi
if [[ -n "$MINIO_VOL" ]]; then
  # Chép lúc đang chạy: file upload đúng lúc backup có thể thiếu; muốn chắc chắn thì chạy lúc vắng người dùng
  echo "→ minio ($MINIO_VOL)"
  tar_volume "$MINIO_VOL" minio.tar.gz
else
  echo "ℹ️  Chưa có minio ($MINIO) — bỏ qua"
fi

cat > "$OUT/RESTORE.txt" <<EOF
Khôi phục (XOÁ dữ liệu hiện tại rồi nạp bản này — chỉ làm khi cần quay lại):
  docker exec -i $DB pg_restore -U $PG_USER -d $PG_DB --clean --if-exists < $OUT/db.dump
  docker run --rm -v ${UPLOADS_VOL:-<volume uploads>}:/data -v $OUT:/backup alpine sh -c "cd /data && tar xzf /backup/uploads.tar.gz"
  docker run --rm -v ${MINIO_VOL:-<volume minio>}:/data -v $OUT:/backup alpine sh -c "cd /data && tar xzf /backup/minio.tar.gz"
Sau đó: docker restart $BACKEND
EOF

# Giữ KEEP bản mới nhất; chỉ đụng thư mục tên dạng thời gian do script này tạo
mapfile -t old < <(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -regextype posix-extended \
  -regex '.*/[0-9]{8}_[0-9]{6}' | sort | head -n "-$KEEP")
for d in "${old[@]}"; do rm -rf -- "$d"; done

du -sh "$OUT"/* | sed 's/^/   /'
echo "✅ Xong. Chép ra máy khác: scp -r $(whoami)@<server>:$OUT ./"
