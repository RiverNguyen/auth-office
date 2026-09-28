#!/usr/bin/env bash
# =========================================================================
# E-Office Bateco - Rapid Deployment (Linux / Ubuntu)
#
# Deploy lần đầu (đẩy image + .env.production → remote .env + compose + onlyoffice):
#   ./fast-deploy.sh
#   ./fast-deploy.sh deploy
#
# Update khi server đã chạy (chỉ image mới, KHÔNG ghi đè .env remote):
#   ./fast-deploy.sh update
#   ./fast-deploy.sh update --backend      # chỉ backend
#   ./fast-deploy.sh update --frontend     # chỉ frontend
#
# Env tách biệt:
#   .env.local       → chạy local (docker-compose.local.yml)
#   .env.production  → đẩy lên server khi deploy (remote tên file vẫn là .env)
#   .env.deploy      → SSH (SERVER_IP / USER / PASSWORD) — không phải app env
#
# Optional overrides / mật khẩu SSH:
#   SERVER_PASSWORD='...' ./fast-deploy.sh update
#   hoặc file .env.deploy (gitignore): SERVER_PASSWORD=...
# =========================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

# App env cho server (không dùng .env.local)
if [[ -f "$ROOT/.env.production" ]]; then
  DEPLOY_ENV_FILE=".env.production"
elif [[ -f "$ROOT/.env" ]]; then
  DEPLOY_ENV_FILE=".env"
  echo "⚠️  Dùng .env (legacy). Nên đổi tên thành .env.production để tách khỏi local."
else
  DEPLOY_ENV_FILE=""
fi

# Load optional local deploy secrets (never commit)
if [[ -f "$ROOT/.env.deploy" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT/.env.deploy"
  set +a
fi

SERVER_IP="${SERVER_IP:-192.168.10.215}"
SERVER_USER="${SERVER_USER:-bateco_supplier}"
# Giữ ~ literal cho remote — tránh source .env.deploy expand thành /home/<user-local>
REMOTE_PATH="${REMOTE_PATH:-~/E-Office-Bateco}"
if [[ "${REMOTE_PATH}" == "${HOME}/"* ]]; then
  REMOTE_PATH="~${REMOTE_PATH#"${HOME}"}"
elif [[ "${REMOTE_PATH}" == "${HOME}" ]]; then
  REMOTE_PATH="~"
fi
SERVER_PASSWORD="${SERVER_PASSWORD:-}"

MODE="deploy"
BUILD_BACKEND=1
BUILD_FRONTEND=1

usage() {
  sed -n '2,18p' "$0" | sed 's/^# \?//'
  exit "${1:-0}"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    deploy|update)
      MODE="$1"
      shift
      ;;
    --backend)
      BUILD_BACKEND=1
      BUILD_FRONTEND=0
      shift
      ;;
    --frontend)
      BUILD_BACKEND=0
      BUILD_FRONTEND=1
      shift
      ;;
    --all)
      BUILD_BACKEND=1
      BUILD_FRONTEND=1
      shift
      ;;
    -h|--help)
      usage 0
      ;;
    *)
      echo "Unknown arg: $1"
      usage 1
      ;;
  esac
done

# Nếu chỉ truyền --backend/--frontend mà không nói mode → coi là update
if [[ "$MODE" == "deploy" && ( "$BUILD_BACKEND" -eq 0 || "$BUILD_FRONTEND" -eq 0 ) ]]; then
  MODE="update"
fi

ASKPASS_FILE=""

cleanup_askpass() {
  if [[ -n "${ASKPASS_FILE}" && -f "${ASKPASS_FILE}" ]]; then
    rm -f "${ASKPASS_FILE}"
  fi
  unset SSH_PASSWORD SSH_ASKPASS SSH_ASKPASS_REQUIRE || true
}
trap cleanup_askpass EXIT

setup_askpass() {
  [[ -z "${SERVER_PASSWORD}" ]] && return 0
  ASKPASS_FILE="$(mktemp)"
  chmod 700 "${ASKPASS_FILE}"
  cat > "${ASKPASS_FILE}" <<'EOF'
#!/bin/sh
printf '%s\n' "${SSH_PASSWORD-}"
EOF
  export SSH_PASSWORD="${SERVER_PASSWORD}"
  export SSH_ASKPASS="${ASKPASS_FILE}"
  export SSH_ASKPASS_REQUIRE=force
  export DISPLAY="${DISPLAY:-:0}"
}

remote_ssh() {
  if [[ -n "${SERVER_PASSWORD}" ]]; then
    setsid -w ssh -o StrictHostKeyChecking=accept-new "$@"
  else
    ssh "$@"
  fi
}

remote_scp() {
  if [[ -n "${SERVER_PASSWORD}" ]]; then
    setsid -w scp -o StrictHostKeyChecking=accept-new "$@"
  else
    scp "$@"
  fi
}

run() {
  local desc="$1"
  shift
  echo ""
  echo "→ $desc"
  "$@"
}

setup_askpass

echo ""
echo "Mode: ${MODE} | backend=${BUILD_BACKEND} frontend=${BUILD_FRONTEND}"
echo "Target: ${SERVER_USER}@${SERVER_IP}:${REMOTE_PATH}"

echo ""
echo "[1/5] Building Docker images..."
if [[ "$BUILD_BACKEND" -eq 1 ]]; then
  run "Backend image" docker build -t eoffice-backend:latest ./backend --target production
fi
if [[ "$BUILD_FRONTEND" -eq 1 ]]; then
  run "Frontend image" docker build -t eoffice-frontend:latest ./frontend
fi

echo ""
echo "[2/5] Archiving images to .tar..."
SCP_FILES=()
if [[ "$BUILD_BACKEND" -eq 1 ]]; then
  run "Save backend" docker save -o backend.tar eoffice-backend:latest
  SCP_FILES+=(backend.tar)
fi
if [[ "$BUILD_FRONTEND" -eq 1 ]]; then
  run "Save frontend" docker save -o frontend.tar eoffice-frontend:latest
  SCP_FILES+=(frontend.tar)
fi

if [[ "$MODE" == "deploy" ]]; then
  SCP_FILES+=(docker-compose.clean.yml)
  if [[ -z "${DEPLOY_ENV_FILE}" || ! -f "${DEPLOY_ENV_FILE}" ]]; then
    echo ""
    echo "⚠️  Không thấy .env.production (hoặc .env) — deploy lần đầu cần env production."
    echo "    cp .env.example .env.production  # rồi điền giá trị server"
    echo "    Local dùng .env.local — không đẩy lên SSH."
    exit 1
  fi
fi

echo ""
echo "[3/5] Uploading to ${SERVER_USER}@${SERVER_IP}..."
if [[ -n "${SERVER_PASSWORD}" ]]; then
  echo "    (SSH password từ SERVER_PASSWORD / .env.deploy — không hỏi mật khẩu)"
else
  echo "    (nhập mật khẩu SSH khi được hỏi, hoặc set SERVER_PASSWORD / tạo .env.deploy)"
fi

run "Prepare remote deploy dir" remote_ssh "${SERVER_USER}@${SERVER_IP}" "mkdir -p ${REMOTE_PATH}/deploy"
run "SCP artifacts" remote_scp "${SCP_FILES[@]}" "${SERVER_USER}@${SERVER_IP}:${REMOTE_PATH}/"

if [[ "$MODE" == "deploy" ]]; then
  # Remote compose luôn đọc file tên .env — map từ .env.production local
  run "SCP app env (${DEPLOY_ENV_FILE} → remote .env)" remote_scp "${DEPLOY_ENV_FILE}" \
    "${SERVER_USER}@${SERVER_IP}:${REMOTE_PATH}/.env"
  run "SCP onlyoffice config" remote_scp deploy/onlyoffice-local.json \
    "${SERVER_USER}@${SERVER_IP}:${REMOTE_PATH}/deploy/onlyoffice-local.json"
fi

echo ""
echo "[4/5] ${MODE^} on server..."

REMOTE_LOAD=""
REMOTE_UP=""
REMOTE_RM=""

if [[ "$BUILD_BACKEND" -eq 1 ]]; then
  REMOTE_LOAD+="docker load -i backend.tar && "
  REMOTE_RM+="backend.tar "
fi
if [[ "$BUILD_FRONTEND" -eq 1 ]]; then
  REMOTE_LOAD+="docker load -i frontend.tar && "
  REMOTE_RM+="frontend.tar "
fi

if [[ "$MODE" == "deploy" ]]; then
  # Full stack recreate (postgres/redis data volumes giữ nguyên nếu không -v)
  REMOTE_UP="mv -f docker-compose.clean.yml docker-compose.yml && ${REMOTE_LOAD}docker compose up -d --force-recreate"
else
  # Update: chỉ recreate service đã build, giữ nguyên .env trên server
  SERVICES=()
  [[ "$BUILD_BACKEND" -eq 1 ]] && SERVICES+=(backend)
  [[ "$BUILD_FRONTEND" -eq 1 ]] && SERVICES+=(frontend)
  REMOTE_UP="${REMOTE_LOAD}docker compose up -d --no-deps --force-recreate ${SERVICES[*]}"
fi

REMOTE_CMD="cd ${REMOTE_PATH} && ${REMOTE_UP} && rm -f ${REMOTE_RM}"

run "SSH ${MODE}" remote_ssh "${SERVER_USER}@${SERVER_IP}" "$REMOTE_CMD"

echo ""
echo "[5/5] Cleaning up local archives..."
rm -f backend.tar frontend.tar

echo ""
echo "======================================================="
if [[ "$MODE" == "deploy" ]]; then
  echo " DEPLOYMENT SUCCESSFUL!"
else
  echo " UPDATE SUCCESSFUL!"
fi
echo " URL: http://${SERVER_IP}:8688"
echo "======================================================="
echo ""
if [[ "$MODE" == "deploy" ]]; then
  echo "Sau deploy: admin đăng xuất → đăng nhập lại."
else
  echo "Update xong: hard-refresh browser (Ctrl+Shift+R)."
  echo "Migration Prisma (nếu có) chạy tự động khi backend container start."
fi
echo "Nếu backend lỗi P3009 trên VPS:"
echo "  ssh ${SERVER_USER}@${SERVER_IP}"
echo "  cd ${REMOTE_PATH} && sudo bash deploy/fix-prisma-p3009.sh"
