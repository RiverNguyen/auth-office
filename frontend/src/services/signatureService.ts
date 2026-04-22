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
  integrationMode?: 'deeplink' | 'api+deeplink';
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
  signerId: number;
  signerName: string;
  isCurrentUser: boolean;
  signedAt: string | null;
}

/** Attachment dạng lite cho modal */
export interface AttachmentLite {
  id: number;
  fileName: string;
  isConfirmed: boolean;
}

/** Toàn bộ response GET /signatures/:documentId/coords */
export interface SignatureCoordsResponse {
  totalPdfCount: number;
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
  signatureType: 'INTERNAL' | 'INITIAL';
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
  finalize: (documentId: number) =>
    apiClient.post(`/api/v1/signatures/${documentId}/finalize`).then(r => r.data),

  finalizeWithSession: (documentId: number, sessionId?: string) =>
    apiClient.post(`/api/v1/signatures/${documentId}/finalize`, { sessionId }).then(r => r.data),

  initSigning: (documentId: number, provider: string): Promise<{ data: InitSigningResponse }> =>
    apiClient.post('/api/v1/signatures/init', { documentId, provider }).then(r => r.data),

  getProviders: (): Promise<{ data: { defaultProvider?: string; providers?: SigningProviderItem[] } }> =>
    apiClient.get('/api/v1/signatures/providers').then(r => r.data),

  getSigningSession: (sessionId: string) =>
    apiClient.get(`/api/v1/signatures/sessions/${sessionId}`).then(r => r.data),

  completeSigningSession: (sessionId: string) =>
    apiClient.post(`/api/v1/signatures/sessions/${sessionId}/complete`).then(r => r.data),

  /**
   * Tải lên ảnh chữ ký cá nhân (PNG trong suốt).
   * Dùng multipart/form-data.
   */
  uploadSignature: (file: File): Promise<any> => {
    const form = new FormData();
    form.append('file', file);
    return apiClient.post('/api/v1/users/me/signature', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => ({ signatureUrl: r.data.data.signatureImage }));
  },

  /**
   * Lấy URL ảnh chữ ký cá nhân của user hiện tại.
   * Trả về { signatureUrl: string | null }.
   */
  getMySignature: (): Promise<any> =>
    apiClient.get('/api/v1/users/me/signature').then(r => ({ signatureUrl: r.data.data.signatureImage })),

  /**
   * Tải toàn bộ văn bản đã ký dạng ZIP (Yêu cầu JWT auth)
   * Trả về AxiosResponse<Blob>
   */
  downloadZip: (documentId: number) =>
    apiClient.get(`/api/v1/signatures/${documentId}/download-all`, {
      responseType: 'blob',
    }),
};

export default signatureService;
