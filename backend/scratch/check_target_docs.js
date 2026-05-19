const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const docs = await prisma.document.findMany({
    where: {
      documentNumber: { in: ['VB-2026-0070', 'VB-2026-0071', 'VB-2026-0073', 'VB-2026-0074', 'VB-2026-0075'] }
    },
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
