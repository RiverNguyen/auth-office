const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');
const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('Admin@123', 10);
  await prisma.user.update({
    where: { username: 'toanvm' },
    data: {
      passwordHash,
      mustChangePassword: false,
      failedLoginCount: 0,
      lockedUntil: null
    }
  });
  console.log('Successfully reset toanvm password to "Admin@123" and cleared mustChangePassword/failedLoginCount flags!');
}

main().catch(err => {
  console.error(err);
}).finally(() => {
  prisma.$disconnect();
});
