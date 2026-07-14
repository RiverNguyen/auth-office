/**
 * Lưu token auth Supplier + JWT B-Office vào cookie.
 * Cookie sống qua F5; chỉ mất khi hết max-age hoặc bị xóa.
 */

const COOKIE_REFRESH = 'refresh_token';
const COOKIE_EOFFICE_TOKEN = 'eoffice_access_token';
const COOKIE_SUPPLIER_TOKEN = 'supplier_access_token';
const COOKIE_ACCESS_EXPIRES = 'supplier_access_expires_at';
const COOKIE_REFRESH_EXPIRES = 'refresh_expires_at';
const COOKIE_REMEMBER = 'auth_remember_me';

/** Giới hạn an toàn dưới ~4KB/cookie (gồm tên + attribute). */
const MAX_COOKIE_VALUE_CHARS = 3500;

const DEFAULT_ACCESS_MAX_AGE = 8 * 60 * 60; // 8 giờ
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
  // Còn hạn: dùng thời gian còn lại (tối thiểu 60s để tránh race)
  if (ms > 0) return Math.max(60, Math.floor(ms / 1000));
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

  const secure = window.location.protocol === 'https:' ? ';Secure' : '';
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

  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function deleteCookie(name: string) {
  const secure = window.location.protocol === 'https:' ? ';Secure' : '';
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

  setCookie(COOKIE_EOFFICE_TOKEN, tokens.token, accessMaxAge);
  setCookie(COOKIE_SUPPLIER_TOKEN, tokens.supplierAccessToken, accessMaxAge);

  if (tokens.refreshToken) {
    setCookie(COOKIE_REFRESH, tokens.refreshToken, refreshMaxAge);
  }

  if (tokens.accessExpiresAt) {
    setCookie(COOKIE_ACCESS_EXPIRES, tokens.accessExpiresAt, accessMaxAge);
  }
  if (tokens.refreshExpiresAt) {
    setCookie(COOKIE_REFRESH_EXPIRES, tokens.refreshExpiresAt, refreshMaxAge);
  }

  setCookie(COOKIE_REMEMBER, rememberMe ? '1' : '0', refreshMaxAge);
}

export function loadAuthTokens(): StoredAuthTokens {
  return {
    token: getCookie(COOKIE_EOFFICE_TOKEN),
    supplierAccessToken: getCookie(COOKIE_SUPPLIER_TOKEN),
    refreshToken: getCookie(COOKIE_REFRESH),
    accessExpiresAt: getCookie(COOKIE_ACCESS_EXPIRES),
    refreshExpiresAt: getCookie(COOKIE_REFRESH_EXPIRES),
    rememberMe: getCookie(COOKIE_REMEMBER) === '1',
  };
}

export function getRefreshToken(): string | null {
  return getCookie(COOKIE_REFRESH);
}

export function getSupplierAccessToken(): string | null {
  return getCookie(COOKIE_SUPPLIER_TOKEN);
}

export function getEofficeAccessToken(): string | null {
  return getCookie(COOKIE_EOFFICE_TOKEN);
}

export function clearAuthTokens(): void {
  [
    COOKIE_REFRESH,
    COOKIE_EOFFICE_TOKEN,
    COOKIE_SUPPLIER_TOKEN,
    COOKIE_ACCESS_EXPIRES,
    COOKIE_REFRESH_EXPIRES,
    COOKIE_REMEMBER,
  ].forEach(deleteCookie);

  // Dọn key localStorage của bản lưu tạm thời trước đó
  [
    'eoffice_access_token',
    'supplier_access_token',
    'supplier_refresh_token',
    'supplier_access_expires_at',
    'supplier_refresh_expires_at',
    'auth_remember_me',
  ].forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  });
}

/** Access token Supplier còn hạn không (buffer 30s). */
export function isSupplierAccessTokenFresh(): boolean {
  const token = getSupplierAccessToken();
  if (!token) return false;
  const expiresAt = getCookie(COOKIE_ACCESS_EXPIRES);
  if (!expiresAt) return true;
  const ms = Date.parse(expiresAt) - Date.now();
  return !Number.isNaN(ms) && ms > 30_000;
}
