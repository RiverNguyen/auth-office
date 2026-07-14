/** Trích message từ response lỗi Supplier Auth API. */
export function extractSupplierErrorMessage(
  err: unknown,
  fallback = 'Yêu cầu thất bại',
): string {
  const ax = err as { message?: string; response?: unknown };
  if (typeof ax.message === 'string' && !ax.response) {
    return ax.message;
  }

  const body = (err as { response?: { data?: unknown } })?.response?.data;
  if (!body || typeof body !== 'object') return fallback;

  const data = body as Record<string, unknown>;

  if (typeof data.message === 'string') return data.message;

  const error = data.error;
  if (
    error &&
    typeof error === 'object' &&
    typeof (error as { message?: string }).message === 'string'
  ) {
    return (error as { message: string }).message;
  }

  return fallback;
}
