/**
 * URL công khai cho ảnh/link trong email.
 * Không dùng PUBLIC_BASE_URL — biến đó thường là hostname Docker nội bộ (vd. http://frontend)
 * cho OnlyOffice, client mail bên ngoài không truy cập được.
 */
export function emailPublicBaseUrl(): string {
  const raw =
    process.env.FRONTEND_URL ||
    process.env.EMAIL_PUBLIC_URL ||
    '';
  return raw.replace(/\/+$/, '');
}

export function emailLogoUrl(): string | null {
  const base = emailPublicBaseUrl();
  if (!base) return null;
  return `${base}/logo.png`;
}
