/**
 * M12 — Documents Service
 * API: /api/v1/documents
 */
import apiClient from "./apiClient";

export type DocStatus =
  | "draft"
  | "submitted"
  | "reviewing"
  | "approved"
  | "initial_signing"
  | "signing"
  | "signed"
  | "publishing"
  | "published"
  | "uploaded"
  | "rejected"
  | "cancelled"
  | "withdrawn"
  | "recalled"
  | "overdue";

export interface Document {
  id: number;
  branchId: number;
  documentNumber: string;
  title: string;
  documentTypeId: number;
  workflowId?: number;
  /** Username of creator (UserOrg PK). Legacy alias of createdByUsername. */
  createdBy?: string;
  createdByUsername?: string;
  urgency: "thuong" | "khan" | "hoa_toc";
  confidentiality: "cong_khai" | "mat" | "toi_mat";
  content?: string;
  officeDraftKey?: string;
  status: DocStatus;
  currentStep?: number;
  notes?: string;
  rejectionReason?: string;
  submittedAt?: string;
  completedAt?: string;
  effectiveDate?: string;
  expiryDate?: string;
  expiryReminderDays?: number;
  createdAt: string;
  updatedAt: string;
  contractValue?: number;
  specificAssignees?: any;
  stepInitialSignOverrides?: Record<string, boolean>;
  DocumentType?: { id: number; name: string; code: string; template?: string };
  Creator?: { id?: string; username?: string; fullName: string };
}

export interface DocumentListResponse {
  data: Document[];
  metadata: { page: number; limit: number; total: number; totalPages: number };
}

export interface CreateDocumentPayload {
  title: string;
  documentNumber?: string;
  documentTypeId: number;
  workflowId?: number;
  content?: string;
  urgency?: "thuong" | "khan" | "hoa_toc";
  confidentiality?: "cong_khai" | "mat" | "toi_mat";
  effectiveDate?: string;
  expiryDate?: string;
  expiryReminderDays?: number;
  notes?: string;
  receiverDepartmentId?: number;
  receiverDepartmentIds?: number[];
  receiverBravoDepartmentId?: number;
  receiverBravoDepartmentIds?: number[];
  uploadAudience?: "public" | "department" | "private" | "mixed";
  uploadRecipientUserIds?: number[];
  viewerBravoDepartmentIds?: number[];
  viewerUserIds?: Array<string | number>;
  contractValue?: number;
  specificAssignees?: any;
  stepInitialSignOverrides?: Record<string, boolean>;
  officeDraftKey?: string;
}

const documentService = {
  /** Lấy danh sách văn bản */
  getDocuments: (params?: {
    page?: number;
    limit?: number;
    status?: DocStatus;
    keyword?: string;
    filterType?: string;
  }) => apiClient.get("/api/v1/documents", { params }).then((r) => r.data),

  /** Xem chi tiết văn bản (kèm lịch sử, chữ ký, file đính kèm) */
  getDocumentById: (id: number) =>
    apiClient.get(`/api/v1/documents/${id}`).then((r) => r.data),

  /** Tạo bản nháp văn bản mới */
  createDraft: (payload: CreateDocumentPayload) =>
    apiClient.post("/api/v1/documents", payload).then((r) => r.data),

  validateInfo: (payload: {
    title?: string;
    documentTypeId?: number;
    documentNumber?: string;
  }) =>
    apiClient
      .post("/api/v1/documents/validate-info", payload)
      .then((r) => r.data),

  createOfficeDraft: (payload: {
    documentTypeId: number;
    documentNumber?: string;
    title?: string;
  }) =>
    apiClient
      .post("/api/v1/documents/office-draft", payload)
      .then((r) => r.data),

  createBlankOfficeDraft: (payload?: {
    documentTypeId?: number;
    documentNumber?: string;
    title?: string;
  }) =>
    apiClient
      .post("/api/v1/documents/office-draft/blank", payload ?? {})
      .then((r) => r.data),

  createOfficeDraftFromUpload: (
    file: File,
    payload?: {
      documentTypeId?: number;
      documentNumber?: string;
      title?: string;
    },
  ) => {
    const formData = new FormData();
    formData.append("file", file);
    if (payload?.documentTypeId)
      formData.append("documentTypeId", String(payload.documentTypeId));
    if (payload?.documentNumber)
      formData.append("documentNumber", payload.documentNumber);
    if (payload?.title) formData.append("title", payload.title);
    return apiClient
      .post("/api/v1/documents/office-draft/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then((r) => r.data);
  },

  createOfficeDraftFromDocument: (
    documentId: number,
    payload: { title?: string },
  ) =>
    apiClient
      .post(`/api/v1/documents/${documentId}/office-draft`, payload)
      .then((r) => r.data),

  forceSaveOfficeDraft: (officeDraftKey: string, documentKey?: string) =>
    apiClient
      .post(
        `/api/v1/documents/office-draft/${officeDraftKey}/forcesave`,
        { documentKey },
        { timeout: 120000 },
      )
      .then((r) => r.data),

  /** Cập nhật văn bản (chỉ được sửa khi draft/rejected) */
  updateDraft: (id: number, payload: Partial<CreateDocumentPayload>) =>
    apiClient.put(`/api/v1/documents/${id}`, payload).then((r) => r.data),

  /** Xóa văn bản (soft delete, chỉ khi draft) */
  deleteDocument: (id: number) =>
    apiClient.delete(`/api/v1/documents/${id}`).then((r) => r.data),

  /** Trình ký — chuyển trạng thái từ draft → submitted */
  submitDoc: (id: number) =>
    apiClient.post(`/api/v1/documents/${id}/submit`).then((r) => r.data),

  /** Thu hồi văn bản đang chờ xử lý (chỉ người trình, trước khi có bước được xử lý) */
  recallDoc: (
    id: number,
    payload: {
      reason: string;
      mode: "draft";
    },
  ) =>
    apiClient
      .post(`/api/v1/documents/${id}/recall`, payload)
      .then((r) => r.data),

  /** Gia hạn deadline cho một bước ký/duyệt đang chờ xử lý (người trình hoặc admin) */
  extendApprovalDeadline: (
    documentId: number,
    approvalId: number,
    payload: { newDeadline?: string; extendHours?: number },
  ) =>
    apiClient
      .post(
        `/api/v1/documents/${documentId}/approvals/${approvalId}/extend-deadline`,
        payload,
      )
      .then((r) => r.data),

  /** Ban hành trực tiếp — chuyển trạng thái từ draft → published (không qua luồng ký) */
  publishDirectlyDoc: (id: number) =>
    apiClient
      .post(`/api/v1/documents/${id}/publish-directly`)
      .then((r) => r.data),

  /** Đảm bảo docApproval waiting cho bước publish (dùng cho UI bật nút Ban hành/Từ chối). */
  ensurePublishPending: (id: number) =>
    apiClient
      .post(`/api/v1/approvals/${id}/ensure-publish-pending`)
      .then((r) => r.data),

  /** Phê duyệt văn bản */
  approveDoc: (documentId: number, comment?: string) =>
    apiClient
      .post(`/api/v1/approvals/${documentId}/approve`, { comment })
      .then((r) => r.data),

  /** Chuyển ký hộ cho GĐ/TP khác */
  // id trong GET /users chính là username
  delegateDoc: (documentId: number, toUsername: string | number) =>
    apiClient
      .post(`/api/v1/approvals/${documentId}/delegate`, { toUsername: String(toUsername) })
      .then((r) => r.data),

  /** Gửi lại văn bản về bước trước theo cấu hình sendBackToStep */
  sendBackDoc: (
    documentId: number,
    data: { comment?: string; attachmentId?: number },
  ) =>
    apiClient
      .post(`/api/v1/approvals/${documentId}/send-back`, data)
      .then((r) => r.data),

  /** Từ chối văn bản */
  rejectDoc: (documentId: number, reason: string) =>
    apiClient
      .post(`/api/v1/approvals/${documentId}/reject`, { reason })
      .then((r) => r.data),

  /** Lấy danh sách phê duyệt đang chờ */
  getPendingApprovals: () =>
    apiClient.get("/api/v1/approvals/pending").then((r) => r.data),

  /** Tải lên tệp đính kèm văn bản */
  uploadAttachments: (
    documentId: number,
    files: File[],
    zonesMap?: Record<string, any[]>,
  ) => {
    const formData = new FormData();
    files.forEach((file) => formData.append("files", file));

    // Add zones metadata if provided
    if (zonesMap) {
      Object.entries(zonesMap).forEach(([fileName, zones]) => {
        formData.append(`zones_${fileName}`, JSON.stringify(zones));
      });
    }

    return apiClient
      .post<{ message: string; count: number }>(
        `/api/v1/documents/${documentId}/attachments`,
        formData,
        {
          headers: {
            "Content-Type": "multipart/form-data",
          },
        },
      )
      .then((r) => r.data);
  },

  notifyUploadedDocument: (documentId: number) =>
    apiClient
      .post(`/api/v1/documents/${documentId}/notify-upload`)
      .then((r) => r.data),

  markUploadedDocument: (documentId: number) =>
    apiClient
      .post(`/api/v1/documents/${documentId}/mark-uploaded`)
      .then((r) => r.data),

  deleteAttachment: (documentId: number, attachmentId: number) =>
    apiClient
      .delete(`/api/v1/documents/${documentId}/attachments/${attachmentId}`)
      .then((r) => r.data),

  /** Lưu vùng ký trên file đính kèm PDF */
  ensureHtmlPdfAttachment: (documentId: number, html?: string) =>
    apiClient
      .post(`/api/v1/documents/${documentId}/ensure-html-pdf`, { html })
      .then((r) => r.data),

  ensureOfficeDraftPdfAttachment: (
    documentId: number,
    officeDraftKey: string,
    documentKey?: string,
  ) =>
    apiClient
      .post(
        `/api/v1/documents/${documentId}/ensure-office-draft-pdf`,
        { officeDraftKey, documentKey },
        { timeout: 120000 },
      )
      .then((r) => r.data),

  /** Lưu vùng ký cho attachment thuộc document */
  saveAttachmentSignatureZones: (
    documentId: number,
    attachmentId: number,
    zones: any[],
  ) =>
    apiClient
      .patch(
        `/api/v1/documents/${documentId}/attachments/${attachmentId}/signature-zones`,
        { zones },
      )
      .then((r) => r.data),
};

export default documentService;
