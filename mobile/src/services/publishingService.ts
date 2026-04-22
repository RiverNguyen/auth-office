import apiClient from './apiClient';
import { unwrapList, unwrapResponse } from './response';

export interface PendingPublish {
  id: number;
  documentId: number;
  title: string;
  documentNumber: string;
  urgency?: string;
  createdAt: string;
  Creator?: { id: number; fullName: string };
  DocumentType?: { id: number; name: string };
}

const publishingService = {
  getPendingPublishes: (): Promise<PendingPublish[]> =>
    apiClient.get('/api/v1/publishing/pending').then((r) => unwrapList<PendingPublish>(r.data)),

  publishDoc: (
    documentId: number,
    data: { publishNumber?: string; publishDate?: string },
  ) =>
    apiClient
      .post(`/api/v1/publishing/${documentId}/publish`, data)
      .then((r) => unwrapResponse(r.data)),

  updatePublishInfo: (
    documentId: number,
    data: { publishNumber?: string; publishDate?: string; notes?: string },
  ) =>
    apiClient
      .patch(`/api/v1/publishing/${documentId}/info`, data)
      .then((r) => unwrapResponse(r.data)),
};

export default publishingService;
