import { PrismaClient } from '@prisma/client';

export async function purgeLocalPositions(prisma: PrismaClient) {
  const positionCount = await prisma.position.count();

  const result = await prisma.$transaction(async (tx) => {
    const clearedUsers = await tx.user.updateMany({
      where: { positionId: { not: null } },
      data: { positionId: null },
    });

    const clearedWorkflowSteps = await tx.workflowStep.updateMany({
      where: { assigneeType: 'position' },
      data: { assigneeId: null },
    });

    const clearedStepAssignees = await tx.workflowStepAssignee.updateMany({
      where: { assigneeType: 'position' },
      data: { assigneeId: null },
    });

    const deleted = await tx.position.deleteMany({});

    return {
      positionCount,
      clearedUsers: clearedUsers.count,
      clearedWorkflowSteps: clearedWorkflowSteps.count,
      clearedStepAssignees: clearedStepAssignees.count,
      deletedPositions: deleted.count,
    };
  });

  return result;
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const result = await purgeLocalPositions(prisma);
    console.log(
      `Cleared positionId on ${result.clearedUsers} user(s), ` +
        `${result.clearedWorkflowSteps} workflow step(s), ` +
        `${result.clearedStepAssignees} step assignee(s). ` +
        `Deleted ${result.deletedPositions}/${result.positionCount} local position(s).`,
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
