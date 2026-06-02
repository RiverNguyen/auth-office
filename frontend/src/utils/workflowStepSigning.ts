export type WorkflowStepLike = {
  actionType?: string | null;
  conditions?: unknown;
};

/** Bước chỉ hiển thị giao diện ký nháy (ảnh), không ký số CA. */
export function isWorkflowStepInitialSignOnly(step: WorkflowStepLike | null | undefined): boolean {
  if (!step?.actionType) return false;
  if (step.actionType === 'initial_sign') return true;
  const c = step.conditions as Record<string, unknown> | null | undefined;
  return c?.initialSignOnly === true;
}

/** Các hành động bước có thể bật tùy chọn ký nháy. */
export function canConfigureInitialSignForAction(action: string | undefined | null): boolean {
  return !!action && ['approve', 'sign', 'review', 'initial_sign'].includes(action);
}
