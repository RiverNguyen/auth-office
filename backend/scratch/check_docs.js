const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const docs = await prisma.document.findMany({
    where: {
      documentNumber: { in: ['VB-2026-0071', 'VB-2026-0070'] }
    },
    include: {
      Creator: {
        select: { fullName: true, departmentId: true }
      },
      DocApprovals: {
        select: {
          id: true,
          approverId: true,
          Approver: { select: { fullName: true } },
          status: true,
        }
      }
    }
  });
  console.log(JSON.stringify(docs, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
