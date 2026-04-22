#!/bin/sh
set -e

echo "🚀 Starting E-Office Backend Production Entrypoint..."

# 1. Sync database migrations
echo "🔄 Synchronizing database migrations..."
# npx prisma db push --accept-data-loss
npx prisma migrate deploy

# 2. Seed production data (Idempotent)
echo "🌱 Seeding system data..."
npm run seed:prod

# 3. Start the application
echo "🟢 Starting application..."
exec node dist/src/main
