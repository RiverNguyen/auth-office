export type WorkflowStepLike = {
  actionType?: string | null;
  conditions?: unknown;
};

/** Bước chỉ hiển thị giao diện ký nháy (ảnh), không ký số CA. */
export function isWorkflowStepInitialSignOnly(
  step: WorkflowStepLike | null | undefined,
): boolean {
  if (!step?.actionType) return false;
  if (step.actionType === "initial_sign") return true;
  const c = step.conditions as Record<string, unknown> | null | undefined;
  return c?.initialSignOnly === true;
}

/** Ưu tiên override trên văn bản, sau đó cấu hình bước luồng. */
export function resolveDocumentStepInitialSign(
  step: (WorkflowStepLike & { id?: number }) | null | undefined,
  documentOverrides?: Record<string, boolean> | null,
): boolean {
  if (!step?.actionType) return false;
  if (step.id != null && documentOverrides) {
    const key = String(step.id);
    if (Object.prototype.hasOwnProperty.call(documentOverrides, key)) {
      return documentOverrides[key] === true;
    }
  }
  return isWorkflowStepInitialSignOnly(step);
}

/** Chuẩn hóa map gửi API: mỗi bước có thể cấu hình ký nháy. */
export function buildStepInitialSignOverridesPayload(
  userOverrides: Record<string, boolean>,
  steps: Array<{
    id: number;
    actionType?: string | null;
    conditions?: unknown;
  }>,
): Record<string, boolean> | undefined {
  const result: Record<string, boolean> = {};
  for (const step of steps) {
    if (!canConfigureInitialSignForAction(step.actionType)) continue;
    const key = String(step.id);
    result[key] = userOverrides[key] ?? isWorkflowStepInitialSignOnly(step);
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/** Các hành động bước có thể bật tùy chọn ký nháy. */
export function canConfigureInitialSignForAction(
  action: string | undefined | null,
): boolean {
  return !!action && ["review", "approve", "sign"].includes(action);
}

/** Chuẩn hóa hành động bước: initial_sign → approve (đã gộp). */
export function normalizeWorkflowStepAction(
  action: string | undefined | null,
): string {
  if (!action) return "";
  return action === "initial_sign" ? "approve" : action;
}

/** Không hiển thị khi thiết kế luồng (initial_sign gộp vào approve + checkbox Ký nháy). */
export const WORKFLOW_ACTION_KEYS_HIDDEN_IN_DESIGN = new Set([
  "reject",
  "request",
  "initial_sign",
]);

export function isWorkflowActionSelectableInDesign(actionKey: string): boolean {
  return !WORKFLOW_ACTION_KEYS_HIDDEN_IN_DESIGN.has(actionKey);
}
