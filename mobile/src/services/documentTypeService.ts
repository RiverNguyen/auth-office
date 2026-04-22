import apiClient from './apiClient';
import { unwrapList } from './response';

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
}

const documentTypeService = {
  getDocTypes: (params?: { page?: number; limit?: number; keyword?: string }) =>
    apiClient.get('/api/v1/document-types', { params }).then((r) => ({ data: unwrapList<DocumentType>(r.data) })),
};

export default documentTypeService;

