import { createHmac } from 'crypto';

export function hashMobileAccessToken(token: string, key: string): string {
  return createHmac('sha256', key).update(token).digest('hex');
}

export function isPast(
  value: Date | string | null | undefined,
  now = Date.now(),
): boolean {
  if (value == null) return false;
  const time = new Date(value).getTime();
  return Number.isFinite(time) && time <= now;
}

/** PAT phải có cả hai ability. Sai app thì reject. */
export function hasBofficeAbilities(raw: unknown): boolean {
  let list: unknown[] = [];
  if (Array.isArray(raw)) list = raw;
  else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      list = Array.isArray(parsed) ? parsed : raw.split(',');
    } catch {
      list = raw.split(',');
    }
  }
  const abilities = new Set(list.map((item) => String(item).trim()));
  return abilities.has('api:access') && abilities.has('boffice:access');
}

/** `/api/mobile/...` → `/api/v1/...` (cùng handler với web). */
export function rewriteMobileUrl(
  originalUrl: string,
): { path: string; search: string } | null {
  const queryAt = originalUrl.indexOf('?');
  const path = queryAt === -1 ? originalUrl : originalUrl.slice(0, queryAt);
  const search = queryAt === -1 ? '' : originalUrl.slice(queryAt);
  if (path !== '/api/mobile' && !path.startsWith('/api/mobile/')) return null;
  let rest = path.slice('/api/mobile'.length) || '/';
  if (!rest.startsWith('/')) rest = `/${rest}`;
  // /api/mobile/uploads/x → /uploads/x (file tĩnh, cần phiên mobile)
  if (rest.startsWith('/uploads/')) return { path: rest, search };
  // /api/x → /api/mobile/x
  let apiPath: string;
  if (rest === '/v1' || rest.startsWith('/v1/')) apiPath = `/api${rest}`;
  else if (rest === '/api' || rest.startsWith('/api/')) apiPath = rest;
  else apiPath = `/api/v1${rest === '/' ? '' : rest}`;
  // Thông báo mobile có format riêng (Push Guide v5 A7, A8); các route notifications khác vẫn dùng chung bản web.
  if (
    /^\/api\/v1\/notifications(\/(\d+\/read|mark-all-read|unread-counts))?\/?$/.test(
      apiPath,
    )
  ) {
    apiPath = apiPath.replace(
      '/api/v1/notifications',
      '/api/v1/mobile/notifications',
    );
  }
  return { path: apiPath, search };
}

/** Login/refresh/logout/2FA/đổi mật khẩu thuộc Auth Gateway, không alias sang B-Office. */
export function isBlockedMobileAuthPath(apiPath: string): boolean {
  return /^\/api\/v1\/auth\/(login|refresh|logout|logout-all|forgot-password|reset-password|verify-otp|change-password|2fa(?:\/.*)?|session\/clear|sso\/exchange|sso\/callback)$/.test(
    apiPath,
  );
}

export function singleFlight<T>(
  flights: Map<string, Promise<T>>,
  key: string,
  run: () => Promise<T>,
): Promise<T> {
  const existing = flights.get(key);
  if (existing) return existing;
  const flight = run().finally(() => {
    if (flights.get(key) === flight) flights.delete(key);
  });
  flights.set(key, flight);
  return flight;
}
