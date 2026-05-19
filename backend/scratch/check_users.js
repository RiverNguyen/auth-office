const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.findMany({
    select: {
      id: true,
      fullName: true,
      username: true,
      departmentId: true,
      Department: {
        select: {
          id: true,
          name: true,
          code: true,
          parentId: true,
          type: true,
        }
      },
      Position: {
        select: {
          id: true,
          name: true,
          code: true,
        }
      },
      Role: {
        select: {
          code: true,
        }
      }
    }
  });
  console.log(JSON.stringify(users, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
