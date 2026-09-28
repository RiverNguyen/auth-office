/**
 * Lưu token auth Supplier + JWT B-Office vào cookie.
 * Cookie sống qua F5; chỉ mất khi hết max-age hoặc bị xóa.
 *
 * Contract SSO (Supplier PAT):
 *   access_token  — Supplier Sanctum access
 *   refresh_token — Supplier refresh
 * API /api/v1 dùng access_token của Auth. Cookie eoffice_access_token cũ được xóa.
 *
 * Lưu ý: browser JS cookie chưa phải HttpOnly thuần (cần BFF Set-Cookie đầy đủ).
 * Không dùng localStorage cho token (trừ fallback độ dài cookie).
 */

const COOKIE_ACCESS = "access_token";
const COOKIE_REFRESH = "refresh_token";
const COOKIE_EOFFICE_TOKEN = "eoffice_access_token";
/** Legacy names — đọc để migration session cũ, xóa khi clear. */
const COOKIE_SUPPLIER_TOKEN_LEGACY = "supplier_access_token";
const COOKIE_ACCESS_EXPIRES = "supplier_access_expires_at";
const COOKIE_REFRESH_EXPIRES = "refresh_expires_at";
const COOKIE_REMEMBER = "auth_remember_me";

/** Giới hạn an toàn dưới ~4KB/cookie (gồm tên + attribute). */
const MAX_COOKIE_VALUE_CHARS = 3500;

const DEFAULT_ACCESS_MAX_AGE = 15 * 60; // access Auth: 15 phút
const DEFAULT_REFRESH_MAX_AGE = 3 * 24 * 60 * 60; // 3 ngày
const DEFAULT_REFRESH_REMEMBER_MAX_AGE = 30 * 24 * 60 * 60; // 30 ngày

export interface StoredAuthTokens {
  token: string | null;
  supplierAccessToken: string | null;
  refreshToken: string | null;
  accessExpiresAt: string | null;
  refreshExpiresAt: string | null;
  rememberMe: boolean;
}

/**
 * Tính max-age từ ISO datetime.
 * Không bao giờ trả 0 khi đang LƯU token (0 = xóa cookie ngay).
 */
function maxAgeSecondsFromIso(
  iso: string | null | undefined,
  fallbackSeconds: number,
): number {
  if (!iso) return fallbackSeconds;
  const ms = Date.parse(iso) - Date.now();
  if (Number.isNaN(ms)) return fallbackSeconds;
  if (ms > 0) return Math.max(1, Math.floor(ms / 1000));
  // expires_at đã qua / lệch timezone → vẫn giữ cookie với fallback
  return fallbackSeconds;
}

function setCookie(name: string, value: string, maxAgeSeconds: number) {
  if (value.length > MAX_COOKIE_VALUE_CHARS) {
    // Cookie không chứa nổi → fallback localStorage cho key này
    try {
      localStorage.setItem(`cookie_fallback:${name}`, value);
    } catch {
      console.warn(`[auth] Token ${name} quá dài, không lưu được`);
      return;
    }
  } else {
    try {
      localStorage.removeItem(`cookie_fallback:${name}`);
    } catch {
      /* ignore */
    }
  }

  const secure = window.location.protocol === "https:" ? ";Secure" : "";
  document.cookie =
    `${encodeURIComponent(name)}=${encodeURIComponent(value)}` +
    `;path=/;SameSite=Lax;max-age=${maxAgeSeconds}${secure}`;
}

function getCookie(name: string): string | null {
  try {
    const fallback = localStorage.getItem(`cookie_fallback:${name}`);
    if (fallback) return fallback;
  } catch {
    /* ignore */
  }

  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function deleteCookie(name: string) {
  const secure = window.location.protocol === "https:" ? ";Secure" : "";
  document.cookie = `${encodeURIComponent(name)}=;path=/;max-age=0;SameSite=Lax${secure}`;
  try {
    localStorage.removeItem(`cookie_fallback:${name}`);
  } catch {
    /* ignore */
  }
}

/** Ghi token vào cookies sau SSO exchange / refresh. */
export function saveAuthTokens(tokens: {
  token: string;
  supplierAccessToken: string;
  refreshToken?: string | null;
  accessExpiresAt?: string | null;
  refreshExpiresAt?: string | null;
  rememberMe?: boolean;
}): void {
  const rememberMe = tokens.rememberMe ?? false;
  const accessMaxAge = maxAgeSecondsFromIso(
    tokens.accessExpiresAt,
    DEFAULT_ACCESS_MAX_AGE,
  );
  const refreshMaxAge = maxAgeSecondsFromIso(
    tokens.refreshExpiresAt,
    rememberMe ? DEFAULT_REFRESH_REMEMBER_MAX_AGE : DEFAULT_REFRESH_MAX_AGE,
  );

  deleteCookie(COOKIE_EOFFICE_TOKEN);
  setCookie(COOKIE_ACCESS, tokens.supplierAccessToken, accessMaxAge);
  // Dọn legacy name nếu còn
  deleteCookie(COOKIE_SUPPLIER_TOKEN_LEGACY);

  // refresh_token do server đặt HttpOnly. JS không ghi và không đọc được.

  if (tokens.accessExpiresAt) {
    setCookie(COOKIE_ACCESS_EXPIRES, tokens.accessExpiresAt, accessMaxAge);
  }
  if (tokens.refreshExpiresAt) {
    setCookie(COOKIE_REFRESH_EXPIRES, tokens.refreshExpiresAt, refreshMaxAge);
  }

  setCookie(COOKIE_REMEMBER, rememberMe ? "1" : "0", refreshMaxAge);
}

export function loadAuthTokens(): StoredAuthTokens {
  return {
    token: getCookie(COOKIE_EOFFICE_TOKEN),
    supplierAccessToken:
      getCookie(COOKIE_ACCESS) || getCookie(COOKIE_SUPPLIER_TOKEN_LEGACY),
    refreshToken: getCookie(COOKIE_REFRESH),
    accessExpiresAt: getCookie(COOKIE_ACCESS_EXPIRES),
    refreshExpiresAt: getCookie(COOKIE_REFRESH_EXPIRES),
    rememberMe: getCookie(COOKIE_REMEMBER) === "1",
  };
}

export function getRefreshToken(): string | null {
  return getCookie(COOKIE_REFRESH);
}

export function getSupplierAccessToken(): string | null {
  return getCookie(COOKIE_ACCESS) || getCookie(COOKIE_SUPPLIER_TOKEN_LEGACY);
}

export function getEofficeAccessToken(): string | null {
  return getCookie(COOKIE_EOFFICE_TOKEN);
}

export function clearAuthTokens(): void {
  [
    COOKIE_REFRESH,
    COOKIE_ACCESS,
    COOKIE_SUPPLIER_TOKEN_LEGACY,
    COOKIE_EOFFICE_TOKEN,
    COOKIE_ACCESS_EXPIRES,
    COOKIE_REFRESH_EXPIRES,
    COOKIE_REMEMBER,
  ].forEach(deleteCookie);

  // Dọn key localStorage của bản lưu tạm thời trước đó
  [
    "access_token",
    "refresh_token",
    "eoffice_access_token",
    "supplier_access_token",
    "supplier_refresh_token",
    "supplier_access_expires_at",
    "supplier_refresh_expires_at",
    "auth_remember_me",
  ].forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  });
}

/** Access token Auth còn hạn không. Gia hạn sớm 30 giây trước mốc 15 phút. */
export function isSupplierAccessTokenFresh(): boolean {
  const token = getSupplierAccessToken();
  if (!token) return false;
  const expiresAt = getCookie(COOKIE_ACCESS_EXPIRES);
  if (!expiresAt) return true;
  const ms = Date.parse(expiresAt) - Date.now();
  return !Number.isNaN(ms) && ms > 30_000;
}
