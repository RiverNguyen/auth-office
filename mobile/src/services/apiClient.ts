import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

const API_BASE_URL_STORAGE_KEY = 'dms_api_base_url';

/** Giá trị mặc định từ env lúc build APK; có thể ghi đè trong app (SecureStore). */
const RAW_API_BASE_URL_DEFAULT =
  (process.env.EXPO_PUBLIC_API_URL as string | undefined) ?? 'http://192.168.10.3:8888';
export const API_BASE_URL_DEFAULT = normalizeApiBaseUrl(RAW_API_BASE_URL_DEFAULT) ?? RAW_API_BASE_URL_DEFAULT;

/** @deprecated Dùng API_BASE_URL_DEFAULT hoặc getCachedEffectiveApiBaseUrl() */
export const API_BASE_URL = API_BASE_URL_DEFAULT;

const API_DEBUG = (process.env.EXPO_PUBLIC_API_DEBUG as string | undefined) === 'true';

function getMetroHostFromExpo(): string | null {
  // Expo Router / dev client usually exposes a hostUri like "192.168.x.x:8081"
  const hostUri =
    (Constants as any)?.expoConfig?.hostUri ??
    (Constants as any)?.manifest2?.extra?.expoClient?.hostUri ??
    (Constants as any)?.manifest?.debuggerHost ??
    null;

  const raw = String(hostUri ?? '').trim();
  if (!raw) return null;
  const hostPort = raw.split('/')[0]; // defensive
  const host = hostPort.split(':')[0];
  if (!host || host === 'localhost' || host === '127.0.0.1') return null;
  return host;
}

function maybeRewriteDefaultBaseForDev(baseUrl: string): string {
  // In dev, developers often run the API on the same machine as Metro.
  // If the configured default is a private LAN IP that no longer matches current Wi‑Fi,
  // prefer the Metro host IP to avoid timeouts.
  if (!__DEV__) return baseUrl;
  if (Platform.OS !== 'ios') return baseUrl; // Android already has emulator host rewriting logic.

  try {
    const base = new URL(baseUrl);
    const isPrivate =
      /^192\.168\./.test(base.hostname) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(base.hostname) ||
      /^10\./.test(base.hostname);
    if (!isPrivate) return baseUrl;

    const metroHost = getMetroHostFromExpo();
    if (!metroHost) return baseUrl;

    base.hostname = metroHost;
    return base.origin;
  } catch {
    return baseUrl;
  }
}

export function normalizeApiBaseUrl(input: string): string | null {
  const t = input.trim();
  if (!t) return null;
  try {
    const u = new URL(t);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.origin;
  } catch {
    return null;
  }
}

let cachedEffectiveBase = API_BASE_URL_DEFAULT;

export function getCachedEffectiveApiBaseUrl(): string {
  return cachedEffectiveBase;
}

/** Đọc SecureStore và cập nhật axios + cache (gọi khi mở app / sau khi đổi URL). */
export async function loadApiBaseFromStorage(): Promise<string> {
  try {
    const raw = await SecureStore.getItemAsync(API_BASE_URL_STORAGE_KEY);
    const next =
      normalizeApiBaseUrl(raw ?? '') ??
      maybeRewriteDefaultBaseForDev(API_BASE_URL_DEFAULT);
    cachedEffectiveBase = next;
    apiClient.defaults.baseURL = next;
    return next;
  } catch {
    const next = maybeRewriteDefaultBaseForDev(API_BASE_URL_DEFAULT);
    cachedEffectiveBase = next;
    apiClient.defaults.baseURL = next;
    return next;
  }
}

export async function getStoredApiBaseOverride(): Promise<string | null> {
  try {
    const raw = await SecureStore.getItemAsync(API_BASE_URL_STORAGE_KEY);
    const n = normalizeApiBaseUrl(raw ?? '');
    return n;
  } catch {
    return null;
  }
}

export async function saveApiBaseUrlOverride(url: string): Promise<string> {
  const normalized = normalizeApiBaseUrl(url);
  if (!normalized) {
    throw new Error('URL không hợp lệ. Ví dụ: http://192.168.1.10:8010 hoặc http://10.0.2.2:8010 (emulator).');
  }
  await SecureStore.setItemAsync(API_BASE_URL_STORAGE_KEY, normalized);
  cachedEffectiveBase = normalized;
  apiClient.defaults.baseURL = normalized;
  return normalized;
}

export async function clearApiBaseUrlOverride(): Promise<string> {
  try {
    await SecureStore.deleteItemAsync(API_BASE_URL_STORAGE_KEY);
  } catch {
    // ignore
  }
  cachedEffectiveBase = API_BASE_URL_DEFAULT;
  apiClient.defaults.baseURL = API_BASE_URL_DEFAULT;
  return API_BASE_URL_DEFAULT;
}

// Emulator network gateway (trong môi trường hiện tại, Android side đang có IP 172.16.1.15)
// nên host gateway thường là 172.16.1.1.
const ANDROID_EMULATOR_HOST = '172.16.1.1';
const toAndroidEmulatorUrl = (url: string) =>
  url
    .replace('http://127.0.0.1', `http://${ANDROID_EMULATOR_HOST}`)
    .replace('http://localhost', `http://${ANDROID_EMULATOR_HOST}`);

const toLoopbackUrl = (url: string) => url.replace(`http://${ANDROID_EMULATOR_HOST}`, 'http://127.0.0.1');

const lanHostToAndroidEmulatorHost = (baseUrl: string): string | null => {
  try {
    const u = new URL(baseUrl);
    if (u.hostname === ANDROID_EMULATOR_HOST) return null;
    const h = u.hostname;
    const isPrivate =
      /^192\.168\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h) ||
      (/^10\./.test(h) && h !== ANDROID_EMULATOR_HOST);
    if (!isPrivate) return null;
    u.hostname = ANDROID_EMULATOR_HOST;
    return u.origin;
  } catch {
    return null;
  }
};

const getRetryBaseUrl = (current?: string) => {
  if (Platform.OS !== 'android') return null;
  const base = String(current ?? cachedEffectiveBase);
  if (base.includes('127.0.0.1') || base.includes('localhost')) {
    return toAndroidEmulatorUrl(base);
  }
  if (base.includes('10.0.2.2')) return base.replace('http://10.0.2.2', `http://${ANDROID_EMULATOR_HOST}`);
  if (base.includes(ANDROID_EMULATOR_HOST)) return toLoopbackUrl(base);
  return lanHostToAndroidEmulatorHost(base);
};

const apiClient = axios.create({
  baseURL: API_BASE_URL_DEFAULT,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use(async (config) => {
  // Ưu tiên base từ override của retry; nếu không có thì dùng cache đã nạp từ màn cấu hình.
  const override = (config as any)._apiBaseOverride as string | undefined;
  let base = normalizeApiBaseUrl(override ?? '') ?? cachedEffectiveBase ?? API_BASE_URL_DEFAULT;
  // Android Emulator: 127.0.0.1 / localhost -> máy host => phải dùng gateway emulator.
  if (Platform.OS === 'android') {
    if (base.includes('http://127.0.0.1')) base = toAndroidEmulatorUrl(base) ?? base;
    if (base.includes('http://localhost')) base = toAndroidEmulatorUrl(base) ?? base;
  }
  config.baseURL = normalizeApiBaseUrl(base) ?? API_BASE_URL_DEFAULT;
  cachedEffectiveBase = config.baseURL;

  try {
    const token = await SecureStore.getItemAsync('dms_token');
    const branchId = await SecureStore.getItemAsync('dms_branch_id');

    config.headers = config.headers ?? {};
    if (token) {
      (config.headers as any).Authorization = `Bearer ${token}`;
    }
    if (branchId) {
      (config.headers as any)['X-Branch-Id'] = String(branchId);
    }
  } catch {
    // ignore secure store errors
  }

  if (API_DEBUG) {
    const method = (config.method ?? 'get').toUpperCase();
    console.log(`[API][REQ] ${method} ${config.baseURL}${config.url}`);
  }

  return config;
});

apiClient.interceptors.response.use(
  (response) => {
    if (API_DEBUG) {
      const method = (response.config.method ?? 'get').toUpperCase();
      console.log(`[API][RES] ${method} ${response.config.url} -> ${response.status}`);
    }
    return response;
  },
  (error) => {
    const isNetworkError = !error?.response && String(error?.message ?? '').toLowerCase().includes('network');
    const hasRetried = Boolean(error?.config?._retryWithAltHost);
    const retryBase = getRetryBaseUrl(error?.config?.baseURL);
    if (isNetworkError && !hasRetried && retryBase && error?.config) {
      if (API_DEBUG) {
        const url = error?.config?.url ?? 'UNKNOWN_URL';
        console.log(`[API][RETRY] Network error, retry via ${retryBase}${url}`);
      }
      return apiClient.request({
        ...error.config,
        _retryWithAltHost: true,
        _apiBaseOverride: retryBase,
      } as any);
    }

    // Fallback triệt để: nếu request vẫn không tới được thì thử URL Docker default,
    // giúp bỏ phụ thuộc vào SecureStore cũ (IP Wi-Fi/LAN đã đổi).
    const hasRetriedDefault = Boolean(error?.config?._retryWithDefaultBase);
    const defaultBase = API_BASE_URL_DEFAULT;
    if (isNetworkError && !hasRetriedDefault && error?.config && error?.config?.baseURL !== defaultBase) {
      if (API_DEBUG) {
        const url = error?.config?.url ?? 'UNKNOWN_URL';
        console.log(`[API][RETRY] Network error, fallback default ${defaultBase}${url}`);
      }
      return apiClient.request({
        ...error.config,
        _retryWithDefaultBase: true,
        _apiBaseOverride: defaultBase,
      } as any);
    }

    if (API_DEBUG) {
      const status = error?.response?.status ?? 'NO_STATUS';
      const method = (error?.config?.method ?? 'get').toUpperCase();
      const url = error?.config?.url ?? 'UNKNOWN_URL';
      console.log(`[API][ERR] ${method} ${url} -> ${status}`, error?.response?.data ?? error?.message);
    }
    return Promise.reject(error);
  },
);

export default apiClient;
