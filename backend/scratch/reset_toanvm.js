const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');
const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('123456', 10);
  await prisma.user.update({
    where: { username: 'toanvm' },
    data: {
      passwordHash,
      mustChangePassword: false,
      failedLoginCount: 0,
      lockedUntil: null
    }
  });
  console.log('Successfully reset toanvm password to "123456" and cleared mustChangePassword flag!');
}

main().catch(err => {
  console.error(err);
}).finally(() => {
  prisma.$disconnect();
});
