import apiClient from './apiClient';
import { unwrapResponse } from './response';

export interface AdminChartData {
  monthlyDocs?: Array<{ month: string; count: number }>;
  statusDist?: Array<{ status: string; count: number }>;
  deptDist?: Array<{ name: string; count: number }>;
}

const adminDashboardService = {
  getCharts: (): Promise<AdminChartData> =>
    apiClient
      .get('/api/v1/admin/dashboard/charts')
      .then((r) => unwrapResponse<AdminChartData>(r.data)),
};

export default adminDashboardService;

