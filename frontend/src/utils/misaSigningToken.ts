/** Bóc envelope TransformInterceptor { statusCode, message, data }. */
export function unwrapApiEnvelope<T = unknown>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as object)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

/** Ưu tiên remoteSigningAccessToken (JWT ký ESRM), không lấy nhầm accessToken app. */
export function pickMisaSigningToken(loginPayload: unknown): string | null {
  const data = unwrapApiEnvelope<Record<string, unknown>>(loginPayload);
  if (!data) return null;

  const inner = (data.data as Record<string, unknown> | undefined) ?? undefined;
  const remote =
    (inner?.remoteSigningAccessToken as string | undefined) ??
    (data.remoteSigningAccessToken as string | undefined);
  if (remote) return String(remote);

  if (data.accessToken) return String(data.accessToken);
  if (inner?.accessToken) return String(inner.accessToken);
  return null;
}

export function unwrapMisaCertList(payload: unknown): unknown[] {
  const data = unwrapApiEnvelope(payload);
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object' && Array.isArray((data as { data?: unknown[] }).data)) {
    return (data as { data: unknown[] }).data;
  }
  return [];
}
