const { PrismaClient } = require('@prisma/client');

process.env.DATABASE_URL = 'postgresql://bateco_admin:Bateco@SecurePass2026@localhost:5434/eoffice_test_local?schema=public';
const prisma = new PrismaClient();

async function main() {
  const app = await prisma.digitalSignatureApp.findFirst({ where: { code: 'MISA_ESIGN' } });
  if (!app) {
    console.error('MISA eSign app not found in Docker DB');
    return;
  }
  
  const cfg = { ...(app.apiConfig || {}) };
  cfg.clientSecret = 'e4f9a275-38c9-4475-9cb6-5436d6aae3e7';
  
  await prisma.digitalSignatureApp.update({
    where: { id: app.id },
    data: { apiConfig: cfg }
  });
  
  console.log('Successfully updated MISA eSign clientSecret in Docker database!');
  
  // Also verify user toanvm has certActivated true
  const user = await prisma.user.findFirst({ where: { username: 'toanvm' } });
  if (user && !user.certActivated) {
    await prisma.user.update({
      where: { id: user.id },
      data: { certActivated: true }
    });
    console.log('Activated cert for toanvm in Docker DB!');
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
