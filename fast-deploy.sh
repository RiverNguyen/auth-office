#!/usr/bin/env bash
# =========================================================================
# E-Office Bateco - Rapid Deployment (Linux / Ubuntu)
# Usage (from repo root):
#   chmod +x fast-deploy.sh
#   ./fast-deploy.sh
#
# Optional overrides:
#   SERVER_IP=192.168.10.215 SERVER_USER=bateco_supplier REMOTE_PATH='~/E-Office-Bateco' ./fast-deploy.sh
# =========================================================================
set -euo pipefail

SERVER_IP="${SERVER_IP:-192.168.10.215}"
SERVER_USER="${SERVER_USER:-bateco_supplier}"
REMOTE_PATH="${REMOTE_PATH:-~/E-Office-Bateco}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

run() {
  local desc="$1"
  shift
  echo ""
  echo "→ $desc"
  "$@"
}

echo ""
echo "[1/5] Building Docker images..."
run "Backend image" docker build -t eoffice-backend:latest ./backend --target production
run "Frontend image" docker build -t eoffice-frontend:latest ./frontend

echo ""
echo "[2/5] Archiving images to .tar..."
run "Save backend" docker save -o backend.tar eoffice-backend:latest
run "Save frontend" docker save -o frontend.tar eoffice-frontend:latest

if [[ ! -f .env ]]; then
  echo ""
  echo "⚠️  Không thấy .env ở thư mục gốc repo — scp sẽ bỏ qua hoặc lỗi."
  echo "    Copy .env production vào $ROOT/.env hoặc chỉnh SERVER_* rồi chạy lại."
fi

echo ""
echo "[3/5] Uploading to ${SERVER_USER}@${SERVER_IP}..."
echo "    (nhập mật khẩu SSH khi được hỏi)"
SCP_FILES=(backend.tar frontend.tar docker-compose.clean.yml)
[[ -f .env ]] && SCP_FILES+=(.env)
run "Prepare remote deploy dir" ssh "${SERVER_USER}@${SERVER_IP}" "mkdir -p ${REMOTE_PATH}/deploy"
run "SCP" scp "${SCP_FILES[@]}" "${SERVER_USER}@${SERVER_IP}:${REMOTE_PATH}/"
run "SCP onlyoffice config" scp deploy/onlyoffice-local.json "${SERVER_USER}@${SERVER_IP}:${REMOTE_PATH}/deploy/onlyoffice-local.json"

echo ""
echo "[4/5] Deploying on server..."
REMOTE_CMD="cd ${REMOTE_PATH} && \
  mv -f docker-compose.clean.yml docker-compose.yml && \
  docker load -i backend.tar && \
  docker load -i frontend.tar && \
  docker compose up -d --force-recreate && \
  rm -f backend.tar frontend.tar"

run "SSH deploy" ssh "${SERVER_USER}@${SERVER_IP}" "$REMOTE_CMD"

echo ""
echo "[5/5] Cleaning up local archives..."
rm -f backend.tar frontend.tar

echo ""
echo "======================================================="
echo " DEPLOYMENT SUCCESSFUL!"
echo " URL: http://${SERVER_IP}:8688"
echo "======================================================="
echo ""
echo "Sau deploy: admin đăng xuất → đăng nhập lại."
echo "Nếu backend lỗi P3009 trên VPS:"
echo "  ssh ${SERVER_USER}@${SERVER_IP}"
echo "  cd ${REMOTE_PATH} && sudo bash deploy/fix-prisma-p3009.sh"
