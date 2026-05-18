import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.findMany({
    where: { username: 'toanvm' },
    select: {
      id: true,
      fullName: true,
      username: true,
      signatureImage: true,
    }
  });
  console.log('--- User toanvm signatureImage ---');
  console.log(JSON.stringify(users, null, 2));

  await prisma.$disconnect();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
