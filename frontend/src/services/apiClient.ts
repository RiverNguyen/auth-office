/**
 * API Client — session via HttpOnly cookie (withCredentials), không gắn Bearer từ JS
 */
import axios from "axios";
import { redirectToSupplierLogin } from "@/utils/supplierAuth";

const apiClient = axios.create({
  baseURL:
    (import.meta as ImportMeta & { env: Record<string, string> }).env
      .VITE_API_URL || "/api",
  timeout: 15000,
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

function readAuthFromStorage(): { token?: string; branchId?: number } {
  const raw = localStorage.getItem("dms-auth");
  if (!raw) return {};
  try {
    const state = JSON.parse(raw) as {
      state?: { user?: { branchId?: number } };
    };
    return { branchId: state?.state?.user?.branchId };
  } catch {
    return {};
  }
}

// ─── Request interceptor: attach JWT Bearer token + branchId ─────────────────
apiClient.interceptors.request.use(
  (config) => {
    if (config.data instanceof FormData) {
      delete config.headers["Content-Type"];
    }
    const { branchId } = readAuthFromStorage();
    if (branchId) {
      config.headers["X-Branch-Id"] = String(branchId);
    }
    return config;
  },
  (error) => Promise.reject(error),
);

let refreshFlight: Promise<void> | null = null;

function refreshOfficeSession(): Promise<void> {
  if (!refreshFlight) {
    refreshFlight = apiClient
      .post("/api/v1/auth/sso/refresh", {})
      .then(() => undefined)
      .finally(() => {
        refreshFlight = null;
      });
  }
  return refreshFlight;
}

function isAuthBootstrap(url: string): boolean {
  return /\/auth\/(sso\/refresh|sso\/logout|session|sso\/exchange)$/i.test(url);
}

function errorCodeOf(error: {
  response?: { data?: { errorCode?: string; code?: string; data?: { errorCode?: string } } };
}): string {
  const data = error.response?.data;
  return String(data?.errorCode || data?.data?.errorCode || data?.code || "");
}

// 401 access-expired → one refresh, then retry once.
// 403 FORBIDDEN / TOKEN_APP_MISMATCH is not an expiry — do not refresh.
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error.response?.status;
    const original = error.config as
      | { _retry?: boolean; url?: string }
      | undefined;
    const url = String(original?.url ?? "");
    const code = errorCodeOf(error);

    if (
      status === 403 &&
      (code === "TOKEN_APP_MISMATCH" || code === "FORBIDDEN")
    ) {
      if (code === "TOKEN_APP_MISMATCH") {
        void apiClient.post("/api/v1/auth/sso/logout").finally(() => {
          localStorage.removeItem("dms-auth");
          redirectToSupplierLogin();
        });
      }
      return Promise.reject(error);
    }

    if (
      status === 401 &&
      original &&
      !original._retry &&
      !isAuthBootstrap(url)
    ) {
      original._retry = true;
      try {
        await refreshOfficeSession();
        return apiClient.request(original);
      } catch {
        const path = window.location.pathname;
        if (path !== "/login" && path !== "/sso/error") {
          localStorage.removeItem("dms-auth");
          window.location.href = "/login";
        }
      }
    }
    return Promise.reject(error);
  },
);

export default apiClient;
