import apiClient from './apiClient';
import { unwrapList, unwrapResponse } from './response';

export interface PendingApproval {
  id: number;
  documentId: number;
  assignedTo: number;
  status: string;
  actionType: string;
  stepOrder: number;
  Document: {
    id: number;
    title: string;
    documentNumber: string;
    status: string;
    urgency?: string;
    createdAt: string;
    Creator?: { id: number; fullName: string };
    DocumentType?: { id: number; name: string };
  };
}

const reviewService = {
  getPendingReviews: (): Promise<PendingApproval[]> =>
    apiClient.get('/api/v1/approvals/pending').then((r) => unwrapList<PendingApproval>(r.data)),

  approveDoc: (documentId: number, comment?: string) =>
    apiClient
      .post(`/api/v1/approvals/${documentId}/approve`, { comment })
      .then((r) => unwrapResponse(r.data)),

  rejectDoc: (documentId: number, reason: string) =>
    apiClient
      .post(`/api/v1/approvals/${documentId}/reject`, { reason })
      .then((r) => unwrapResponse(r.data)),
};

export default reviewService;
