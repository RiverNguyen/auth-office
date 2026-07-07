import type { PrismaService } from '../../prisma/prisma.service';

export type WorkflowStepLike = {
  id: number;
  stepOrder: number;
  stepName?: string;
  actionType: string;
  assigneeType: string;
  assigneeId: number | null;
  conditions?: unknown;
  deadlineHours?: number | null;
  Assignees?: Array<{
    assigneeType: string;
    assigneeId: number | null;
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

/** Bước trùng vai trò với người trình ký (vẫn giữ Ban hành / Trình ký). */
export function isSubmitterRoleDuplicateStep(
  step: Pick<
    WorkflowStepLike,
    'actionType' | 'assigneeType' | 'assigneeId' | 'conditions'
  >,
  ctx: SubmitterStepFilterContext,
): boolean {
  // Không auto-skip các bước ký (ký số/ký nháy). Người trình vẫn có thể là người ký.
  if (
    step.actionType === 'submit' ||
    step.actionType === 'publish' ||
    step.actionType === 'sign' ||
    step.actionType === 'initial_sign'
  ) {
    return false;
  }

  // Một số luồng dùng approve/review nhưng cấu hình "chỉ ký nháy" (initialSignOnly).
  // Trường hợp này vẫn phải coi là bước ký → không auto-skip.
  const c = step.conditions as Record<string, unknown> | null | undefined;
  if (c?.initialSignOnly === true) {
    return false;
  }
  const {
    submitterRoleCode,
    managerRoleId,
    employeeRoleId,
    creatorDepartmentId,
  } = ctx;

  if (submitterRoleCode === 'ROLE_MANAGER' && managerRoleId != null) {
    if (step.assigneeType === 'role' && step.assigneeId === managerRoleId) {
      return true;
    }
    if (step.assigneeType === 'department_head') {
      if (!step.assigneeId || step.assigneeId === creatorDepartmentId) {
        return true;
      }
    }
  }

  if (submitterRoleCode === 'ROLE_EMPLOYEE' && employeeRoleId != null) {
    if (step.assigneeType === 'role' && step.assigneeId === employeeRoleId) {
      return true;
    }
  }

  return false;
}

export function shouldSkipWorkflowStepForSubmitter(
  step: WorkflowStepLike,
  createdBy: number,
  resolvedAssigneeId: number | null,
  specificAssignees: Record<string, number> | null | undefined,
  roleCtx: SubmitterStepFilterContext,
): boolean {
  // Không auto-skip các bước ký (ký số/ký nháy). Người trình vẫn có thể là người ký.
  if (step.actionType === 'sign' || step.actionType === 'initial_sign') {
    return false;
  }

  // Một số luồng dùng approve/review nhưng cấu hình "chỉ ký nháy" (initialSignOnly).
  // Trường hợp này vẫn phải coi là bước ký → không auto-skip.
  const c = step.conditions as Record<string, unknown> | null | undefined;
  if (c?.initialSignOnly === true) {
    return false;
  }
  if (isSubmitterRoleDuplicateStep(step, roleCtx)) {
    return true;
  }
  if (step.actionType === 'submit' || step.actionType === 'publish') {
    return false;
  }
  const picked =
    specificAssignees?.[step.id] ?? specificAssignees?.[String(step.id)];
  if (picked != null && picked !== createdBy) {
    return false;
  }
  return resolvedAssigneeId != null && resolvedAssigneeId === createdBy;
}

export async function loadSubmitterStepFilterContext(
  prisma: PrismaService,
  createdBy: number,
): Promise<SubmitterStepFilterContext> {
  const user = await prisma.user.findUnique({
    where: { id: createdBy },
    select: {
      departmentId: true,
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
    creatorDepartmentId: user?.departmentId ?? null,
  };
}

/** Bước tiếp theo sau `afterStepOrder`, bỏ qua bước trùng người/vai trò trình ký. */
export async function findNextWorkflowStepForSubmitter(
  steps: WorkflowStepLike[],
  afterStepOrder: number,
  context: {
    createdBy: number;
    specificAssignees?: Record<string, number> | null;
    roleCtx: SubmitterStepFilterContext;
  },
  resolveAssignee: (step: WorkflowStepLike) => Promise<number | null>,
): Promise<WorkflowStepLike | null> {
  const sorted = steps
    .filter((s) => s.stepOrder > afterStepOrder && s.actionType !== 'submit')
    .sort((a, b) => a.stepOrder - b.stepOrder);

  for (const step of sorted) {
    if (step.actionType === 'publish') {
      continue;
    }
    const assigneeId = await resolveAssignee(step);
    const skip = shouldSkipWorkflowStepForSubmitter(
      step,
      context.createdBy,
      assigneeId,
      context.specificAssignees ?? undefined,
      context.roleCtx,
    );
    if (!skip) {
      return step;
    }
  }
  return null;
}
