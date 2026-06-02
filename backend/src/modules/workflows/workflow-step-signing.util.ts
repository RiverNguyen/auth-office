/** Bước luồng có yêu cầu chỉ ký nháy (ảnh), không ký số CA. */
export function isWorkflowStepInitialSignOnly(step: {
  actionType: string;
  conditions?: unknown;
}): boolean {
  if (step.actionType === 'initial_sign') return true;
  const c = step.conditions as Record<string, unknown> | null | undefined;
  return c?.initialSignOnly === true;
}

/** Khóa trạng thái văn bản (STATUS_MAP) theo cấu hình ký nháy. */
export function resolveSigningStatusKey(
  actionType: string,
  conditions?: unknown,
): string {
  if (actionType === 'initial_sign') return 'initial_sign';
  if (
    isWorkflowStepInitialSignOnly({ actionType, conditions })
    && ['approve', 'sign', 'review'].includes(actionType)
  ) {
    return 'initial_sign';
  }
  return actionType;
}
