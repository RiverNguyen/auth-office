import { createHmac } from 'crypto';

function base64Url(input: string | Buffer) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export function isOnlyOfficeJwtEnabled() {
  return String(process.env.ONLYOFFICE_JWT_ENABLED ?? '').toLowerCase() === 'true';
}

export function getOnlyOfficeJwtSecret() {
  return process.env.ONLYOFFICE_JWT_SECRET || process.env.JWT_SECRET || '';
}

export function signOnlyOfficeJwt(payload: Record<string, unknown>) {
  const secret = getOnlyOfficeJwtSecret();
  if (!secret) return '';

  const header = { alg: 'HS256', typ: 'JWT' };
  const encodedHeader = base64Url(JSON.stringify(header));
  const encodedPayload = base64Url(JSON.stringify(payload));
  const signature = createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();

  return `${encodedHeader}.${encodedPayload}.${base64Url(signature)}`;
}

export function withOnlyOfficeToken<T extends Record<string, unknown>>(config: T): T {
  if (!isOnlyOfficeJwtEnabled()) return config;
  const token = signOnlyOfficeJwt(config);
  return token ? ({ ...config, token } as T) : config;
}

export function onlyOfficeAuthHeaders(payload: Record<string, unknown>): Record<string, string> {
  if (!isOnlyOfficeJwtEnabled()) return {};
  const token = typeof payload.token === 'string' ? payload.token : signOnlyOfficeJwt(payload);
  return token ? { Authorization: `Bearer ${token}` } : {};
}
