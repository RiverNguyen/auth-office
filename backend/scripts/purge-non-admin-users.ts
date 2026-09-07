import { PrismaClient } from '@prisma/client';

/** Seeded / protected E-Office admin usernames (case-insensitive). */
const KEEP_ADMIN_USERNAMES = ['TUANDH', 'GIANGDG'];

export async function purgeNonAdminUsers(prisma: PrismaClient) {
  const keepLower = new Set(
    KEEP_ADMIN_USERNAMES.map((u) => u.trim().toLowerCase()),
  );

  const keepAdmins = await prisma.userRole.findMany({
    where: {
      deletedAt: null,
      OR: KEEP_ADMIN_USERNAMES.map((username) => ({
        username: { equals: username, mode: 'insensitive' as const },
      })),
    },
    select: { username: true },
  });

  if (!keepAdmins.length) {
    throw new Error(
      `No protected admin profiles found (expected one of: ${KEEP_ADMIN_USERNAMES.join(', ')})`,
    );
  }

  const keepUsernames = keepAdmins.map((u) => u.username);
  const primaryAdmin =
    keepUsernames.find((u) => u.toLowerCase() === 'tuandh') ||
    keepUsernames[0];

  const nonAdminUsernames = (
    await prisma.userRole.findMany({
      where: {
        deletedAt: null,
        NOT: {
          OR: KEEP_ADMIN_USERNAMES.map((username) => ({
            username: { equals: username, mode: 'insensitive' as const },
          })),
        },
      },
      select: { username: true },
    })
  )
    .map((u) => u.username)
    .filter((u) => !keepLower.has(u.toLowerCase()));

  if (!nonAdminUsernames.length) {
    return { deletedUsers: 0, adminUsername: primaryAdmin };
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
      data: { createdByUsername: primaryAdmin },
    });

    await tx.userRole.deleteMany({
      where: { username: { in: nonAdminUsernames } },
    });
  });

  return {
    deletedUsers: nonAdminUsernames.length,
    adminUsername: primaryAdmin,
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
