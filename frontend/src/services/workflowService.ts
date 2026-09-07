/**
 * Workflows Service
 * API: /api/v1/workflows
 */
import apiClient from "./apiClient";

export interface WorkflowStepAssignee {
  id: number;
  stepId: number;
  signOrder: number;
  assigneeType:
    | "role"
    | "user"
    | "position"
    | "department_head"
    | "tgd"
    | "ptgd"
    | "block_head";
  assigneeId?: string | number;
  deadlineHours?: number;
  allowDelegate?: boolean;
}

export interface WorkflowStep {
  id: number;
  workflowId: number;
  stepOrder: number;
  stepName: string;
  actionType:
    | "submit"
    | "review"
    | "approve"
    | "sign"
    | "publish"
    | "initial_sign";
  assigneeType:
    | "role"
    | "user"
    | "position"
    | "department_head"
    | "tgd"
    | "ptgd"
    | "block_head";
  assigneeId?: string | number;
  deadlineHours?: number;
  allowDelegate?: boolean;
  sendBackToStep?: number;
  conditions?: any;
  Assignees?: WorkflowStepAssignee[];
}

export interface Workflow {
  id: number;
  branchId?: number;
  name: string;
  code: string;
  description?: string;
  documentTypeId?: number;
  documentTypeIds?: number[];
  DomainId?: number | null;
  bravoDepartmentIds?: number[];
  bravoDepartmentNames?: string[];
  /** Quan hệ kèm theo khi API include Domain — legacy */
  Domain?: {
    id: number;
    name: string;
    code?: string;
    bravoDepartmentIds?: number[];
    bravoDepartmentNames?: string[];
  } | null;
  status: "active" | "draft" | "inactive";
  createdAt: string;
  updatedAt: string;
  WorkflowSteps: WorkflowStep[];
  _count?: { Documents: number };
  Creator?: {
    id?: string | number;
    fullName?: string | null;
    username?: string | null;
  } | null;
}

export interface WorkflowStepAssigneePayload {
  signOrder: number;
  assigneeType: string;
  assigneeId?: string | number;
  deadlineHours?: number;
  allowDelegate?: boolean;
}

export interface WorkflowStepPayload {
  stepOrder: number;
  stepName: string;
  actionType: string;
  assigneeType: string;
  assigneeId?: string | number;
  deadlineHours?: number;
  allowDelegate?: boolean;
  sendBackToStep?: number;
  assignees?: WorkflowStepAssigneePayload[];
}

export interface WorkflowPayload {
  name: string;
  code?: string;
  description?: string;
  documentTypeId?: number;
  documentTypeIds?: number[];
  /** Backend DTO: domainId (camelCase) — legacy */
  domainId?: number | null;
  bravoDepartmentIds?: number[];
  status?: "active" | "draft" | "inactive";
  steps: WorkflowStepPayload[];
}

const workflowService = {
  /** Danh sách luồng trình ký (mọi trạng thái; UI lập văn bản nên lọc `active`) */
  getWorkflows: (params?: {
    page?: number;
    limit?: number;
    search?: string;
    status?: "draft" | "active" | "inactive";
    documentTypeId?: number;
    domain?: string;
    /** false = màn quản trị luồng, không lọc theo phòng ban user */
    scoped?: boolean;
  }) =>
    apiClient.get("/api/v1/workflows", { params }).then((r) => {
      const body = r.data;
      const inner: any = body?.data ?? body;

      // New paginated response format
      if (body?.metadata) {
        return {
          data: (body.data || []) as Workflow[],
          metadata: body.metadata as {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
          },
        };
      }

      // Backend có thể trả:
      // 1) [Workflow]
      // 2) { data: Workflow[], metadata }
      // 3) { data: { data: Workflow[], metadata } }
      let list: any = inner;

      if (!Array.isArray(list)) {
        if (Array.isArray(inner?.data)) {
          list = inner.data;
        } else if (Array.isArray(inner?.data?.data)) {
          list = inner.data.data;
        } else {
          list = [];
        }
      }

      return {
        data: list as Workflow[],
        metadata: { total: list.length, page: 1, limit: 100, totalPages: 1 },
      };
    }),

  /** Chi tiết luồng trình ký kèm các bước */
  getWorkflowById: (id: number) =>
    apiClient.get(`/api/v1/workflows/${id}`).then((r) => {
      const body = r.data;
      return (body?.data ?? body) as Workflow;
    }),

  /** Tạo luồng trình ký mới */
  createWorkflow: (dto: WorkflowPayload) =>
    apiClient.post("/api/v1/workflows", dto).then((r) => r.data),

  /** Cập nhật luồng trình ký */
  updateWorkflow: (id: number, dto: WorkflowPayload) =>
    apiClient.put(`/api/v1/workflows/${id}`, dto).then((r) => r.data),

  cloneWorkflow: (id: number) =>
    apiClient.post(`/api/v1/workflows/${id}/clone`).then((r) => {
      const body = r.data;
      return (body?.data ?? body) as Workflow;
    }),

  /** Nhân bản luồng riêng cho một văn bản (không sửa mẫu gốc) */
  cloneWorkflowForDocument: (payload: {
    sourceWorkflowId: number;
    steps: WorkflowStepPayload[];
    label?: string;
  }) =>
    apiClient
      .post("/api/v1/workflows/clone-for-document", payload)
      .then((r) => {
        const body = r.data;
        return (body?.data ?? body) as Workflow;
      }),

  /** Xóa luồng trình ký (soft delete) */
  deleteWorkflow: (id: number) =>
    apiClient.delete(`/api/v1/workflows/${id}`).then((r) => r.data),
};

export default workflowService;
