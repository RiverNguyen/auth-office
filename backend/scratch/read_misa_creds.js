const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
async function main() {
  const u = await p.user.findFirst({
    where: { username: 'toanvm' },
    select: {
      digitalSignatureProvider: true,
      digitalSignatureUsername: true,
      digitalSignaturePassword: true,
    },
  });
  const a = await p.digitalSignatureApp.findFirst({ where: { code: 'MISA_ESIGN' } });
  console.log('user', u);
  console.log('apiConfig', JSON.stringify(a?.apiConfig, null, 2));
}
main().finally(() => p.$disconnect());
