/**
 * M16 — Archive Service (Lưu trữ & Tra cứu)
 * API: /api/v1/archive
 */
import apiClient from './apiClient';
import type { Document } from './documentService';

export interface ArchiveSearchParams {
  page?: number;
  limit?: number;
  keyword?: string;
  typeId?: number;
  dateFrom?: string; // ISO date
  dateTo?: string;
}

export interface ArchiveSearchResponse {
  data: Document[];
  metadata: { page: number; limit: number; total: number; totalPages: number };
}

export interface ReportsResponse {
  year?: number;
  typeStats: { typeId: number; typeName: string; count: number }[];
  deptStats: {
    deptId: number;
    deptName: string;
    employeeCount?: number;
    total: number;
    signed: number;
    published: number;
    pending: number;
    rejected: number;
    overdue?: number;
  }[];
  monthlyStats: { month: string; signed: number; published: number; pending: number }[];
  summary: {
    total: number;
    signed: number;
    published: number;
    pending: number;
    rejected: number;
    overdue?: number;
  };
  incomingSummary?: ReportsResponse['summary'];
  outgoingSummary?: ReportsResponse['summary'];
  signedDocuments?: {
    id: number;
    documentNumber: string;
    title: string;
    status: string;
    createdAt: string;
    completedAt?: string | null;
    signedAt?: string | null;
    Creator?: { id: number; fullName: string } | null;
    DocumentType?: { id: number; name: string; code: string } | null;
  }[];
  managedEmployees?: {
    id: number;
    employeeCode: string;
    fullName: string;
    departmentId: number | null;
    departmentName: string;
    positionName: string;
    roleCode: string;
    roleName: string;
  }[];
}

const archiveService = {
  /** Tìm kiếm nâng cao trong văn bản đã ban hành */
  search: (params: ArchiveSearchParams) =>
    apiClient.get<ArchiveSearchResponse>('/api/v1/archive/search', { params }).then(r => r.data),

  /** Báo cáo thống kê tổng hợp */
  getReports: (year?: number) =>
    apiClient.get<ReportsResponse>('/api/v1/archive/reports', {
      params: year ? { year } : undefined,
    }).then((r: any) => r?.data?.data ?? r?.data),

  /** Tải báo cáo excel */
  exportReportsExcel: (year?: number) =>
    apiClient.get('/api/v1/archive/reports/export', {
      params: year ? { year } : undefined,
      responseType: 'blob',
    }),
};

export default archiveService;
