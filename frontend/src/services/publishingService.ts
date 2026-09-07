/**
 * M15 — Publishing Service (Ban hành văn bản)
 * API: /api/v1/publishing
 */
import apiClient from './apiClient';

export interface PendingPublish {
  id: number;
  title: string;
  documentNumber: string;
  urgency: string;
  createdAt: string;
  Creator: { id: number; fullName: string };
  DocumentType: { id: number; name: string };
}

export interface PublishPayload {
  publishNumber: string;
  publishDate: string; // ISO date string: "2026-03-12"
  distributionList?: number[];
  notes?: string;
}

const publishingService = {
  /** Danh sách văn bản đã ký, chờ ban hành */
  getPendingPublishes: () =>
    apiClient.get<PendingPublish[]>('/api/v1/publishing/pending').then(r => r.data),

  /** Ban hành văn bản — cấp số chính thức */
  publishDoc: (documentId: number, payload: PublishPayload) =>
    apiClient.post(`/api/v1/publishing/${documentId}/publish`, payload).then(r => r.data),

  /** Cập nhật thông tin ban hành (Ngày, số, ghi chú) sau khi đã ban hành */
  updatePublishInfo: (documentId: number, payload: Partial<PublishPayload>) =>
    apiClient.patch(`/api/v1/publishing/${documentId}/info`, payload).then(r => r.data),

  addPublishRecipients: (documentId: number, usernames: string[]) =>
    apiClient.patch(`/api/v1/publishing/${documentId}/recipients`, { usernames }).then(r => r.data),
};

export default publishingService;
