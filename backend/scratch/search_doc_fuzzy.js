const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const docs = await prisma.document.findMany({
    where: {
      OR: [
        { title: { contains: 'phòng phẩm' } },
        { title: { contains: 'Test' } },
        { documentNumber: { contains: '007' } }
      ]
    },
    include: {
      Creator: {
        select: { fullName: true, departmentId: true, Department: { select: { name: true } } }
      },
      DocApprovals: {
        select: {
          id: true,
          approverId: true,
          Approver: { select: { fullName: true, departmentId: true, Department: { select: { name: true } } } },
          status: true,
        }
      }
    }
  });
  console.log(JSON.stringify(docs, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
