#!/usr/bin/env bash
# Cấp SSL cho https://office.batecoportal.vn (Nginx :443 → :8888)
# Chạy trên VPS: sudo bash deploy/setup-ssl-443.sh [self-signed|le-standalone|le-dns]
set -euo pipefail

DOMAIN="${DOMAIN:-office.batecoportal.vn}"
EMAIL="${CERTBOT_EMAIL:-ngiang1309@gmail.com}"
MODE="${1:-self-signed}"
NGINX_SITE="/etc/nginx/sites-available/office.batecoportal.vn"
LE_DIR="/etc/letsencrypt/live/${DOMAIN}"
SELF_CERT="/etc/ssl/certs/${DOMAIN}.crt"
SELF_KEY="/etc/ssl/private/${DOMAIN}.key"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Chạy với sudo: sudo bash $0 $MODE"
  exit 1
fi

install_self_signed() {
  mkdir -p /etc/ssl/private /etc/ssl/certs
  if [[ ! -f "$SELF_CERT" ]]; then
    openssl req -x509 -nodes -days 825 -newkey rsa:2048 \
      -keyout "$SELF_KEY" \
      -out "$SELF_CERT" \
      -subj "/CN=${DOMAIN}"
    chmod 600 "$SELF_KEY"
  fi
  sed "s|/etc/letsencrypt/live/${DOMAIN}/fullchain.pem|${SELF_CERT}|; s|/etc/letsencrypt/live/${DOMAIN}/privkey.pem|${SELF_KEY}|" \
    "$(dirname "$0")/nginx-office-443-ssl.conf" > "$NGINX_SITE"
}

install_le_paths() {
  if [[ ! -f "${LE_DIR}/fullchain.pem" ]]; then
    echo "Chưa có cert tại ${LE_DIR}"
    exit 1
  fi
  cp "$(dirname "$0")/nginx-office-443-ssl.conf" "$NGINX_SITE"
}

issue_le_standalone() {
  echo "Tạm dừng Nextcloud (chiếm port 80)..."
  snap stop nextcloud || true
  certbot certonly --standalone \
    -d "$DOMAIN" \
    --agree-tos -m "$EMAIL" \
    --non-interactive \
    --preferred-challenges http
  snap start nextcloud
}

issue_le_dns() {
  echo "Thêm bản ghi TXT trên Mắt Bão khi Certbot hỏi (_acme-challenge.${DOMAIN})"
  certbot certonly --manual \
    --preferred-challenges dns \
    -d "$DOMAIN" \
    --agree-tos -m "$EMAIL"
}

enable_nginx() {
  ln -sf "$NGINX_SITE" /etc/nginx/sites-enabled/office.batecoportal.vn
  rm -f /etc/nginx/sites-enabled/default 2>/dev/null || true
  nginx -t
  systemctl enable nginx
  systemctl restart nginx
}

case "$MODE" in
  self-signed)
    echo "=== SSL tự ký (LAN / tạm, trình duyệt có thể cảnh báo) ==="
    install_self_signed
    ;;
  le-standalone)
    echo "=== Let's Encrypt (cần port 80 từ internet → VPS, tạm tắt Nextcloud) ==="
    issue_le_standalone
    install_le_paths
    ;;
  le-dns)
    echo "=== Let's Encrypt DNS (không cần mở 80, thêm TXT trên Mắt Bão) ==="
    issue_le_dns
    install_le_paths
    ;;
  *)
    echo "Cách dùng: sudo bash $0 [self-signed|le-standalone|le-dns]"
    exit 1
    ;;
esac

enable_nginx
echo ""
echo "Xong. Kiểm tra:"
echo "  curl -vk https://127.0.0.1 -H \"Host: ${DOMAIN}\""
echo "  https://${DOMAIN}"
echo ""
if [[ "$MODE" == "self-signed" ]]; then
  echo "Cert tự ký: ${SELF_CERT}"
  echo "Để SSL xanh (Let's Encrypt): IT mở NAT 80→VPS rồi chạy: sudo bash $0 le-standalone"
  echo "Hoặc không cần NAT 80: sudo bash $0 le-dns"
fi
