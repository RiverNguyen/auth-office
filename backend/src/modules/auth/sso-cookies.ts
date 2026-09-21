import type { Response } from 'express';

/**
 * Cookie names are scoped to B-Office.
 * Same hostname + different ports share cookies, so a generic `access_token`
 * would collide with another frontend. See Auth integration guide §6.
 */
export const BOFFICE_ACCESS_COOKIE = 'boffice_access_token';
export const BOFFICE_REFRESH_COOKIE = 'boffice_refresh_token';
export const BOFFICE_SESSION_COOKIE = 'boffice_session';

const ACCESS_FALLBACK_SEC = 15 * 60;
const REFRESH_FALLBACK_SEC = 3 * 24 * 60 * 60;
const REFRESH_REMEMBER_SEC = 30 * 24 * 60 * 60;
const SESSION_FALLBACK_SEC = 8 * 60 * 60;

export interface BofficeCookieSession {
  officeAccessToken: string;
  supplierAccessToken: string;
  supplierRefreshToken?: string | null;
  accessExpiresAt?: string | null;
  refreshExpiresAt?: string | null;
  rememberMe?: boolean;
}

export function readCookie(
  req: { headers?: { cookie?: string | string[] } },
  name: string,
): string | null {
  const header = req.headers?.cookie;
  const raw = Array.isArray(header) ? header.join('; ') : header;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() !== name) continue;
    const value = part.slice(idx + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}

function maxAgeMs(iso: string | null | undefined, fallbackSec: number): number {
  if (!iso) return fallbackSec * 1000;
  const remaining = Date.parse(iso) - Date.now();
  if (Number.isNaN(remaining) || remaining <= 0) return fallbackSec * 1000;
  return Math.max(60_000, remaining);
}

export function ssoCookieSecure(): boolean {
  return process.env.NODE_ENV === 'production';
}

function cookieOptions(secure: boolean, maxAge: number) {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  };
}

export function setBofficeSessionCookies(
  res: Response,
  session: BofficeCookieSession,
  secure = ssoCookieSecure(),
): void {
  res.cookie(
    BOFFICE_ACCESS_COOKIE,
    session.supplierAccessToken,
    cookieOptions(
      secure,
      maxAgeMs(session.accessExpiresAt, ACCESS_FALLBACK_SEC),
    ),
  );
  if (session.supplierRefreshToken) {
    res.cookie(
      BOFFICE_REFRESH_COOKIE,
      session.supplierRefreshToken,
      cookieOptions(
        secure,
        maxAgeMs(
          session.refreshExpiresAt,
          session.rememberMe ? REFRESH_REMEMBER_SEC : REFRESH_FALLBACK_SEC,
        ),
      ),
    );
  }
  res.cookie(
    BOFFICE_SESSION_COOKIE,
    session.officeAccessToken,
    cookieOptions(secure, SESSION_FALLBACK_SEC * 1000),
  );
}

export function clearBofficeSessionCookies(
  res: Response,
  secure = ssoCookieSecure(),
): void {
  const options = {
    httpOnly: true,
    secure,
    sameSite: 'lax' as const,
    path: '/',
  };
  res.clearCookie(BOFFICE_ACCESS_COOKIE, options);
  res.clearCookie(BOFFICE_REFRESH_COOKIE, options);
  res.clearCookie(BOFFICE_SESSION_COOKIE, options);
}

export function cookiesFromExchange(data: {
  accessToken: string;
  supplier_access_token?: string | null;
  supplier_refresh_token?: string | null;
  expires_at?: string | null;
  refresh_expires_at?: string | null;
  remember_me?: boolean;
}): BofficeCookieSession | null {
  if (!data.accessToken || !data.supplier_access_token) return null;
  return {
    officeAccessToken: data.accessToken,
    supplierAccessToken: data.supplier_access_token,
    supplierRefreshToken: data.supplier_refresh_token,
    accessExpiresAt: data.expires_at,
    refreshExpiresAt: data.refresh_expires_at,
    rememberMe: Boolean(data.remember_me),
  };
}
