/**
 * M14 — Signatures Service (Ký số điện tử)
 * API: /api/v1/signatures + /api/v1/users/me/signature
 */
import apiClient from './apiClient';

export interface PendingSignature {
  id: number;
  title: string;
  documentNumber: string;
  urgency: string;
  status: string;
  currentStep?: number;
  createdAt: string;
  Creator: { id: number; fullName: string };
  DocumentType: { id: number; name: string };
}

export interface SignPayload {
  certId: number;
  signatureHash: string;
  signMethod?: 'soft_cert' | 'usb_token';
}

export interface SigningProviderItem {
  name?: string;
  code: string;
  label?: string;
  enabled: boolean;
  urlTemplate?: string;
}

export interface InitSigningResponse {
  provider: string;
  signingUrl?: string;
  callbackUrl?: string;
  sessionId?: string | null;
  sessionStatus?: 'pending' | 'success' | 'failed';
  requireFinalizeSession?: boolean;
  integrationMode?: 'deeplink' | 'api+deeplink' | 'reused_daily_session';
  reusedSession?: boolean;
  expiresAt?: string;
  providerSession?: unknown;
}

/** Dữ liệu 1 chữ ký (nháp hoặc đã chốt) trả về từ /coords */
export interface SignatureCoord {
  id: number;
  attachmentId: number;
  page: number;
  xPercent: number;
  yPercent: number;
  wPercent?: number;
  hPercent?: number;
  signatureType: string;
  isDraft: boolean;
  isConfirmed: boolean;
  /** @deprecated Prefer signerUsername after UserOrg migration */
  signerId?: number | string;
  signerUsername?: string | null;
  signerName: string;
  isCurrentUser: boolean;
  signedAt: string | null;
}

/** Attachment dạng lite cho modal */
export interface AttachmentLite {
  id: number;
  fileName: string;
  isConfirmed: boolean;
  requiresSigning?: boolean;
  uploadedByUsername?: string | null;
}

/** Toàn bộ response GET /signatures/:documentId/coords */
export interface SignatureCoordsResponse {
  totalPdfCount: number;
  requiredPdfCount?: number;
  signedByCurrentUser: number;
  allSigned: boolean;
  attachments: AttachmentLite[];
  signatures: SignatureCoord[];
}

/** Body 1 item trong save-draft request */
export interface SaveDraftItem {
  attachmentId: number;
  page: number;
  xPercent: number;
  yPercent: number;
  wPercent: number;
  hPercent: number;
  signatureType: 'INTERNAL' | 'INITIAL' | 'APPROVAL';
}

/** Response trả về từ get user's signature */
export interface UserSignatureResponse {
  signatureUrl: string | null;
}

const signatureService = {
  /** Danh sách văn bản chờ user hiện tại ký số */
  getPendingSigns: () =>
    apiClient.get('/api/v1/signatures/pending').then(r => r.data),

  /** Danh sách văn bản user hiện tại đã ký */
  getSignedDocs: () =>
    apiClient.get('/api/v1/signatures/signed').then(r => r.data),

  /** Ký số văn bản — gửi cert + hash từ USB Token hoặc OTP */
  signDoc: (documentId: number, payload: SignPayload) =>
    apiClient.post(`/api/v1/signatures/${documentId}/sign`, payload).then(r => r.data),

  /** Từ chối ký số */
  rejectSign: (documentId: number, reason?: string) =>
    apiClient.post(`/api/v1/signatures/${documentId}/reject`, { reason }).then(r => r.data),

  /**
   * Lấy tọa độ chữ ký (nháp + đã chốt) của văn bản.
   * Trả về danh sách file PDF, N/N đã ký và ALL chữ ký gồm cả chữ ký của người trước.
   */
  getCoords: (documentId: number): Promise<any> =>
    apiClient.get(`/api/v1/signatures/${documentId}/coords`).then(r => r.data),

  /**
   * Xác nhận tọa độ chữ ký cho một file PDF cụ thể.
   * Chuyển trạng thái sang isConfirmed = true và khóa chỉnh sửa.
   */
  confirmSignature: (documentId: number, attachmentId: number) =>
    apiClient.post(`/api/v1/signatures/${documentId}/confirm/${attachmentId}`).then(r => r.data),

  /**
   * Lưu tọa độ nháp cho một hoặc nhiều file PDF của văn bản.
   * Gọi sau mỗi khi user "Hoàn thành" trong Modal (không đóng dấu vật lý ngay).
   */
  saveDraft: (documentId: number, payload: { attachmentId?: number; signatures: SaveDraftItem[]; clientSource?: 'web' | 'mobile'; boxMode?: 'media' | 'crop' }) =>
    apiClient.post(`/api/v1/signatures/${documentId}/save-draft`, payload).then(r => r.data),

  /**
   * Chốt ký số cuối cùng (Finalize) — Backend dán ảnh chữ ký vào PDF vật lý,
   * chuyển Document Status sang bước tiếp theo trong quy trình.
   */
  finalize: (
    documentId: number,
    payload?: { signatureImageBase64?: string; comment?: string },
  ) =>
    apiClient
      .post(`/api/v1/signatures/${documentId}/finalize`, payload ?? {})
      .then((r) => r.data),

  finalizeWithOtp: (documentId: number, otp: string) =>
    apiClient.post(`/api/v1/signatures/${documentId}/finalize-otp`, { otp }).then(r => r.data),

  sendOtp: (documentId: number) =>
    apiClient.post(`/api/v1/signatures/${documentId}/send-otp`).then(r => r.data),

  finalizeWithSession: (
    documentId: number,
    sessionId?: string,
    misaData?: any,
    comment?: string,
  ) =>
    apiClient
      .post(`/api/v1/signatures/${documentId}/finalize`, {
        sessionId,
        misaData,
        ...(comment ? { comment } : {}),
      })
      .then((r) => r.data),

  uploadSupportingAttachments: (documentId: number, files: File[]) => {
    const formData = new FormData();
    files.forEach((file) => formData.append("files", file));
    return apiClient
      .post(`/api/v1/signatures/${documentId}/supporting-attachments`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then((r) => r.data);
  },

  deleteSupportingAttachment: (documentId: number, attachmentId: number) =>
    apiClient
      .delete(
        `/api/v1/signatures/${documentId}/supporting-attachments/${attachmentId}`,
      )
      .then((r) => r.data),

  initSigning: (documentId: number, provider: string): Promise<{ data: InitSigningResponse }> =>
    apiClient.post('/api/v1/signatures/init', { documentId, provider }).then(r => r.data),

  getProviders: (): Promise<{ data: { defaultProvider?: string; providers?: SigningProviderItem[] } }> =>
    apiClient.get('/api/v1/signatures/providers').then(r => r.data),

  getSigningSession: (sessionId: string) =>
    apiClient.get(`/api/v1/signatures/sessions/${sessionId}`).then(r => r.data),

  getActiveSigningSession: (provider?: string) =>
    apiClient
      .get('/api/v1/signatures/sessions/active', {
        params: provider ? { provider } : undefined,
      })
      .then((r) => r.data),

  completeSigningSession: (sessionId: string) =>
    apiClient.post(`/api/v1/signatures/sessions/${sessionId}/complete`).then(r => r.data),

  /**
   * Tải lên ảnh chữ ký cá nhân (PNG trong suốt).
   * Dùng multipart/form-data.
   */
  uploadSignature: (file: File, type?: 'main' | 'initial'): Promise<any> => {
    const form = new FormData();
    form.append('file', file);
    return apiClient.post('/api/v1/users/me/signature', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      params: type === 'initial' ? { type: 'initial' } : undefined,
    }).then(r => ({
      signatureUrl: r.data.data.signatureImage || r.data.data.approvalSignatureImage,
      approvalSignatureUrl: r.data.data.approvalSignatureImage,
      initialSignatureUrl: r.data.data.initialSignatureImage,
    }));
  },

  /**
   * Lấy URL ảnh chữ ký cá nhân của user hiện tại.
   * Trả về { signatureUrl: string | null }.
   */
  getMySignature: (): Promise<any> =>
    apiClient.get('/api/v1/users/me/signature').then(r => ({
      signatureUrl: r.data.data.signatureImage,
      approvalSignatureUrl: r.data.data.approvalSignatureImage,
      initialSignatureUrl: r.data.data.initialSignatureImage,
    })),

  /**
   * Tải toàn bộ văn bản đã ký dạng ZIP (Yêu cầu JWT auth)
   * Trả về AxiosResponse<Blob>
   */
  downloadZip: (documentId: number) =>
    apiClient.get(`/api/v1/signatures/${documentId}/download-all`, {
      responseType: 'blob',
    }),

  getMisaCertificates: (userName?: string, password?: string) =>
    apiClient
      .get(`/api/v1/misa-esign/certificates`, { params: { userName, password } })
      .then((r) => r.data),

  getMisaCertificatesWithToken: (accessToken: string) =>
    apiClient
      .post(`/api/v1/misa-esign/certificates`, { accessToken })
      .then((r) => r.data),

  misaLogin: (userName?: string, password?: string) =>
    apiClient
      .post(`/api/v1/misa-esign/login`, { userName, password })
      .then((r) => r.data),

  misaVerifyOtp: (userName: string, code: string) =>
    apiClient
      .post(`/api/v1/misa-esign/verify-otp`, { userName, code, otpType: 1 })
      .then((r) => r.data),

  misaResendOtp: (userName: string) =>
    apiClient
      .post(`/api/v1/misa-esign/resend-otp`, { userName, language: 'vi-VN' })
      .then((r) => r.data),

  getMisaCertSignatureImages: (certAlias: string, accessToken?: string) =>
    apiClient
      .get(`/api/v1/misa-esign/certificates/${encodeURIComponent(certAlias)}/signature-images`, {
        params: accessToken ? { accessToken } : undefined,
      })
      .then((r) => r.data),

  listMyMisaSignatureImages: (certAlias?: string) =>
    apiClient
      .get('/api/v1/users/me/misa-signature-images', {
        params: certAlias ? { certAlias } : undefined,
      })
      .then((r) => r.data),

  uploadMisaSignatureImage: (file: File, name?: string, certAlias?: string) => {
    const form = new FormData();
    form.append('file', file);
    if (name) form.append('name', name);
    if (certAlias) form.append('certAlias', certAlias);
    return apiClient
      .post('/api/v1/users/me/misa-signature-images', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },

  deleteMisaSignatureImage: (id: string) =>
    apiClient.delete(`/api/v1/users/me/misa-signature-images/${encodeURIComponent(id)}`).then((r) => r.data),

  initiateMisaSigning: (
    documentId: number,
    certificateId: string,
    userName?: string,
    password?: string,
    accessToken?: string,
    signatureImageBase64?: string,
    attachmentId?: number,
  ) =>
    apiClient
      .post(`/api/v1/misa-esign/initiate`, {
        documentId,
        certificateId,
        userName,
        password,
        accessToken,
        signatureImageBase64,
        attachmentId,
      })
      .then((r) => r.data),

  getMisaStatus: (txId: string, accessToken: string) =>
    apiClient
      .get(`/api/v1/misa-esign/status/${txId}`, { params: { accessToken } })
      .then((r) => r.data),
};

export default signatureService;
