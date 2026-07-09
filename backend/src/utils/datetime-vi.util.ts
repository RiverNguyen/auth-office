export const VIETNAM_TIME_ZONE = 'Asia/Ho_Chi_Minh';

export function formatDateTimeVi(
  value: Date | string | number = new Date(),
  options?: Intl.DateTimeFormatOptions,
): string {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: VIETNAM_TIME_ZONE,
    ...options,
  }).format(date);
}

export function formatDateVi(
  value: Date | string | number = new Date(),
): string {
  return formatDateTimeVi(value, {
    hour: undefined,
    minute: undefined,
  });
}
