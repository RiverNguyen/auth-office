import apiClient from './apiClient';
import { unwrapResponse } from './response';

export interface DashboardStats {
  created: number;
  pending: number;
  published: number;
  overdue: number;
  recentDocuments: any[];
  statusDistribution?: Record<string, number>;
  departmentCounts?: Array<{
    departmentId: number;
    departmentName: string;
    total: number;
  }>;
}

const dashboardService = {
  getStatistics: (year?: number): Promise<DashboardStats> =>
    apiClient.get('/api/v1/dashboard/statistics', { params: { year } }).then((r) => unwrapResponse<DashboardStats>(r.data)),
};

export default dashboardService;
