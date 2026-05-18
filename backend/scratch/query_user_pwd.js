const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const user = await prisma.user.findFirst({
    where: { username: 'toanvm' }
  });
  console.log('toanvm User Record:', JSON.stringify(user, null, 2));
  const admin = await prisma.user.findFirst({
    where: { username: 'admin' }
  });
  console.log('admin User Record:', JSON.stringify(admin, null, 2));
}

main().catch(err => {
  console.error(err);
}).finally(() => {
  prisma.$disconnect();
});
