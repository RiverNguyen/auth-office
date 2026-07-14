import type { WorkflowStep } from "@/services/workflowService";

export type SubmitterStepFilterContext = {
  submitterRoleCode?: string;
  managerRoleId?: number | null;
  employeeRoleId?: number | null;
  creatorDepartmentId?: number | null;
};

/** Bước trùng vai trò/người với người trình ký (không hiển thị; vẫn giữ Ban hành). */
export function isSubmitterRoleDuplicateStep(
  step: Pick<WorkflowStep, "actionType" | "assigneeType" | "assigneeId">,
  ctx: SubmitterStepFilterContext,
): boolean {
  if (step.actionType === "submit" || step.actionType === "publish") {
    return false;
  }
  const {
    submitterRoleCode,
    managerRoleId,
    employeeRoleId,
    creatorDepartmentId,
  } = ctx;

  if (submitterRoleCode === "ROLE_MANAGER" && managerRoleId != null) {
    if (
      step.assigneeType === "role" &&
      Number(step.assigneeId) === managerRoleId
    ) {
      return true;
    }
    if (step.assigneeType === "department_head") {
      if (
        !step.assigneeId ||
        Number(step.assigneeId) === creatorDepartmentId
      ) {
        return true;
      }
    }
  }

  if (submitterRoleCode === "ROLE_EMPLOYEE" && employeeRoleId != null) {
    if (
      step.assigneeType === "role" &&
      Number(step.assigneeId) === employeeRoleId
    ) {
      return true;
    }
  }

  return false;
}

/** Bước trùng người trình ký — không hiển thị khi soạn văn bản (trừ Trình ký và Ban hành). */
export function isSubmitterDuplicateWorkflowStep(
  step: Pick<WorkflowStep, "actionType" | "id" | "assigneeType" | "assigneeId">,
  submitterUserId: string | number | null | undefined,
  resolveStepUserId: (
    step: WorkflowStep,
  ) => string | number | null | undefined,
  specificAssignees: Record<string, string | number>,
  roleCtx?: SubmitterStepFilterContext,
): boolean {
  if (roleCtx && isSubmitterRoleDuplicateStep(step, roleCtx)) {
    return true;
  }
  if (step.actionType === "submit" || step.actionType === "publish") {
    return false;
  }
  if (submitterUserId == null || submitterUserId === "") {
    return false;
  }
  const submitterKey = String(submitterUserId);
  const key = String(step.id);
  const picked = specificAssignees[key];
  if (picked != null && String(picked) !== submitterKey) {
    return false;
  }
  const resolved = resolveStepUserId(step as WorkflowStep);
  return resolved != null && String(resolved) === submitterKey;
}

export function filterVisibleWorkflowSteps<T extends WorkflowStep>(
  steps: T[],
  isDuplicate: (step: T) => boolean,
): T[] {
  return steps.filter((s) => !isDuplicate(s));
}
