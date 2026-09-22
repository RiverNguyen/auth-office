/**
 * One-shot: chuẩn hóa văn bản thu hồi bằng API cũ
 * (status vẫn signing/initial_signing…) → withdrawn.
 *
 * Chạy: cd backend && npx dotenv -e .env -- npx ts-node -r tsconfig-paths/register scripts/fix-legacy-recalled-docs.ts
 */
import { PrismaClient } from '@prisma/client';

const OPEN = [
  'submitted',
  'reviewing',
  'approved',
  'initial_signing',
  'signing',
  'signed',
  'publishing',
  'overdue',
] as const;

async function main() {
  const prisma = new PrismaClient();
  try {
    const candidates = await prisma.document.findMany({
      where: {
        deletedAt: null,
        status: { in: [...OPEN] },
      },
      select: { id: true, documentNumber: true, status: true },
    });

    let fixed = 0;
    for (const doc of candidates) {
      const last = await prisma.docHistory.findFirst({
        where: { documentId: doc.id },
        orderBy: { createdAt: 'desc' },
        select: { action: true },
      });
      if (last?.action !== 'recall') continue;

      await prisma.$transaction([
        prisma.docApproval.deleteMany({
          where: {
            documentId: doc.id,
            status: { in: ['waiting', 'processing'] },
          },
        }),
        prisma.signingSession.deleteMany({ where: { documentId: doc.id } }),
        prisma.document.update({
          where: { id: doc.id },
          data: { status: 'withdrawn' },
        }),
      ]);
      fixed += 1;
      console.log(
        `fixed #${doc.id} ${doc.documentNumber} ${doc.status} → withdrawn`,
      );
    }
    console.log(`Done. Fixed ${fixed}/${candidates.length} open docs scanned.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
