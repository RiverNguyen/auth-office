import { PrismaClient } from '@prisma/client';

export async function purgeLocalDepartments(prisma: PrismaClient) {
  const departmentCount = await prisma.department.count();
  const groupCount = await prisma.departmentGroup.count();

  const result = await prisma.$transaction(async (tx) => {
    const clearedUsers = await tx.user.updateMany({
      where: { departmentId: { not: null } },
      data: { departmentId: null },
    });

    const clearedDocuments = await tx.document.updateMany({
      where: { receiverDepartmentId: { not: null } },
      data: { receiverDepartmentId: null },
    });

    await tx.department.updateMany({
      data: { managerId: null, parentId: null },
    });

    const deletedMembers = await tx.departmentGroupMember.deleteMany({});
    const deletedGroups = await tx.departmentGroup.deleteMany({});
    const deletedDomains = await tx.departmentDomain.deleteMany({});
    const deletedDepartments = await tx.department.deleteMany({});

    return {
      departmentCount,
      groupCount,
      clearedUsers: clearedUsers.count,
      clearedDocuments: clearedDocuments.count,
      deletedMembers: deletedMembers.count,
      deletedGroups: deletedGroups.count,
      deletedDomains: deletedDomains.count,
      deletedDepartments: deletedDepartments.count,
    };
  });

  return result;
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const result = await purgeLocalDepartments(prisma);
    console.log(
      [
        `Cleared departmentId on ${result.clearedUsers} user(s).`,
        `Cleared receiverDepartmentId on ${result.clearedDocuments} document(s).`,
        `Deleted ${result.deletedMembers} group member(s), ${result.deletedGroups}/${result.groupCount} group(s), ${result.deletedDomains} department-domain link(s).`,
        `Deleted ${result.deletedDepartments}/${result.departmentCount} department(s).`,
      ].join(' '),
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
