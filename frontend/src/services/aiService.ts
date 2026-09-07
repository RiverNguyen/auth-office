import apiClient from './apiClient';

/** Backend TransformInterceptor wraps payloads as { statusCode, message, data: T }. */
function unwrapApiData<T>(axiosData: { data?: T } & T): T {
    if (axiosData && typeof axiosData === 'object' && 'data' in axiosData && axiosData.data !== undefined) {
        return axiosData.data as T;
    }
    return axiosData as T;
}

export interface AIChatResponse {
    answer: string;
    documents: any[];
}

export interface AISummaryResponse {
    attachmentId?: number;
    fileName?: string;
    format?: 'checklist' | 'chart';
    summary: string;
    chartTitle?: string;
    chartType?: 'bar';
    chartData?: Array<{ label: string; value: number }>;
}

export interface AIChatSessionHistory {
    id: number;
    title: string;
    createdAt: number;
    updatedAt: number;
    messages: any[];
}

export interface AIHistoryResponse {
    sessions: AIChatSessionHistory[];
}

const aiService = {
    chat: async (question: string): Promise<AIChatResponse> => {
        const response = await apiClient.post('/api/v1/ai/chat', { question });
        return unwrapApiData<AIChatResponse>(response.data);
    },

    summarize: async (documentId: number, attachmentId?: number): Promise<AISummaryResponse> => {
        const query = attachmentId ? `?attachmentId=${attachmentId}` : '';
        const response = await apiClient.post(`/api/v1/ai/summarize/${documentId}${query}`);
        return unwrapApiData<AISummaryResponse>(response.data);
    },

    getHistory: async (): Promise<AIHistoryResponse> => {
        const response = await apiClient.get('/api/v1/ai/history');
        return unwrapApiData<AIHistoryResponse>(response.data);
    },

    saveHistory: async (sessions: AIChatSessionHistory[]): Promise<AIHistoryResponse> => {
        const response = await apiClient.put('/api/v1/ai/history', { sessions });
        return unwrapApiData<AIHistoryResponse>(response.data);
    },

    clearHistory: async (): Promise<AIHistoryResponse> => {
        const response = await apiClient.delete('/api/v1/ai/history');
        return unwrapApiData<AIHistoryResponse>(response.data);
    },
};

export default aiService;
