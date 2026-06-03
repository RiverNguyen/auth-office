#!/bin/sh
set -e

echo "🚀 Starting E-Office Backend Production Entrypoint..."

# Wait until Postgres accepts TCP connections (healthcheck can pass before Prisma is ready)
wait_for_postgres() {
  echo "⏳ Waiting for PostgreSQL at postgres:5432..."
  attempt=1
  max_attempts=30
  while [ "$attempt" -le "$max_attempts" ]; do
    if node -e "
const net = require('net');
const socket = net.createConnection({ host: 'postgres', port: 5432 });
socket.on('connect', () => { socket.end(); process.exit(0); });
socket.on('error', () => process.exit(1));
setTimeout(() => process.exit(1), 3000);
"; then
      echo "✅ PostgreSQL is reachable."
      return 0
    fi
    echo "   attempt ${attempt}/${max_attempts} — retrying in 2s..."
    attempt=$((attempt + 1))
    sleep 2
  done
  echo "❌ PostgreSQL did not become reachable. Check: docker compose ps && docker logs eoffice_db_prod"
  return 1
}

if echo "${DATABASE_URL:-}" | grep -q '\${'; then
  echo "❌ DATABASE_URL still contains unexpanded variables (e.g. \${POSTGRES_USER})."
  echo "   Use docker-compose environment DATABASE_URL or set a full URL in .env."
  exit 1
fi

wait_for_postgres

# 1. Sync database migrations
echo "🔄 Synchronizing database migrations..."
npx prisma migrate deploy

# 2. Seed production data (Idempotent)
echo "🌱 Seeding system data..."
npm run seed:prod

# 3. Start the application
echo "🟢 Starting application..."
exec node dist/main
