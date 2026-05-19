const { PrismaClient } = require('@prisma/client');

// Use port 5434
const prisma = new PrismaClient({
  datasources: {
    db: {
      url: 'postgresql://bateco_admin:Bateco@SecurePass2026@localhost:5434/eoffice_test_local?schema=public',
    },
  },
});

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
          Department: { select: { name: true, code: true } }
        }
      }
    }
  });
  console.log(JSON.stringify(docs, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
