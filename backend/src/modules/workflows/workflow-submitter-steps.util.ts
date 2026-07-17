import type { PrismaService } from '../../prisma/prisma.service';

export type WorkflowStepLike = {
  id: number;
  stepOrder: number;
  stepName?: string;
  actionType: string;
  assigneeType: string;
  assigneeId: string | null;
  conditions?: unknown;
  deadlineHours?: number | null;
  Assignees?: Array<{
    assigneeType: string;
    assigneeId: string | null;
    deadlineHours?: number | null;
    signOrder?: number;
  }>;
};

export type SubmitterStepFilterContext = {
  submitterRoleCode?: string | null;
  managerRoleId?: number | null;
  employeeRoleId?: number | null;
  creatorDepartmentId?: number | null;
};

/**
 * Trước đây dùng để auto-skip bước approve/review trùng vai trò người trình.
 * Đã tắt: dù trùng người / trùng role, người xử lý vẫn phải thao tác tay.
 */
export function isSubmitterRoleDuplicateStep(
  _step: Pick<
    WorkflowStepLike,
    'actionType' | 'assigneeType' | 'assigneeId' | 'conditions'
  >,
  _ctx: SubmitterStepFilterContext,
): boolean {
  return false;
}

/**
 * Không auto-skip bất kỳ bước nào khi trùng người trình ký.
 * Người trình nếu cũng là người ký/duyệt bước kế vẫn phải thao tác tay.
 */
export function shouldSkipWorkflowStepForSubmitter(
  _step: WorkflowStepLike,
  _createdByUsername: string,
  _resolvedAssigneeUsername: string | null,
  _specificAssignees: Record<string, string> | null | undefined,
  _roleCtx: SubmitterStepFilterContext,
): boolean {
  return false;
}

export async function loadSubmitterStepFilterContext(
  prisma: PrismaService,
  createdByUsername: string,
): Promise<SubmitterStepFilterContext> {
  const user = await prisma.userRole.findUnique({
    where: { username: createdByUsername },
    select: {
      Role: { select: { code: true } },
    },
  });
  const roles = await prisma.role.findMany({
    where: { code: { in: ['ROLE_MANAGER', 'ROLE_EMPLOYEE'] } },
    select: { id: true, code: true },
  });
  return {
    submitterRoleCode: user?.Role?.code ?? null,
    managerRoleId: roles.find((r) => r.code === 'ROLE_MANAGER')?.id ?? null,
    employeeRoleId: roles.find((r) => r.code === 'ROLE_EMPLOYEE')?.id ?? null,
    creatorDepartmentId: null,
  };
}

/** Bước tiếp theo sau `afterStepOrder` (không còn bỏ qua bước trùng người trình). */
export async function findNextWorkflowStepForSubmitter(
  steps: WorkflowStepLike[],
  afterStepOrder: number,
  context: {
    createdByUsername: string;
    specificAssignees?: Record<string, string> | null;
    roleCtx: SubmitterStepFilterContext;
  },
  resolveAssignee: (step: WorkflowStepLike) => Promise<string | null>,
): Promise<WorkflowStepLike | null> {
  const sorted = steps
    .filter((s) => s.stepOrder > afterStepOrder && s.actionType !== 'submit')
    .sort((a, b) => a.stepOrder - b.stepOrder);

  for (const step of sorted) {
    if (step.actionType === 'publish') {
      continue;
    }
    const assigneeUsername = await resolveAssignee(step);
    const skip = shouldSkipWorkflowStepForSubmitter(
      step,
      context.createdByUsername,
      assigneeUsername,
      context.specificAssignees ?? undefined,
      context.roleCtx,
    );
    if (!skip) {
      return step;
    }
  }
  return null;
}
