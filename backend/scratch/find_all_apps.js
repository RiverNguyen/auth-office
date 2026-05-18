const { PrismaClient } = require('@prisma/client');
process.env.DATABASE_URL = 'postgresql://bateco_admin:Bateco@SecurePass2026@localhost:5434/eoffice_test_local?schema=public';
const prisma = new PrismaClient();

async function main() {
  const apps = await prisma.digitalSignatureApp.findMany();
  console.log('All Apps:', JSON.stringify(apps, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
