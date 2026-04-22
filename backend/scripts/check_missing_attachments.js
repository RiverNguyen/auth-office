const { PrismaClient } = require('@prisma/client');
const { existsSync } = require('fs');
const { resolve } = require('path');

const prisma = new PrismaClient();

const uploadsRoot = process.env.UPLOADS_ROOT || resolve(process.cwd(), 'uploads');
const limit = Number(process.env.CHECK_LIMIT || 20);

function toAbsolutePath(filePath) {
  const normalized = String(filePath || '').replace(/^\/+/, '');
  return resolve(process.cwd(), normalized);
}

async function main() {
  const rows = await prisma.docAttachment.findMany({
    where: { deletedAt: null, fileType: 'pdf' },
    select: {
      id: true,
      documentId: true,
      filePath: true,
      fileName: true,
      uploadedAt: true,
      Document: { select: { documentNumber: true, title: true } },
    },
    orderBy: { uploadedAt: 'desc' },
  });

  const missing = [];
  for (const row of rows) {
    const absolute = toAbsolutePath(row.filePath);
    if (!existsSync(absolute)) {
      missing.push({
        attachmentId: row.id,
        documentId: row.documentId,
        documentNumber: row.Document?.documentNumber || null,
        title: row.Document?.title || null,
        filePath: row.filePath,
        absolute,
        uploadedAt: row.uploadedAt,
      });
    }
  }

  const payload = {
    checkedAt: new Date().toISOString(),
    cwd: process.cwd(),
    uploadsRoot,
    totalPdfAttachments: rows.length,
    missingFiles: missing.length,
    sampleMissing: missing.slice(0, Math.max(1, limit)),
  };

  console.log(JSON.stringify(payload, null, 2));

  if (missing.length > 0) {
    process.exitCode = 2;
  }
}

main()
  .catch((error) => {
    console.error('[check_missing_attachments] failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
