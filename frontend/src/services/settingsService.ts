import apiClient from './apiClient';

export interface SettingItem {
    key: string;
    value: string | null;
}

export interface SettingsGroup {
    [key: string]: string | null;
}

const settingsService = {
    getBranches: () =>
        apiClient.get('/api/v1/settings/branches').then(r => r.data?.data ?? r.data),

    getAll: (branchId?: number | null) =>
        apiClient
            .get('/api/v1/settings', { params: branchId ? { branchId } : undefined })
            .then(r => r.data?.data ?? r.data),

    getByGroup: (group: string, branchId?: number | null): Promise<SettingsGroup> =>
        apiClient.get(`/api/v1/settings/${encodeURIComponent(group)}`, {
            params: branchId ? { branchId } : undefined,
        }).then(r => {
            const data = r.data?.data ?? r.data ?? {};
            // Backend returns { key1: 'val1', key2: 'val2' } directly
            if (typeof data === 'object' && !Array.isArray(data)) {
                return data as SettingsGroup;
            }
            // Fallback: if array of { key, value }
            const map: SettingsGroup = {};
            (data as SettingItem[]).forEach(i => { map[i.key] = i.value; });
            return map;
        }),

    updateGroup: (group: string, data: Record<string, string | number | boolean | null>, branchId?: number | null) =>
        apiClient.put(
            `/api/v1/settings/${encodeURIComponent(group)}`,
            data,
            branchId ? { params: { branchId } } : undefined,
        ),

    testSmtp: (to?: string | null, branchId?: number | null) =>
        apiClient.post(
            '/api/v1/settings/smtp/test',
            { to },
            branchId ? { params: { branchId } } : undefined,
        ),
};

export default settingsService;
