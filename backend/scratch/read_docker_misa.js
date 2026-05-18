const { PrismaClient } = require('@prisma/client');

process.env.DATABASE_URL = 'postgresql://bateco_admin:Bateco@SecurePass2026@localhost:5434/eoffice_test_local?schema=public';
const prisma = new PrismaClient();

async function main() {
  const app = await prisma.digitalSignatureApp.findFirst({ where: { code: 'MISA_ESIGN' } });
  console.log('DOCKER MISA APP:', JSON.stringify(app, null, 2));
  
  const user = await prisma.user.findFirst({ where: { username: 'toanvm' } });
  console.log('DOCKER TOANVM USER:', JSON.stringify(user, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
