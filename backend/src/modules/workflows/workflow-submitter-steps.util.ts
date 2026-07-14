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

function assigneeIdAsNumber(assigneeId: string | null | undefined): number | null {
  if (assigneeId == null || assigneeId === '') return null;
  const n = Number(assigneeId);
  return Number.isFinite(n) ? n : null;
}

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

  const stepAssigneeNum = assigneeIdAsNumber(step.assigneeId);

  if (submitterRoleCode === 'ROLE_MANAGER' && managerRoleId != null) {
    if (step.assigneeType === 'role' && stepAssigneeNum === managerRoleId) {
      return true;
    }
    if (step.assigneeType === 'department_head') {
      if (!step.assigneeId || stepAssigneeNum === creatorDepartmentId) {
        return true;
      }
    }
  }

  if (submitterRoleCode === 'ROLE_EMPLOYEE' && employeeRoleId != null) {
    if (step.assigneeType === 'role' && stepAssigneeNum === employeeRoleId) {
      return true;
    }
  }

  return false;
}

export function shouldSkipWorkflowStepForSubmitter(
  step: WorkflowStepLike,
  createdByUsername: string,
  resolvedAssigneeUsername: string | null,
  specificAssignees: Record<string, string> | null | undefined,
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
  if (picked != null && picked !== createdByUsername) {
    return false;
  }
  return (
    resolvedAssigneeUsername != null &&
    resolvedAssigneeUsername === createdByUsername
  );
}

export async function loadSubmitterStepFilterContext(
  prisma: PrismaService,
  createdByUsername: string,
): Promise<SubmitterStepFilterContext> {
  const user = await prisma.userOrg.findUnique({
    where: { username: createdByUsername },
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
