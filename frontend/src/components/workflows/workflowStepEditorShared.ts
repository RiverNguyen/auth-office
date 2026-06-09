import type { WorkflowStep } from "@/services/workflowService";
import type { Department } from "@/services/departmentService";
import type { Position } from "@/services/positionService";
import type { Role } from "@/services/roleService";
import type { BackendUser } from "@/services/userService";
import {
  isWorkflowStepInitialSignOnly,
  normalizeWorkflowStepAction,
} from "@/utils/workflowStepSigning";

export type StepAssigneeType =
  | "role"
  | "user"
  | "position"
  | "department_head"
  | "block_head"
  | "tgd"
  | "ptgd";

export interface FlowSubAssignee {
  signOrder: number;
  assigneeType: StepAssigneeType;
  assigneeId?: number;
  deadline: number;
  allowDelegate: boolean;
}

export interface FlowStep {
  id: string;
  order: number;
  name: string;
  action: string;
  assigneeType: StepAssigneeType;
  assigneeId?: number;
  deadline: number;
  allowDelegate: boolean;
  condition?: string;
  subAssignees?: FlowSubAssignee[];
  sendBackToStep?: number;
  initialSignOnly?: boolean;
  conditions?: unknown;
  notificationRecipients?: string[];
}

export const encodeAssignee = (type: StepAssigneeType, id?: number) => {
  if (type === "tgd") return "tgd";
  if (type === "block_head") return id ? `block_head:${id}` : "block_head";
  if (type === "ptgd" && !id) return "ptgd";
  return id ? `${type === "department_head" ? "dept" : type}:${id}` : undefined;
};

export const decodeAssignee = (
  val: string,
): { type: StepAssigneeType; id?: number } => {
  if (val === "tgd") return { type: "tgd" };
  if (val === "ptgd") return { type: "ptgd" };
  if (val === "block_head") return { type: "block_head" };
  const [t, rawId] = val.split(":");
  const id = Number(rawId) || undefined;
  const type = t === "dept" ? "department_head" : (t as StepAssigneeType);
  return { type, id };
};

const getNotificationRecipientsFromConditions = (
  conditions: unknown,
): string[] => {
  const recipients = (
    conditions as { notifications?: { email?: { recipients?: unknown } } }
  )?.notifications?.email?.recipients;
  if (Array.isArray(recipients))
    return recipients.filter((r) => typeof r === "string");
  return [];
};

/** Map bước đang chỉnh (kể cả bước mới chưa lưu DB) sang dạng WorkflowStep cho UI chọn người cụ thể. */
export function flowStepToWorkflowStepView(
  flowStep: FlowStep,
  workflowId: number,
  existing?: WorkflowStep,
): WorkflowStep {
  const parsedId = Number(flowStep.id);
  const id =
    existing?.id ?? (Number.isFinite(parsedId) && parsedId > 0 ? parsedId : 0);
  const action = normalizeWorkflowStepAction(flowStep.action);
  return {
    id,
    workflowId: existing?.workflowId ?? workflowId,
    stepOrder: flowStep.order,
    stepName: flowStep.name,
    actionType: action as WorkflowStep["actionType"],
    assigneeType: flowStep.assigneeType,
    assigneeId: flowStep.assigneeId,
    deadlineHours: flowStep.deadline,
    allowDelegate: flowStep.allowDelegate,
    sendBackToStep: flowStep.sendBackToStep,
    conditions: flowStep.conditions,
    Assignees: existing?.Assignees,
  };
}

export function mapWfStepsToFlowSteps(wfSteps: WorkflowStep[]): FlowStep[] {
  return wfSteps
    .slice()
    .sort((a, b) => a.stepOrder - b.stepOrder)
    .map((s) => {
      const subs: FlowSubAssignee[] = (s.Assignees ?? []).map((sa) => ({
        signOrder: sa.signOrder,
        assigneeType: sa.assigneeType as StepAssigneeType,
        assigneeId: sa.assigneeId,
        deadline: sa.deadlineHours ?? 0,
        allowDelegate: sa.allowDelegate ?? false,
      }));
      const recipients = getNotificationRecipientsFromConditions(s.conditions);
      const initialSignOnly = isWorkflowStepInitialSignOnly({
        actionType: s.actionType,
        conditions: s.conditions,
      });
      const action = normalizeWorkflowStepAction(s.actionType);
      return {
        id: String(s.id),
        order: s.stepOrder,
        name: s.stepName,
        action,
        assigneeType: s.assigneeType as StepAssigneeType,
        assigneeId: s.assigneeId,
        deadline: s.deadlineHours ?? 0,
        allowDelegate: s.allowDelegate ?? false,
        subAssignees: subs.length > 0 ? subs : undefined,
        sendBackToStep: s.sendBackToStep ?? undefined,
        initialSignOnly,
        conditions: s.conditions,
        notificationRecipients: recipients.length ? recipients : undefined,
      };
    });
}

/** Sau khi lưu mẫu luồng, id bước DB đổi — map lại override theo thứ tự bước. */
export function remapStepKeyedOverrides<T extends number | boolean>(
  previousFlowSteps: FlowStep[],
  previousOverrides: Record<string, T>,
  savedWorkflowSteps: WorkflowStep[],
): Record<string, T> {
  const next: Record<string, T> = {};
  const sortedSaved = [...savedWorkflowSteps].sort(
    (a, b) => a.stepOrder - b.stepOrder,
  );
  for (const saved of sortedSaved) {
    const prevFlow = previousFlowSteps.find((s) => s.order === saved.stepOrder);
    if (!prevFlow) continue;
    const value = previousOverrides[prevFlow.id];
    if (value !== undefined) {
      next[String(saved.id)] = value;
    }
  }
  return next;
}

export function buildWorkflowStepsPayload(steps: FlowStep[]) {
  const validActions = ["submit", "review", "approve", "sign", "publish"];
  return steps.map((s, i) => {
    const action = normalizeWorkflowStepAction(s.action);
    const actionType = validActions.includes(action) ? action : "review";
    return {
      stepOrder: i + 1,
      stepName: s.name,
      actionType,
      assigneeType: s.assigneeType,
      assigneeId: s.assigneeId,
      deadlineHours: s.deadline > 0 ? s.deadline : undefined,
      allowDelegate: s.allowDelegate ?? false,
      sendBackToStep: s.sendBackToStep || undefined,
      conditions: (() => {
        const base =
          s.conditions && typeof s.conditions === "object"
            ? { ...(s.conditions as Record<string, unknown>) }
            : {};
        if (s.initialSignOnly) base.initialSignOnly = true;
        else delete base.initialSignOnly;
        return Object.keys(base).length ? base : undefined;
      })(),
      assignees: s.subAssignees?.length
        ? s.subAssignees.map((sa) => ({
            signOrder: sa.signOrder,
            assigneeType: sa.assigneeType,
            assigneeId: sa.assigneeId,
            deadlineHours: sa.deadline > 0 ? sa.deadline : undefined,
            allowDelegate: sa.allowDelegate,
          }))
        : undefined,
    };
  });
}

export function normalizeAssigneeId(id?: number | string | null): number | undefined {
  if (id == null || id === "") return undefined;
  const n = Number(id);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export function formatPositionLabel(
  position?: Pick<Position, "code" | "name"> | null,
  fallbackId?: number,
): string {
  if (!position?.name) {
    return fallbackId ? `Chức danh #${fallbackId}` : "Chức danh";
  }
  return position.code ? `${position.code} — ${position.name}` : position.name;
}

export function findUsersByPositionId(
  users: BackendUser[],
  positionId?: number | string | null,
): BackendUser[] {
  const id = normalizeAssigneeId(positionId);
  if (!id) return [];
  return users.filter(
    (u) => u.status === "active" && normalizeAssigneeId(u.Position?.id) === id,
  );
}

export const WORKFLOW_ACTION_REQUIRED_PERMISSION: Record<string, string | null> = {
  submit: null,
  review: "DOC_APPROVE",
  approve: "DOC_SIGN",
  initial_sign: "DOC_SIGN",
  sign: "DOC_SIGN",
  publish: "DOC_PUBLISH",
};

export function userHasWorkflowActionPermission(
  user: BackendUser,
  actionType?: string | null,
): boolean {
  const required = actionType
    ? WORKFLOW_ACTION_REQUIRED_PERMISSION[actionType]
    : null;
  if (!required) return true;
  return (user.permissions ?? []).includes(required);
}

export function findUsersByPositionIdForAction(
  users: BackendUser[],
  positionId?: number | string | null,
  actionType?: string | null,
): BackendUser[] {
  return findUsersByPositionId(users, positionId).filter((u) =>
    userHasWorkflowActionPermission(u, actionType),
  );
}

export function createAssigneeLabelResolver(
  roles: Role[],
  departments: Department[],
  users: BackendUser[],
  positions: Position[] = [],
) {
  return (aType: string, aId?: number | string | null) => {
    const assigneeId = normalizeAssigneeId(aId);
    if (aType === "tgd") return "Tổng Giám đốc";
    if (aType === "ptgd") return "Phó Tổng Giám đốc";
    if (aType === "block_head") {
      if (assigneeId) {
        const d = departments.find((x) => x.id === assigneeId);
        return d ? `Trưởng khối — ${d.name}` : "Trưởng khối";
      }
      return "Trưởng khối (Phụ trách)";
    }
    if (aType === "department_head") {
      if (assigneeId) {
        const d = departments.find((x) => x.id === assigneeId);
        return d ? `Trưởng phòng — ${d.name}` : "Trưởng phòng";
      }
      return "Trưởng phòng ban";
    }
    if (aType === "role" && assigneeId) {
      const r = roles.find((x) => x.id === assigneeId);
      return r?.name ?? `Vai trò #${assigneeId}`;
    }
    if (aType === "position" && assigneeId) {
      const p = positions.find((x) => x.id === assigneeId);
      return `Chức danh: ${formatPositionLabel(p, assigneeId)}`;
    }
    if (aType === "user" && assigneeId) {
      const u = users.find((x) => x.id === assigneeId);
      return u?.fullName ?? `User #${assigneeId}`;
    }
    return assigneeId ? `#${assigneeId}` : "—";
  };
}
