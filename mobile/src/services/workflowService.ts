import apiClient from './apiClient';
import { unwrapList } from './response';

export interface WorkflowStepAssignee {
  id: number;
  stepId: number;
  signOrder: number;
  assigneeType:
    | 'role'
    | 'user'
    | 'department_head'
    | 'tgd'
    | 'ptgd'
    | 'block_head';
  assigneeId?: number;
  deadlineHours?: number;
  allowDelegate?: boolean;
}

export interface WorkflowStep {
  id: number;
  workflowId: number;
  stepOrder: number;
  stepName: string;
  actionType: 'submit' | 'review' | 'approve' | 'sign' | 'publish';
  assigneeType:
    | 'role'
    | 'user'
    | 'department_head'
    | 'tgd'
    | 'ptgd'
    | 'block_head';
  assigneeId?: number;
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
  DomainId?: number | null;
  status: 'active' | 'draft' | 'inactive';
  createdAt: string;
  updatedAt: string;
  WorkflowSteps: WorkflowStep[];
  Domain?: { id: number; name: string; code?: string } | null;
}

const workflowService = {
  getWorkflows: (params?: { page?: number; limit?: number; search?: string }) =>
    apiClient.get('/api/v1/workflows', { params }).then((r) => {
      const list = unwrapList<Workflow>(r.data);
      return {
        data: list,
        metadata: { total: list.length, page: 1, limit: 100, totalPages: 1 },
      };
    }),
};

export default workflowService;

