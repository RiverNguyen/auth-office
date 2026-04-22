import apiClient from './apiClient';

export interface DigitalSignatureApp {
  id: number;
  branchId: number | null;
  name: string;
  code: string;
  label: string;
  urlTemplate: string;
  apiConfig: any;
  isDefault: boolean;
  isEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

const digitalSignatureAppService = {
  _unwrap<T = any>(payload: any): T {
    if (payload && typeof payload === 'object' && 'data' in payload) {
      return payload.data as T;
    }
    return payload as T;
  },

  findAll: async (branchId?: number) => {
    const res = await apiClient.get('/api/v1/digital-signature-apps', {
      params: { branchId },
    });
    const unwrapped = digitalSignatureAppService._unwrap<DigitalSignatureApp[]>(res.data);
    return Array.isArray(unwrapped) ? unwrapped : [];
  },

  create: async (data: Partial<DigitalSignatureApp>, branchId?: number) => {
    const res = await apiClient.post('/api/v1/digital-signature-apps', data, {
      params: { branchId },
    });
    return digitalSignatureAppService._unwrap<DigitalSignatureApp>(res.data);
  },

  update: async (id: number, data: Partial<DigitalSignatureApp>) => {
    const res = await apiClient.patch(`/api/v1/digital-signature-apps/${id}`, data);
    return digitalSignatureAppService._unwrap<DigitalSignatureApp>(res.data);
  },

  remove: async (id: number) => {
    const res = await apiClient.delete(`/api/v1/digital-signature-apps/${id}`);
    return digitalSignatureAppService._unwrap(res.data);
  },

  setDefault: async (id: number) => {
    const res = await apiClient.post(`/api/v1/digital-signature-apps/${id}/set-default`);
    return digitalSignatureAppService._unwrap(res.data);
  },

  testConnection: async (id: number) => {
    const res = await apiClient.post(`/api/v1/digital-signature-apps/${id}/test-connection`);
    return digitalSignatureAppService._unwrap(res.data);
  },

  migrate: async (branchId?: number) => {
    const res = await apiClient.post('/api/v1/digital-signature-apps/migrate', {}, {
      params: { branchId },
    });
    // Trả về full payload { statusCode, message, data } để lấy message
    return res.data;
  },
};

export default digitalSignatureAppService;
