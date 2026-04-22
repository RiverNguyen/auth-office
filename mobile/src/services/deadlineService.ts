import apiClient from './apiClient';
import { unwrapResponse } from './response';

export interface NearOverdueItem {
  approvalId: number;
  documentId: number;
  documentNumber: string;
  title: string;
  stepName: string;
  approverId: number;
  approverName: string;
  approverRoleName: string;
  approverPositionName: string;
  approverDepartmentName: string;
  approverLevelCode: string;
  approverLevelName: string;
  hoursLeft: number;
  canRemind: boolean;
}

const deadlineService = {
  getNearOverdue: (hours = 24, limit = 100): Promise<NearOverdueItem[]> =>
    apiClient
      .get(`/api/v1/deadline/near-overdue`, { params: { hours, limit } })
      .then((r) => unwrapResponse<NearOverdueItem[]>(r.data)),

  remindNearOverdue: (approvalId: number): Promise<{ message: string }> =>
    apiClient
      .post(`/api/v1/deadline/near-overdue/${approvalId}/remind`)
      .then((r) => unwrapResponse<{ message: string }>(r.data)),
};

export default deadlineService;
