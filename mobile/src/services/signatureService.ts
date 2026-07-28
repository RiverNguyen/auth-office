import apiClient from './apiClient';
import { unwrapList, unwrapResponse } from './response';

export interface PendingSign {
  id: number;
  documentId: number;
  assignedTo: number;
  status: string;
  actionType: string;
  totalPdfCount?: number;
  signedCount?: number;
  allSigned?: boolean;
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

export interface SigningProviderItem {
  code: string;
  name?: string;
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
  reusedSession?: boolean;
  expiresAt?: string;
  integrationMode?: string;
  providerSession?: unknown;
}

export interface ActiveSigningSession {
  id: string;
  documentId: number;
  provider: string;
  status: string;
  requireFinalizeSession: boolean;
  signingUrl?: string;
  expiresAt?: string;
  createdAt?: string;
}

export interface SaveDraftItem {
  attachmentId: number;
  page: number;
  xPercent: number;
  yPercent: number;
  wPercent: number;
  hPercent: number;
  signatureType: 'INTERNAL' | 'INITIAL';
}

const signatureService = {
  getPendingSigns: (): Promise<PendingSign[]> =>
    apiClient.get('/api/v1/signatures/pending').then((r) => {
      const raw = unwrapList<any>(r.data);
      return raw.map((item: any) => {
        // API may return either:
        // 1) approval-like shape with nested Document
        // 2) document-like shape directly (as in web pending signing list)
        const directDoc = item?.Document ?? item;
        const documentId = Number(item?.documentId ?? item?.Document?.id ?? item?.id ?? 0);
        return {
          id: Number(item?.id ?? documentId),
          documentId,
          assignedTo: Number(item?.assignedTo ?? item?.approverId ?? 0),
          status: String(item?.status ?? directDoc?.status ?? ''),
          actionType: String(item?.actionType ?? 'sign'),
          totalPdfCount: item?.totalPdfCount,
          requiredPdfCount: item?.requiredPdfCount,
          signedCount: item?.signedCount,
          allSigned: item?.allSigned,
          Document: {
            id: Number(directDoc?.id ?? documentId),
            title: String(directDoc?.title ?? ''),
            documentNumber: String(directDoc?.documentNumber ?? ''),
            status: String(directDoc?.status ?? ''),
            urgency: directDoc?.urgency,
            createdAt: String(directDoc?.createdAt ?? ''),
            Creator: directDoc?.Creator,
            DocumentType: directDoc?.DocumentType,
          },
        } as PendingSign;
      });
    }),

  finalize: (documentId: number) =>
    apiClient
      .post(`/api/v1/signatures/${documentId}/finalize`)
      .then((r) => unwrapResponse(r.data)),

  finalizeWithSession: (documentId: number, sessionId: string, misaData?: Record<string, unknown>) =>
    apiClient
      .post(`/api/v1/signatures/${documentId}/finalize`, { sessionId, misaData })
      .then((r) => unwrapResponse(r.data)),

  finalizeWithMisa: (
    documentId: number,
    misaData: {
      certSerial?: string;
      certSubject?: string;
      signatureHash?: string;
      transactionId: string;
      accessToken?: string;
      signatureImageBase64?: string;
    },
  ) =>
    apiClient
      .post(`/api/v1/signatures/${documentId}/finalize`, { misaData })
      .then((r) => unwrapResponse(r.data)),

  rejectSign: (documentId: number, reason: string) =>
    apiClient
      .post(`/api/v1/signatures/${documentId}/reject`, { reason })
      .then((r) => unwrapResponse(r.data)),

  getMySignature: () =>
    apiClient.get('/api/v1/users/me/signature').then((r) => unwrapResponse(r.data)),

  uploadSignature: (file: { uri: string; name: string; type: string }) => {
    const formData = new FormData();
    formData.append('file', {
      uri: file.uri,
      name: file.name,
      type: file.type,
    } as any);
    return apiClient
      .post('/api/v1/users/me/signature', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => unwrapResponse(r.data));
  },

  initSmartCASigning: (documentId: number) =>
    apiClient
      .post('/api/v1/signatures/init', { documentId })
      .then((r) => unwrapResponse<{ signingUrl?: string }>(r.data)),

  initSigning: (documentId: number, provider: string) =>
    apiClient
      .post('/api/v1/signatures/init', { documentId, provider })
      .then((r) => unwrapResponse<InitSigningResponse>(r.data)),

  getSigningSession: (sessionId: string) =>
    apiClient
      .get(`/api/v1/signatures/sessions/${sessionId}`)
      .then((r) => unwrapResponse<ActiveSigningSession & { status?: string; requireFinalizeSession?: boolean }>(r.data)),

  getActiveSigningSession: (provider?: string) =>
    apiClient
      .get('/api/v1/signatures/sessions/active', {
        params: provider ? { provider } : undefined,
      })
      .then((r) => unwrapResponse<ActiveSigningSession | null>(r.data)),

  completeSigningSession: (sessionId: string) =>
    apiClient
      .post(`/api/v1/signatures/sessions/${sessionId}/complete`)
      .then((r) => unwrapResponse(r.data)),

  getProviders: () =>
    apiClient
      .get('/api/v1/signatures/providers')
      .then((r) =>
        unwrapResponse<{
          defaultProvider?: string;
          providers?: SigningProviderItem[];
        }>(r.data),
      ),

  getCoords: (documentId: number) =>
    apiClient
      .get(`/api/v1/signatures/${documentId}/coords`)
      .then((r) =>
        unwrapResponse<{
          attachments?: {
            id: number;
            fileName: string;
            filePath?: string;
            fileUrl?: string;
            signatureZones?: unknown;
            isConfirmed: boolean;
          }[];
          signatures?: any[];
          totalPdfCount?: number;
        }>(r.data),
      ),

  listMyMisaSignatureImages: (certAlias?: string) =>
    apiClient
      .get('/api/v1/users/me/misa-signature-images', {
        params: certAlias ? { certAlias } : undefined,
      })
      .then((r) => {
        const data = unwrapResponse<any>(r.data);
        return Array.isArray(data) ? data : (data?.data ?? []);
      }),

  uploadMisaSignatureImage: (file: { uri: string; name: string; type: string }, name?: string, certAlias?: string) => {
    const formData = new FormData();
    formData.append('file', { uri: file.uri, name: file.name, type: file.type } as any);
    if (name) formData.append('name', name);
    if (certAlias) formData.append('certAlias', certAlias);
    return apiClient
      .post('/api/v1/users/me/misa-signature-images', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => unwrapResponse(r.data));
  },

  deleteMisaSignatureImage: (id: string) =>
    apiClient
      .delete(`/api/v1/users/me/misa-signature-images/${encodeURIComponent(id)}`)
      .then((r) => unwrapResponse(r.data)),

  saveDraft: (
    documentId: number,
    payload: { clientSource?: 'web' | 'mobile'; attachmentId?: number; signatures: SaveDraftItem[] },
  ) =>
    apiClient
      .post(`/api/v1/signatures/${documentId}/save-draft`, payload)
      .then((r) => unwrapResponse(r.data)),

  confirmSignature: (documentId: number, attachmentId: number) =>
    apiClient
      .post(`/api/v1/signatures/${documentId}/confirm/${attachmentId}`)
      .then((r) => unwrapResponse(r.data)),

  getMisaCertificates: (userName?: string, password?: string) =>
    apiClient
      .get(`/api/v1/misa-esign/certificates`, { params: { userName, password } })
      .then((r) => {
        const data = unwrapResponse<any>(r.data);
        const list = Array.isArray(data) ? data : (data?.data ?? []);
        return list;
      }),

  getMisaCertificatesWithToken: (accessToken: string) =>
    apiClient
      .post(`/api/v1/misa-esign/certificates`, { accessToken })
      .then((r) => {
        const data = unwrapResponse<any>(r.data);
        return Array.isArray(data) ? data : (data?.data ?? []);
      }),

  getMisaCertSignatureImages: (certAlias: string, accessToken: string) =>
    apiClient
      .get(`/api/v1/misa-esign/certificates/${encodeURIComponent(certAlias)}/signature-images`, {
        params: { accessToken },
      })
      .then((r) => {
        const data = unwrapResponse<any>(r.data);
        return Array.isArray(data) ? data : (data?.data ?? []);
      }),

  misaLogin: (userName?: string, password?: string) =>
    apiClient
      .post(`/api/v1/misa-esign/login`, { userName, password })
      .then((r) => (r.data?.data ?? r.data) as any),

  misaVerifyOtp: (userName: string, code: string) =>
    apiClient
      .post(`/api/v1/misa-esign/verify-otp`, { userName, code, otpType: 1 })
      .then((r) => (r.data?.data ?? r.data) as any),

  misaResendOtp: (userName: string) =>
    apiClient
      .post(`/api/v1/misa-esign/resend-otp`, { userName, language: 'vi-VN' })
      .then((r) => unwrapResponse<any>(r.data)),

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
      .post(
        `/api/v1/misa-esign/initiate`,
        {
          documentId,
          certificateId,
          userName,
          password,
          accessToken,
          signatureImageBase64,
          attachmentId,
        },
        { timeout: 60000 },
      )
      .then((r) => {
        const body = r.data;
        const data = (body?.data !== undefined ? body.data : body) as {
          transactionId?: string;
          accessToken?: string;
        };
        return {
          transactionId: String(data?.transactionId ?? ''),
          accessToken: data?.accessToken,
        };
      }),

  getMisaStatus: (txId: string, accessToken: string) =>
    apiClient
      .get(`/api/v1/misa-esign/status/${txId}`, { params: { accessToken } })
      .then((r) => unwrapResponse<{ status: string; signature?: string }>(r.data)),
};

export default signatureService;
