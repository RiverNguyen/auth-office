import { PrismaClient } from '@prisma/client';

export async function purgeNonAdminUsers(prisma: PrismaClient) {
  const admin = await prisma.userOrg.findFirst({
    where: { username: 'admin', deletedAt: null },
    select: { username: true },
  });

  if (!admin) {
    throw new Error('Admin user (username=admin) not found');
  }

  const nonAdminUsernames = (
    await prisma.userOrg.findMany({
      where: { username: { not: admin.username }, deletedAt: null },
      select: { username: true },
    })
  ).map((u) => u.username);

  if (!nonAdminUsernames.length) {
    return { deletedUsers: 0, adminUsername: admin.username };
  }

  await prisma.$transaction(async (tx) => {
    await tx.department.updateMany({
      where: { managerUsername: { in: nonAdminUsernames } },
      data: { managerUsername: null },
    });

    await tx.signingSession.deleteMany({
      where: { username: { in: nonAdminUsernames } },
    });

    await tx.docApproval.deleteMany({
      where: {
        OR: [
          { approverUsername: { in: nonAdminUsernames } },
          { delegatedToUsername: { in: nonAdminUsernames } },
        ],
      },
    });
    await tx.docSignature.deleteMany({
      where: { signerUsername: { in: nonAdminUsernames } },
    });
    await tx.docPublish.deleteMany({
      where: { publishedByUsername: { in: nonAdminUsernames } },
    });
    await tx.docHistory.deleteMany({
      where: { username: { in: nonAdminUsernames } },
    });
    await tx.docRevision.deleteMany({
      where: { changedByUsername: { in: nonAdminUsernames } },
    });
    await tx.docAttachment.deleteMany({
      where: { uploadedByUsername: { in: nonAdminUsernames } },
    });

    await tx.document.deleteMany({
      where: { createdByUsername: { in: nonAdminUsernames } },
    });

    await tx.notification.deleteMany({
      where: { username: { in: nonAdminUsernames } },
    });
    await tx.departmentGroupMember.deleteMany({
      where: { username: { in: nonAdminUsernames } },
    });
    await tx.signDelegation.deleteMany({
      where: {
        OR: [
          { delegateUsername: { in: nonAdminUsernames } },
          { delegatorUsername: { in: nonAdminUsernames } },
        ],
      },
    });
    await tx.userCertificate.deleteMany({
      where: { username: { in: nonAdminUsernames } },
    });
    await tx.aiChatHistory.deleteMany({
      where: { username: { in: nonAdminUsernames } },
    });
    await tx.systemLog.deleteMany({
      where: { username: { in: nonAdminUsernames } },
    });

    await tx.workflow.updateMany({
      where: { createdByUsername: { in: nonAdminUsernames } },
      data: { createdByUsername: admin.username },
    });

    await tx.userOrg.deleteMany({
      where: { username: { in: nonAdminUsernames } },
    });
  });

  return {
    deletedUsers: nonAdminUsernames.length,
    adminUsername: admin.username,
  };
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const result = await purgeNonAdminUsers(prisma);
    console.log(
      `Removed ${result.deletedUsers} non-admin users. Kept admin username=${result.adminUsername}.`,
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
