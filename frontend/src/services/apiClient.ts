/**
 * API Client — Axios instance with JWT Bearer token interceptor
 */
import axios from 'axios';
import { getEofficeAccessToken } from '@/utils/authTokenStorage';

const apiClient = axios.create({
    baseURL: (import.meta as ImportMeta & { env: Record<string, string> }).env.VITE_API_URL || '/api',
    timeout: 15000,
    headers: { 'Content-Type': 'application/json' },
});

function readAuthFromStorage(): { token?: string; branchId?: number } {
    const fromCookie = getEofficeAccessToken();
    const raw = localStorage.getItem('dms-auth');
    if (!raw) return { token: fromCookie || undefined };
    try {
        const state = JSON.parse(raw) as {
            state?: { token?: string; user?: { branchId?: number } };
        };
        return {
            token: state?.state?.token || fromCookie || undefined,
            branchId: state?.state?.user?.branchId,
        };
    } catch {
        return { token: fromCookie || undefined };
    }
}

// ─── Request interceptor: attach JWT Bearer token + branchId ─────────────────
apiClient.interceptors.request.use(
    (config) => {
        if (config.data instanceof FormData) {
            delete config.headers['Content-Type'];
        }
        const url = String(config.url ?? '');
        const isPublicSsoExchange = /\/auth\/sso\/exchange$/i.test(url);
        if (!isPublicSsoExchange) {
            const { token, branchId } = readAuthFromStorage();
            if (token) {
                config.headers.Authorization = `Bearer ${token}`;
            }
            if (branchId) {
                config.headers['X-Branch-Id'] = String(branchId);
            }
        }
        return config;
    },
    (error) => Promise.reject(error)
);

// ─── Response interceptor: handle 401 Unauthorized ──────────────────────────
apiClient.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response?.status === 401) {
            const path = window.location.pathname;
            // Không xóa session khi đang exchange SSO — token mới có thể chưa kịp ghi
            if (path !== '/login' && path !== '/sso/callback') {
                localStorage.removeItem('dms-auth');
                window.location.href = '/login';
            }
        }
        // 403 is NOT globally redirected — individual pages/components handle
        // permission errors via ProtectedRoute guards and local error handling.
        return Promise.reject(error);
    }
);

export default apiClient;
