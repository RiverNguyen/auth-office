import { existsSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

type AttachmentRow = {
  id: number;
  fileName: string;
  filePath: string | null;
};

/**
 * Build prisma update ops that point attachments back to an earlier
 * `_signed_NN` version (or the original unstamped PDF when targetVer = 0).
 */
export function buildRevertSignedAttachmentOps(params: {
  prisma: {
    docAttachment: { update: (args: any) => any };
  };
  attachments: AttachmentRow[];
  uploadedByUsername: string;
  /** How many signed versions to peel off (1 = previous file). */
  versionsToRevert?: number;
}): any[] {
  const { prisma, attachments, uploadedByUsername } = params;
  const versionsToRevert = Math.max(1, params.versionsToRevert ?? 1);
  const ops: any[] = [];
  const uploadRoot = join(process.cwd(), 'uploads');
  const pad2 = (n: number) => n.toString().padStart(2, '0');

  for (const attachment of attachments) {
    const signedRegex = /^(.*)_signed_(\d+)\.pdf$/i;
    const match = attachment.fileName.match(signedRegex);
    if (!match) continue;

    const baseName = match[1];
    const currentVer = parseInt(match[2], 10);
    const prevVer = Math.max(0, currentVer - versionsToRevert);

    const prevFileName =
      prevVer === 0
        ? `${baseName}.pdf`
        : `${baseName}_signed_${pad2(prevVer)}.pdf`;

    const candidatePaths = [
      {
        filePath: `/uploads/signed/${prevFileName}`,
        absPath: join(uploadRoot, 'signed', prevFileName),
      },
      {
        filePath: `/uploads/documents/${prevFileName}`,
        absPath: join(uploadRoot, 'documents', prevFileName),
      },
      {
        filePath: `/uploads/${prevFileName}`,
        absPath: join(uploadRoot, prevFileName),
      },
    ];

    if (prevVer === 0) {
      try {
        const docsDir = join(uploadRoot, 'documents');
        if (existsSync(docsDir)) {
          const files = readdirSync(docsDir) as string[];
          const matchingFile = files.find(
            (f: string) => f === prevFileName || f.startsWith(baseName),
          );
          if (matchingFile) {
            candidatePaths.unshift({
              filePath: `/uploads/documents/${matchingFile}`,
              absPath: join(docsDir, matchingFile),
            });
          }
        }
      } catch {
        /* ignore scan errors */
      }
    }

    const found = candidatePaths.find(
      (c) =>
        existsSync(c.absPath) &&
        attachment.fileName !== c.filePath.split('/').pop(),
    );

    if (!found) continue;

    const st = statSync(found.absPath);
    ops.push(
      prisma.docAttachment.update({
        where: { id: attachment.id },
        data: {
          uploadedByUsername,
          fileName: found.filePath.split('/').pop()!,
          filePath: found.filePath,
          fileSize: BigInt(st.size),
          fileHash: `reverted_v${prevVer}`,
        },
      }),
    );
  }

  return ops;
}
