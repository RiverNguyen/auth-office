import apiClient from './apiClient';

export interface DocumentFormTemplate {
    id: number;
    name: string;
    fileName: string;
    filePath: string;
    fileSize: number;
    mimeType: string;
    sortOrder: number;
    documentTypeId: number;
    DocumentType?: { id: number; name: string; code: string };
}

function unwrapData(body: any): any {
    if (!body || typeof body !== 'object') return body;
    // Backend uses TransformInterceptor => { statusCode, message, data, metadata? }
    if ('data' in body && body.data !== undefined) return body.data;
    return body;
}

const documentFormTemplateService = {
    /** Màn tạo VB — biểu mẫu Word theo loại VB */
    listByDocumentType: async (documentTypeId: number): Promise<DocumentFormTemplate[]> => {
        const res = await apiClient.get(
            '/api/v1/document-form-templates/by-document-type',
            { params: { documentTypeId } },
        );
        const data = unwrapData(res.data);
        return Array.isArray(data) ? (data as DocumentFormTemplate[]) : [];
    },
};

export default documentFormTemplateService;

