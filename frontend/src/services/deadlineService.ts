import apiClient from './apiClient';

export interface NearOverdueItem {
  approvalId: number;
  documentId: number;
  documentNumber: string;
  title: string;
  documentStatus: string;
  stepName: string;
  deadline: string;
  hoursLeft: number;
  approverName: string;
  approverRoleCode: string;
  approverRoleName: string;
  approverPositionName: string;
  approverDepartmentId?: number;
  approverDepartmentName?: string;
  approverLevelCode?: string;
  approverLevelName?: string;
  escalationTargets: string[];
  canRemind?: boolean;
}

export interface RemindNearOverdueResponse {
  approvalId: number;
  remindedApproverId: number;
  remindedApproverName: string;
  channels: Array<'app' | 'email' | 'sms'>;
  message: string;
}

const deadlineService = {
  getNearOverdue: (hours = 24, limit = 50) =>
    apiClient
      .get<NearOverdueItem[]>('/api/v1/deadline/near-overdue', { params: { hours, limit } })
      .then((r: any) => r?.data?.data ?? r?.data ?? []),

  remindNearOverdue: (approvalId: number) =>
    apiClient
      .post<RemindNearOverdueResponse>(`/api/v1/deadline/near-overdue/${approvalId}/remind`)
      .then((r: any) => r?.data?.data ?? r?.data),
};

export default deadlineService;
