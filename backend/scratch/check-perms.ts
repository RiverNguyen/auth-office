import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function check() {
  const roles = await prisma.role.findMany({
    select: {
      id: true,
      code: true,
      name: true,
      isSystem: true,
      RolePermissions: {
        select: {
          Permission: {
            select: { code: true }
          }
        }
      }
    }
  });

  console.log(JSON.stringify(roles, null, 2));
}

check()
  .catch(e => console.error(e))
  .finally(() => prisma.$disconnect());
