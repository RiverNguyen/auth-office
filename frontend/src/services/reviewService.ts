/**
 * M13 — Approvals Service (Văn thư xét duyệt)
 * API: /api/v1/approvals
 */
import apiClient from "./apiClient";

export interface PendingApproval {
  id: number;
  documentId: number;
  approverId: number;
  action: string;
  status: "waiting" | "done" | "skipped";
  deadline?: string;
  createdAt: string;
  Document: {
    id: number;
    title: string;
    documentNumber: string;
    urgency: string;
    status: string;
    createdAt: string;
    Creator: { id: number; fullName: string };
    DocumentType: { id: number; name: string; code: string };
  };
  WorkflowStep: { stepName: string; stepOrder: number; actionType?: string };
}

const reviewService = {
  /** Danh sách văn bản chờ user hiện tại xét duyệt */
  getPendingReviews: () =>
    apiClient
      .get("/api/v1/approvals/pending")
      .then((r) => (r.data as any).data),

  /** Phê duyệt văn bản */
  approveDoc: (documentId: number, comment?: string) =>
    apiClient
      .post(`/api/v1/approvals/${documentId}/approve`, { comment })
      .then((r) => (r.data as any).data),

  /** Từ chối văn bản (reason bắt buộc ≥ 10 ký tự) */
  rejectDoc: (documentId: number, reason: string) =>
    apiClient
      .post(`/api/v1/approvals/${documentId}/reject`, { reason })
      .then((r) => (r.data as any).data),
};

export default reviewService;
