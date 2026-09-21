/**
 * Axios client cho Bateco Supplier API (auth + system).
 * Base URL = host Supplier; path đầy đủ: /api/auth/*, /api/system/*, /api/lookup/*
 */
import axios from "axios";

const env = (import.meta as ImportMeta & { env: Record<string, string> }).env;

export function resolveSupplierBaseUrl(): string {
  const fromEnv =
    env.VITE_AUTH_API_URL?.trim() || env.VITE_PORTAL_API_URL?.trim() || "";
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  return "http://192.168.10.209:8386";
}

/** Prefix auth API (mặc định /api/auth) — dùng khi ghép path thủ công. */
export const SUPPLIER_AUTH_PREFIX = (
  env.VITE_AUTH_API_PREFIX || "/api/auth"
).replace(/\/$/, "");

export function resolveSupplierSsoSwitchUrl(): string {
  const explicit = env.VITE_SSO_SWITCH_URL?.trim();
  if (explicit) return explicit;
  return `${SUPPLIER_AUTH_PREFIX}/sso-switch`;
}

const PROXY_PREFIX = "/api/v1/supplier-proxy";

const supplierAuthClient = axios.create({
  baseURL: PROXY_PREFIX,
  timeout: 60000, // base64 ảnh chữ ký có thể lớn
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
    "Accept-Language": "vi",
  },
  withCredentials: true,
});

supplierAuthClient.interceptors.request.use((config) => {
  const url = String(config.url || "");
  // Paths starting with / are origin-absolute and skip baseURL.
  // Route them through the BFF so the browser never attaches a raw Bearer token.
  if (url.startsWith("/api/") && !url.startsWith("/api/v1/")) {
    config.baseURL = "";
    config.url = `${PROXY_PREFIX}${url}`;
  }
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
