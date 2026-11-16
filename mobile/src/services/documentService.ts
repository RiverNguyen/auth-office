import apiClient from './apiClient';
import { unwrapResponse } from './response';

export type DocStatus =
  | 'draft'
  | 'submitted'
  | 'reviewing'
  | 'approved'
  | 'initial_signing'
  | 'signing'
  | 'signed'
  | 'publishing'
  | 'published'
  | 'rejected'
  | 'cancelled'
  | 'withdrawn'
  | 'overdue';

export interface Document {
  id: number;
  branchId: number;
  documentNumber: string;
  title: string;
  documentTypeId: number;
  workflowId: number;
  createdBy: number;
  urgency?: 'thuong' | 'khan' | 'hoa_toc';
  confidentiality?: 'cong_khai' | 'mat' | 'toi_mat';
  content?: string;
  status: DocStatus;
  currentStep?: number;
  rejectionReason?: string;
  submittedAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
  contractValue?: number;
  specificAssignees?: any;
  isOverdue?: boolean;
  publishNumber?: string;
  publishDate?: string;
  DocumentType?: { id: number; name: string; code?: string } | null;
  Creator?: { id: number; fullName: string; Department?: { id: number; name: string } | null } | null;
  DocApprovals?: any[];
  DocSignatures?: any[];
  DocHistories?: any[];
  DocAttachments?: any[];
  DocPublish?: any;
  Workflow?: any;
  ReceiverDepartment?: { id: number; name: string } | null;
}

export interface CreateDocumentPayload {
  title: string;
  documentTypeId: number;
  workflowId: number;
  content?: string;
  urgency?: 'thuong' | 'khan' | 'hoa_toc';
  confidentiality?: 'cong_khai' | 'mat' | 'toi_mat';
  notes?: string;
  receiverDepartmentId?: number;
  contractValue?: number;
  specificAssignees?: any;
}

const documentService = {
  getDocuments: (params?: {
    page?: number;
    limit?: number;
    status?: DocStatus;
    keyword?: string;
    filterType?: string;
  }) =>
    apiClient
      .get('/api/v1/documents', { params })
      .then((r) => unwrapResponse(r.data)),

  getDocumentById: (id: number) =>
    apiClient.get(`/api/v1/documents/${id}`).then((r) => unwrapResponse(r.data)),

  createDraft: (payload: CreateDocumentPayload) =>
    apiClient.post('/api/v1/documents', payload).then((r) => unwrapResponse(r.data)),

  updateDraft: (id: number, payload: Partial<CreateDocumentPayload>) =>
    apiClient.put(`/api/v1/documents/${id}`, payload).then((r) => unwrapResponse(r.data)),

  deleteDocument: (id: number) =>
    apiClient.delete(`/api/v1/documents/${id}`).then((r) => unwrapResponse(r.data)),

  submitDoc: (id: number) =>
    apiClient.post(`/api/v1/documents/${id}/submit`).then((r) => unwrapResponse(r.data)),

  ensurePublishPending: (id: number) =>
    apiClient
      .post(`/api/v1/approvals/${id}/ensure-publish-pending`)
      .then((r) => unwrapResponse(r.data)),

  approveDoc: (documentId: number, comment?: string, publishNumber?: string) =>
    apiClient
      .post(`/api/v1/approvals/${documentId}/approve`, {
        comment,
        ...(publishNumber ? { publishNumber } : {}),
      })
      .then((r) => unwrapResponse(r.data)),

  // id trong GET /users chính là username
  delegateDoc: (documentId: number, toUsername: string | number) =>
    apiClient
      .post(`/api/v1/approvals/${documentId}/delegate`, { toUsername: String(toUsername) })
      .then((r) => unwrapResponse(r.data)),

  rejectDoc: (documentId: number, reason: string) =>
    apiClient
      .post(`/api/v1/approvals/${documentId}/reject`, { reason })
      .then((r) => unwrapResponse(r.data)),

  sendBackDoc: (
    documentId: number,
    data: { comment?: string; attachmentId?: number },
  ) =>
    apiClient
      .post(`/api/v1/approvals/${documentId}/send-back`, data)
      .then((r) => unwrapResponse(r.data)),

  // Mobile upload: accept RN picked files
  uploadAttachments: (documentId: number, files: any[]) => {
    const formData = new FormData();
    files.forEach((f) => {
      // RN file object shape
      formData.append('files', {
        uri: f.uri,
        name: f.name ?? 'document.pdf',
        type: f.type ?? 'application/pdf',
      } as any);
    });
    return apiClient
      .post(`/api/v1/documents/${documentId}/attachments`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => unwrapResponse(r.data));
  },
};

export default documentService;

