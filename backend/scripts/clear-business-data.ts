import { PrismaClient } from '@prisma/client';

/**
 * Remove all application data while keeping the user/authorization tables.
 * Branches are retained because roles and user certificates reference them.
 */
const KEEP_TABLES = new Set([
  '_prisma_migrations',
  'branches',
  'user_roles',
  'roles',
  'permissions',
  'role_permissions',
  'user_certificates',
  'user_digital_signature_credentials',
  'user_device_tokens',
]);

async function main() {
  const prisma = new PrismaClient();
  try {
    const result = await prisma.$queryRaw<Array<{ tablename: string }>>`
      SELECT tablename
      FROM pg_tables
      WHERE schemaname = 'public'
      ORDER BY tablename
    `;
    const tables = result
      .map((row) => row.tablename)
      .filter((table) => !KEEP_TABLES.has(table));

    if (tables.length > 0) {
      const identifiers = tables.map((table) => `"public"."${table.replace(/"/g, '""')}"`).join(', ');
      await prisma.$executeRawUnsafe(
        `TRUNCATE TABLE ${identifiers} RESTART IDENTITY CASCADE`,
      );
    }

    console.log(`Cleared ${tables.length} business tables.`);
    console.log(`Kept: ${Array.from(KEEP_TABLES).join(', ')}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
