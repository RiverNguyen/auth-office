/**
 * API Client — Axios instance with JWT Bearer token interceptor
 */
import axios from "axios";
import {
  clearAuthTokens,
  getSupplierAccessToken,
  saveAuthTokens,
} from "@/utils/authTokenStorage";
import { getSupplierLoginUrl } from "@/utils/supplierAuth";

const apiClient = axios.create({
  baseURL:
    (import.meta as ImportMeta & { env: Record<string, string> }).env
      .VITE_API_URL || "/api",
  timeout: 15000,
  headers: { "Content-Type": "application/json" },
});

function readAuthFromStorage(): { token?: string; branchId?: number } {
  const fromCookie = getSupplierAccessToken();
  const raw = localStorage.getItem("dms-auth");
  if (!raw) return { token: fromCookie || undefined };
  try {
    const state = JSON.parse(raw) as {
      state?: { token?: string; user?: { branchId?: number } };
    };
    return {
      token: fromCookie || undefined,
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
      delete config.headers["Content-Type"];
    }
    const url = String(config.url ?? "");
    const isPublicSsoExchange = /\/auth\/sso\/exchange$/i.test(url);
    if (!isPublicSsoExchange) {
      const { token, branchId } = readAuthFromStorage();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      if (branchId) {
        config.headers["X-Branch-Id"] = String(branchId);
      }
    }
    return config;
  },
  (error) => Promise.reject(error),
);

let refreshOnce: Promise<string | null> | null = null;

function refreshAccessToken(): Promise<string | null> {
  if (!refreshOnce) {
    refreshOnce = apiClient
      .post("/api/v1/auth/refresh")
      .then((res) => {
        const data = (res.data?.data ?? res.data) as {
          access_token?: string;
          expires_at?: string;
          refresh_expires_at?: string;
        };
        if (!data?.access_token) return null;
        saveAuthTokens({
          token: data.access_token,
          supplierAccessToken: data.access_token,
          accessExpiresAt: data.expires_at ?? null,
          refreshExpiresAt: data.refresh_expires_at ?? null,
        });
        return data.access_token;
      })
      .catch(() => null)
      .finally(() => {
        refreshOnce = null;
      });
  }
  return refreshOnce;
}

function endSession() {
  clearAuthTokens();
  localStorage.removeItem("dms-auth");
  void apiClient.post("/api/v1/auth/session/clear").catch(() => undefined);
  window.location.replace(getSupplierLoginUrl());
}

// ─── Response interceptor: 401 thì refresh access_token một lần ─────────────
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401) {
      const path = window.location.pathname;
      const url = String(error.config?.url ?? "");
      const isAuthCall = /auth\/(refresh|session\/clear|sso\/exchange)$/i.test(
        url,
      );
      if (
        path !== "/login" &&
        path !== "/sso/callback" &&
        !isAuthCall &&
        error.config &&
        !error.config._retry
      ) {
        error.config._retry = true;
        const access = await refreshAccessToken();
        if (access) {
          error.config.headers = error.config.headers ?? {};
          error.config.headers.Authorization = `Bearer ${access}`;
          return apiClient.request(error.config);
        }
        endSession();
      } else if (
        path !== "/login" &&
        path !== "/sso/callback" &&
        !/auth\/session\/clear$/i.test(url)
      ) {
        endSession();
      }
    }
    // 403 is NOT globally redirected — individual pages/components handle
    // permission errors via ProtectedRoute guards and local error handling.
    return Promise.reject(error);
  },
);

export default apiClient;
