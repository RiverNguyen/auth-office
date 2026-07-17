import type { WorkflowStep } from "@/services/workflowService";

export type SubmitterStepFilterContext = {
  submitterRoleCode?: string;
  managerRoleId?: number | null;
  employeeRoleId?: number | null;
  creatorDepartmentId?: number | null;
};

/**
 * Trước đây ẩn bước trùng role người trình.
 * Đã tắt: hiển thị đủ bước để người xử lý (kể cả trùng người trình) thao tác tay.
 */
export function isSubmitterRoleDuplicateStep(
  _step: Pick<WorkflowStep, "actionType" | "assigneeType" | "assigneeId">,
  _ctx: SubmitterStepFilterContext,
): boolean {
  return false;
}

/**
 * Trước đây coi bước trùng người trình là duplicate (ẩn khi soạn VB).
 * Đã tắt — vẫn hiện bước đó để gán người / theo dõi.
 */
export function isSubmitterDuplicateWorkflowStep(
  _step: Pick<WorkflowStep, "actionType" | "id" | "assigneeType" | "assigneeId">,
  _submitterUserId: string | number | null | undefined,
  _resolveStepUserId: (
    step: WorkflowStep,
  ) => string | number | null | undefined,
  _specificAssignees: Record<string, string | number>,
  _roleCtx?: SubmitterStepFilterContext,
): boolean {
  return false;
}

export function filterVisibleWorkflowSteps<T extends WorkflowStep>(
  steps: T[],
  isDuplicate: (step: T) => boolean,
): T[] {
  return steps.filter((s) => !isDuplicate(s));
}
