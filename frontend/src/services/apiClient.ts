/**
 * API Client — Axios instance with JWT Bearer token interceptor
 */
import axios from 'axios';

const apiClient = axios.create({
    baseURL: (import.meta as ImportMeta & { env: Record<string, string> }).env.VITE_API_URL || '/api',
    timeout: 15000,
    headers: { 'Content-Type': 'application/json' },
});

// ─── Request interceptor: attach JWT Bearer token + branchId ─────────────────
apiClient.interceptors.request.use(
    (config) => {
        if (config.data instanceof FormData) {
            delete config.headers['Content-Type'];
        }
        const url = String(config.url ?? '');
        const isPublicSsoExchange = /\/auth\/sso\/exchange$/i.test(url);
        const raw = localStorage.getItem('dms-auth');
        if (raw && !isPublicSsoExchange) {
            try {
                const state = JSON.parse(raw) as { state?: { token?: string; user?: { branchId?: number } } };
                const token = state?.state?.token;
                if (token) {
                    config.headers.Authorization = `Bearer ${token}`;
                }
                const branchId = state?.state?.user?.branchId;
                if (branchId) {
                    config.headers['X-Branch-Id'] = String(branchId);
                }
            } catch {
                // ignore parse errors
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
            localStorage.removeItem('dms-auth');
            if (
                window.location.pathname !== '/login' &&
                window.location.pathname !== '/sso/callback'
            ) {
                window.location.href = '/login';
            }
        }
        // 403 is NOT globally redirected — individual pages/components handle
        // permission errors via ProtectedRoute guards and local error handling.
        return Promise.reject(error);
    }
);

export default apiClient;
