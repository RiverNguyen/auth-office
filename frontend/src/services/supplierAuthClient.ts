/**
 * Axios client cho Bateco Supplier API (auth + system).
 * Base URL = host Supplier; path đầy đủ: /api/auth/*, /api/system/*, /api/lookup/*
 *
 * URL theo mode Vite:
 *   npm run dev  → frontend/.env.development
 *   vite build   → frontend/.env.production
 *
 * Không chứa SSO_CLIENT_SECRET — verify-code chỉ chạy server (Nest BFF).
 */
import axios from "axios";

const env = (import.meta as ImportMeta & { env: Record<string, string> }).env;

export function resolveSupplierBaseUrl(): string {
  // Same-origin (Vite proxy / nginx): VITE_AUTH_API_URL trống | "/" | "same-origin"
  // Không fallback sang VITE_LOGIN_URL — URL đó dùng hard-nav login UI, gọi API trực tiếp sẽ CORS.
  const raw = env.VITE_AUTH_API_URL;
  if (raw !== undefined) {
    const v = raw.trim();
    if (!v || v === "/" || v.toLowerCase() === "same-origin") {
      return "";
    }
    return v.replace(/\/$/, "");
  }
  const legacy = env.VITE_PORTAL_API_URL?.trim();
  if (legacy) return legacy.replace(/\/$/, "");
  throw new Error(
    "Missing VITE_AUTH_API_URL. Local: để trống hoặc same-origin (proxy Vite). Production: URL Gateway.",
  );
}

/** Prefix auth API (mặc định /api/auth) — dùng khi ghép path thủ công. */
export const SUPPLIER_AUTH_PREFIX = (
  env.VITE_AUTH_API_PREFIX || "/api/auth"
).replace(/\/$/, "");

/** app_code công khai — không phải secret. */
export const SSO_APP_CODE = (
  env.VITE_SSO_VERIFY_APP ||
  env.VITE_BOFFICE_CLIENT_ID ||
  "boffice"
).trim();

export function resolveSupplierSsoSwitchUrl(): string {
  const explicit = env.VITE_SSO_SWITCH_URL?.trim();
  if (explicit) return explicit;
  return `${SUPPLIER_AUTH_PREFIX}/sso-switch`;
}

const supplierAuthClient = axios.create({
  baseURL: resolveSupplierBaseUrl(),
  timeout: 60000, // base64 ảnh chữ ký có thể lớn
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
    "Accept-Language": "vi",
  },
  withCredentials: env.VITE_AUTH_WITH_CREDENTIALS === "true",
});

supplierAuthClient.interceptors.request.use((config) => {
  if (typeof FormData !== "undefined" && config.data instanceof FormData) {
    // Để browser tự gắn multipart boundary
    if (config.headers) {
      delete (config.headers as Record<string, unknown>)["Content-Type"];
      delete (config.headers as Record<string, unknown>)["content-type"];
    }
  }
  return config;
});

export default supplierAuthClient;
