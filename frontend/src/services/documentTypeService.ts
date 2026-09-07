/**
 * M11 — Document Types Service
 * API: /api/v1/document-types
 */
import apiClient from './apiClient';

export interface DocumentType {
  id: number;
  branchId?: number;
  name: string;
  code: string;
  description?: string;
  defaultWorkflowId?: number | null;
  template?: string;
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
  // UI / computed fields (may be returned by backend or locally set)
  color?: string;
  prefix?: string;
  isActive?: boolean;
  isSystem?: boolean;
  docCount?: number;
  defaultWorkflow?: string;
  createdBy?: number | null;
  createdByUsername?: string | null;
  creatorName?: string | null;
  departmentId?: number | null;
  departmentName?: string | null;
  departmentIds?: number[];
  departmentNames?: string[];
  departmentScopeLabel?: string | null;
}

export interface DocTypeListResponse {
  data: DocumentType[];
  metadata: { page: number; limit: number; total: number; totalPages: number };
}

export interface CreateDocTypePayload {
  name: string;
  code: string;
  description?: string;
  defaultWorkflowId?: number;
  prefix?: string;
  color?: string;
  template?: string;
  status?: 'active' | 'inactive';
  departmentIds?: number[];
}

const documentTypeService = {
  /** Lấy danh sách loại văn bản */
  getDocTypes: (params?: { page?: number; limit?: number; keyword?: string }) =>
    apiClient.get<DocTypeListResponse>('/api/v1/document-types', { params }).then(r => r.data),

  /** Lấy chi tiết */
  getDocTypeById: (id: number) =>
    apiClient.get<DocumentType>(`/api/v1/document-types/${id}`).then(r => r.data),

  /** Tạo mới loại văn bản */
  createDocType: (payload: CreateDocTypePayload) =>
    apiClient.post<DocumentType>('/api/v1/document-types', payload).then(r => r.data),

  /** Cập nhật loại văn bản */
  updateDocType: (id: number, payload: Partial<CreateDocTypePayload>) =>
    apiClient.put<DocumentType>(`/api/v1/document-types/${id}`, payload).then(r => r.data),

  /** Xóa loại văn bản */
  deleteDocType: (id: number) =>
    apiClient.delete(`/api/v1/document-types/${id}`).then(r => r.data),
};

export default documentTypeService;
