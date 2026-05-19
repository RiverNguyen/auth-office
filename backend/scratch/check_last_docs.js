const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const docs = await prisma.document.findMany({
    orderBy: { id: 'desc' },
    take: 10,
    include: {
      Creator: {
        select: {
          id: true,
          fullName: true,
          departmentId: true,
          Department: { select: { name: true, code: true, parentId: true } }
        }
      },
      DocApprovals: {
        select: {
          id: true,
          approverId: true,
          Approver: {
            select: {
              fullName: true,
              departmentId: true,
              Department: { select: { name: true, code: true } }
            }
          },
          status: true,
        }
      }
    }
  });
  console.log(JSON.stringify(docs, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
