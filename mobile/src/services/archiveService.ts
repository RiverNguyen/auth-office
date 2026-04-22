import apiClient from './apiClient';
import { unwrapResponse } from './response';

export interface ArchiveReportData {
  year?: number;
  typeStats: { typeId: number; typeName: string; count: number }[];
  deptStats: {
    deptId: number;
    deptName: string;
    employeeCount?: number;
    total: number;
    published: number;
    signed: number;
    pending: number;
    rejected: number;
    overdue?: number;
  }[];
  monthlyStats: { month: string; published: number; pending: number }[];
  summary: { total: number; published: number; pending: number; rejected: number; overdue?: number };
  managedEmployees?: {
    id: number;
    employeeCode: string;
    fullName: string;
    departmentName: string;
    positionName: string;
    roleName: string;
  }[];
}

const archiveService = {
  getReports: (year?: number): Promise<ArchiveReportData> =>
    apiClient.get('/api/v1/archive/reports', { params: { year } }).then((r) => unwrapResponse<ArchiveReportData>(r.data)),
};

export default archiveService;

