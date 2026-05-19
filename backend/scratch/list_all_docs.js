const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const docs = await prisma.document.findMany({
    select: {
      id: true,
      documentNumber: true,
      title: true,
      status: true,
      createdBy: true,
      receiverDepartmentId: true,
      Creator: {
        select: {
          fullName: true,
          departmentId: true,
          Department: { select: { name: true } }
        }
      }
    }
  });
  console.log(JSON.stringify(docs, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
