import apiClient from './apiClient';

export interface Domain {
    id: number;
    name: string;
    code: string;
    description?: string;
    status: string;
    bravoDepartmentIds?: number[];
    bravoDepartmentNames?: string[];
    Departments?: {
        Department: {
            id: number;
            name: string;
            type: string;
        };
    }[];
}

export interface DomainPayload {
    name: string;
    code: string;
    status?: string;
    bravoDepartmentIds?: number[];
}

const domainService = {
    getDomains: (params?: { page?: number; limit?: number; search?: string }) =>
        apiClient.get('/api/v1/domains', { params }).then(r => {
            const body = r.data;
            if (body?.metadata) {
                return {
                    data: (body.data || []) as Domain[],
                    metadata: body.metadata as { total: number; page: number; limit: number; totalPages: number }
                };
            }
            return {
                data: (Array.isArray(body) ? body : body?.data ?? []) as Domain[],
                metadata: { total: (Array.isArray(body) ? body : body?.data ?? []).length, page: 1, limit: 100, totalPages: 1 }
            };
        }),

    getDomain: (id: number) =>
        apiClient.get(`/api/v1/domains/${id}`).then(r => r.data),

    createDomain: (data: DomainPayload) =>
        apiClient.post('/api/v1/domains', data).then(r => r.data),

    updateDomain: (id: number, data: Partial<DomainPayload>) =>
        apiClient.put(`/api/v1/domains/${id}`, data).then(r => r.data),

    deleteDomain: (id: number) =>
        apiClient.delete(`/api/v1/domains/${id}`).then(r => r.data),
};

export default domainService;
