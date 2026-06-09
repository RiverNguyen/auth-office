import { PrismaClient } from '@prisma/client';

export async function purgeNonAdminUsers(prisma: PrismaClient) {
  const admin = await prisma.user.findFirst({
    where: { username: 'admin', deletedAt: null },
    select: { id: true },
  });

  if (!admin) {
    throw new Error('Admin user (username=admin) not found');
  }

  const nonAdminIds = (
    await prisma.user.findMany({
      where: { id: { not: admin.id }, deletedAt: null },
      select: { id: true },
    })
  ).map((u) => u.id);

  if (!nonAdminIds.length) {
    return { deletedUsers: 0, adminId: admin.id };
  }

  await prisma.$transaction(async (tx) => {
    await tx.department.updateMany({
      where: { managerId: { in: nonAdminIds } },
      data: { managerId: null },
    });

    await tx.signingSession.deleteMany({
      where: { userId: { in: nonAdminIds } },
    });

    await tx.docApproval.deleteMany({
      where: {
        OR: [
          { approverId: { in: nonAdminIds } },
          { delegatedToUserId: { in: nonAdminIds } },
        ],
      },
    });
    await tx.docSignature.deleteMany({
      where: { signerId: { in: nonAdminIds } },
    });
    await tx.docPublish.deleteMany({
      where: { publishedBy: { in: nonAdminIds } },
    });
    await tx.docHistory.deleteMany({
      where: { userId: { in: nonAdminIds } },
    });
    await tx.docRevision.deleteMany({
      where: { changedBy: { in: nonAdminIds } },
    });
    await tx.docAttachment.deleteMany({
      where: { uploadedBy: { in: nonAdminIds } },
    });

    await tx.document.deleteMany({
      where: { createdBy: { in: nonAdminIds } },
    });

    await tx.notification.deleteMany({
      where: { userId: { in: nonAdminIds } },
    });
    await tx.departmentGroupMember.deleteMany({
      where: { userId: { in: nonAdminIds } },
    });
    await tx.signDelegation.deleteMany({
      where: {
        OR: [
          { delegateId: { in: nonAdminIds } },
          { delegatorId: { in: nonAdminIds } },
        ],
      },
    });
    await tx.userCertificate.deleteMany({
      where: { userId: { in: nonAdminIds } },
    });
    await tx.passwordHistory.deleteMany({
      where: { userId: { in: nonAdminIds } },
    });
    await tx.aiChatHistory.deleteMany({
      where: { userId: { in: nonAdminIds } },
    });
    await tx.systemLog.deleteMany({
      where: { userId: { in: nonAdminIds } },
    });

    await tx.workflow.updateMany({
      where: { createdBy: { in: nonAdminIds } },
      data: { createdBy: admin.id },
    });

    await tx.user.deleteMany({
      where: { id: { in: nonAdminIds } },
    });
  });

  return { deletedUsers: nonAdminIds.length, adminId: admin.id };
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const result = await purgeNonAdminUsers(prisma);
    console.log(
      `Removed ${result.deletedUsers} non-admin users. Kept admin id=${result.adminId}.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
