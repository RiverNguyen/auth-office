import apiClient from './apiClient';

export type TiptapImportDocxResponse = {
  content?: unknown;
  cssStyles?: Record<string, Record<string, string | number>>;
  headersFooters?: Record<string, unknown>;
  logs?: unknown;
};

export type TiptapImportDocxConfig = {
  appId: string;
  token: string;
};

const unwrap = <T>(payload: any): T => payload?.data ?? payload;

const tiptapConvertService = {
  getImportDocxConfig: async () => {
    const response = await apiClient.get('/api/v1/tiptap-convert/import-docx-config');
    return unwrap<TiptapImportDocxConfig>(response.data);
  },
  importDocx: async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await apiClient.post('/api/v1/tiptap-convert/import-docx', formData, {
      timeout: 45000,
    });
    return unwrap<TiptapImportDocxResponse>(response.data);
  },
};

export default tiptapConvertService;
