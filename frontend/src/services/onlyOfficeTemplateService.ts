import apiClient from './apiClient';

export type OnlyOfficeTemplateConfig = {
  documentServerUrl: string;
  config: Record<string, unknown>;
};

const unwrap = <T>(payload: any): T => payload?.data ?? payload;

const onlyOfficeTemplateService = {
  upload: async (documentTypeId: number, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await apiClient.post(
      `/api/v1/document-types/${documentTypeId}/office-template`,
      formData,
      { timeout: 120000 },
    );
    return unwrap<OnlyOfficeTemplateConfig>(response.data);
  },

  getConfig: async (documentTypeId: number) => {
    const response = await apiClient.get(
      `/api/v1/document-types/${documentTypeId}/office-template/config`,
    );
    return unwrap<OnlyOfficeTemplateConfig>(response.data);
  },

  forceSave: async (documentTypeId: number) => {
    const response = await apiClient.post(
      `/api/v1/document-types/${documentTypeId}/office-template/forcesave`,
    );
    return unwrap<{ success: boolean; message?: string }>(response.data);
  },
};

export default onlyOfficeTemplateService;
