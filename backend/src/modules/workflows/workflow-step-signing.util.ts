export type StepInitialSignOverrides = Record<string, boolean> | null | undefined;

/** Bước luồng có yêu cầu chỉ ký nháy (ảnh), không ký số CA. */
export function isWorkflowStepInitialSignOnly(step: {
  id?: number;
  actionType: string;
  conditions?: unknown;
}): boolean {
  if (step.actionType === 'initial_sign') return true;
  const c = step.conditions as Record<string, unknown> | null | undefined;
  return c?.initialSignOnly === true;
}

/** Ưu tiên override trên văn bản, sau đó cấu hình bước luồng. */
export function resolveDocumentStepInitialSignOnly(
  step: { id?: number; actionType: string; conditions?: unknown },
  documentOverrides?: StepInitialSignOverrides,
): boolean {
  if (step.id != null && documentOverrides && typeof documentOverrides === 'object') {
    const key = String(step.id);
    if (Object.prototype.hasOwnProperty.call(documentOverrides, key)) {
      return documentOverrides[key] === true;
    }
  }
  return isWorkflowStepInitialSignOnly(step);
}

export function getDocumentStepInitialSignOverrides(doc: {
  stepInitialSignOverrides?: unknown;
} | null | undefined): Record<string, boolean> | undefined {
  const raw = doc?.stepInitialSignOverrides;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  return raw as Record<string, boolean>;
}

/** Khóa trạng thái văn bản (STATUS_MAP) theo cấu hình ký nháy. */
export function resolveSigningStatusKey(
  actionType: string,
  conditions?: unknown,
  documentOverrides?: StepInitialSignOverrides,
  stepId?: number,
): string {
  if (actionType === 'initial_sign') return 'initial_sign';
  if (
    resolveDocumentStepInitialSignOnly(
      { id: stepId, actionType, conditions },
      documentOverrides,
    ) &&
    ['approve', 'sign', 'review'].includes(actionType)
  ) {
    return 'initial_sign';
  }
  return actionType;
}
