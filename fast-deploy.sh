#!/usr/bin/env bash
# =========================================================================
# E-Office Bateco - Rapid Deployment (Linux / Ubuntu)
#
# Production (SSH trong .env.local, app env .env.production):
#   ./fast-deploy.sh
#   ./fast-deploy.sh deploy
#   ./fast-deploy.sh update
#   ./fast-deploy.sh update --backend
#
# Server test 192.168.10.3 (SSH + app env trong .env.test):
#   ./fast-deploy.sh test
#   ./fast-deploy.sh test update
#
# Bản khác trên cùng server (đọc .env.<tên>, tên bắt đầu bằng "test"), vd .env.test2:
#   ./fast-deploy.sh test2
#   cần REMOTE_PATH, STACK_NAME, IMAGE_TAG và các *_PORT khác bản đang chạy
#
# Env:
#   .env.local       → local + SSH production
#   .env.production  → app env production (remote vẫn tên .env)
#   .env.test        → app env + SSH server test (dòng SERVER_* không upload)
# =========================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

TARGET="production"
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
    test*)
      TARGET="$1"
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

if [[ "$TARGET" == test* ]]; then
  DEPLOY_ENV_FILE=".env.${TARGET}"
  SSH_FILE="$ROOT/.env.${TARGET}"
else
  DEPLOY_ENV_FILE=".env.production"
  SSH_FILE="$ROOT/.env.local"
fi

if [[ ! -f "$SSH_FILE" ]]; then
  echo "Không thấy ${SSH_FILE#"$ROOT"/}."
  exit 1
fi

# Chỉ đọc SERVER_*. Không source cả file (app env + expand ~).
while IFS= read -r line || [[ -n "$line" ]]; do
  [[ "$line" =~ ^(SERVER_IP|SERVER_USER|SERVER_PASSWORD|REMOTE_PATH)= ]] || continue
  key="${line%%=*}"
  [[ -n "${!key:-}" ]] && continue
  value="${line#*=}"
  value="${value%\"}"; value="${value#\"}"
  value="${value%\'}"; value="${value#\'}"
  printf -v "$key" '%s' "$value"
  export "$key"
done < "$SSH_FILE"

if [[ "$TARGET" == test* ]]; then
  : "${SERVER_IP:?Thiếu SERVER_IP trong ${DEPLOY_ENV_FILE}}"
  : "${SERVER_USER:?Thiếu SERVER_USER trong ${DEPLOY_ENV_FILE}}"
else
  SERVER_IP="${SERVER_IP:-192.168.10.215}"
  SERVER_USER="${SERVER_USER:-bateco_supplier}"
fi
# Giữ ~ literal cho remote — tránh expand thành /home/<user-máy-local>
REMOTE_PATH="${REMOTE_PATH:-~/E-Office-Bateco}"
if [[ "${REMOTE_PATH}" == "${HOME}/"* ]]; then
  REMOTE_PATH="~${REMOTE_PATH#"${HOME}"}"
elif [[ "${REMOTE_PATH}" == "${HOME}" ]]; then
  REMOTE_PATH="~"
fi
SERVER_PASSWORD="${SERVER_PASSWORD:-}"

PUBLIC_PORT=8688
if [[ -f "$DEPLOY_ENV_FILE" ]]; then
  port_line="$(grep -E '^FRONTEND_PORT=' "$DEPLOY_ENV_FILE" | tail -1 || true)"
  [[ -n "$port_line" ]] && PUBLIC_PORT="${port_line#FRONTEND_PORT=}"
fi
# Tag image riêng cho từng bản trên cùng server (compose đọc IMAGE_TAG từ .env)
IMAGE_TAG="$(grep -E '^IMAGE_TAG=' "$DEPLOY_ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- || true)"
IMAGE_TAG="${IMAGE_TAG:-latest}"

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
echo "Env: ${TARGET} | Mode: ${MODE} | backend=${BUILD_BACKEND} frontend=${BUILD_FRONTEND}"
echo "Target: ${SERVER_USER}@${SERVER_IP}:${REMOTE_PATH}"

echo ""
echo "[1/5] Building Docker images..."
# Ghi commit vào label image; "-dirty" = build kèm thay đổi chưa commit
REVISION="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
git diff --quiet HEAD 2>/dev/null || REVISION="${REVISION}-dirty"
LABEL="--label org.opencontainers.image.revision=${REVISION}"
echo "    Revision: ${REVISION}"
if [[ "$BUILD_BACKEND" -eq 1 ]]; then
  run "Backend image" docker build $LABEL -t eoffice-backend:${IMAGE_TAG} ./backend --target production
fi
if [[ "$BUILD_FRONTEND" -eq 1 ]]; then
  if [[ "$TARGET" == test* ]]; then
    run "Frontend image (env test)" docker build $LABEL --build-arg VITE_MODE=${TARGET} -t eoffice-frontend:${IMAGE_TAG} ./frontend
  else
    run "Frontend image" docker build $LABEL -t eoffice-frontend:${IMAGE_TAG} ./frontend
  fi
fi

echo ""
echo "[2/5] Archiving images to .tar..."
SCP_FILES=()
if [[ "$BUILD_BACKEND" -eq 1 ]]; then
  run "Save backend" docker save -o backend.tar eoffice-backend:${IMAGE_TAG}
  SCP_FILES+=(backend.tar)
fi
if [[ "$BUILD_FRONTEND" -eq 1 ]]; then
  run "Save frontend" docker save -o frontend.tar eoffice-frontend:${IMAGE_TAG}
  SCP_FILES+=(frontend.tar)
fi

# Compose luôn đẩy kèm (update cũng cần để service mới như clamav lên được).
SCP_FILES+=(docker-compose.clean.yml)
if [[ "$MODE" == "deploy" ]]; then
  if [[ -z "${DEPLOY_ENV_FILE}" || ! -f "${DEPLOY_ENV_FILE}" ]]; then
    echo ""
    echo "⚠️  Không thấy ${DEPLOY_ENV_FILE} — deploy lần đầu cần file env của ${TARGET}."
    echo "    Local dùng .env.local — không đẩy lên SSH."
    exit 1
  fi
fi

echo ""
echo "[3/5] Uploading to ${SERVER_USER}@${SERVER_IP}..."
if [[ -n "${SERVER_PASSWORD}" ]]; then
  echo "    (SSH password lấy từ ${SSH_FILE#"$ROOT"/} — không hỏi mật khẩu)"
else
  echo "    (nhập mật khẩu SSH khi được hỏi, hoặc set SERVER_PASSWORD trong ${SSH_FILE#"$ROOT"/})"
fi

run "Prepare remote deploy dir" remote_ssh "${SERVER_USER}@${SERVER_IP}" "mkdir -p ${REMOTE_PATH}/deploy"
run "SCP artifacts" remote_scp "${SCP_FILES[@]}" "${SERVER_USER}@${SERVER_IP}:${REMOTE_PATH}/"

if [[ "$MODE" == "deploy" ]]; then
  # Remote compose đọc file tên .env. Bỏ SERVER_* để mật khẩu SSH không lên server.
  UPLOAD_ENV="$(mktemp)"
  grep -v -E '^(SERVER_IP|SERVER_USER|SERVER_PASSWORD|REMOTE_PATH)=' "$DEPLOY_ENV_FILE" > "$UPLOAD_ENV"
  run "SCP app env (${DEPLOY_ENV_FILE} → remote .env)" remote_scp "$UPLOAD_ENV" \
    "${SERVER_USER}@${SERVER_IP}:${REMOTE_PATH}/.env"
  rm -f "$UPLOAD_ENV"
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
  # Update: áp compose mới (service mới như clamav), rồi recreate app đã build
  SERVICES=()
  [[ "$BUILD_BACKEND" -eq 1 ]] && SERVICES+=(backend)
  [[ "$BUILD_FRONTEND" -eq 1 ]] && SERVICES+=(frontend)
  REMOTE_UP="mv -f docker-compose.clean.yml docker-compose.yml && ${REMOTE_LOAD}docker compose up -d && docker compose up -d --no-deps --force-recreate ${SERVICES[*]}"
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
echo " URL: http://${SERVER_IP}:${PUBLIC_PORT}"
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
