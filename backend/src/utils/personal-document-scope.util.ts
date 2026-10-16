/**
 * Chỉ các username này được xem toàn bộ văn bản trong chi nhánh
 * (prod: giangdg là ROLE_ADMIN; không cần check role tại đây).
 * Các ROLE_ADMIN khác (vd. tuandh) chỉ xem văn bản liên quan tới mình.
 *
 * Override bằng env (CSV): COMPANY_WIDE_ADMIN_USERNAMES=giangdg
 */
function parseAllowlist(): Set<string> {
  const fromEnv = String(process.env.COMPANY_WIDE_ADMIN_USERNAMES ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (fromEnv.length > 0) return new Set(fromEnv);
  return new Set(['giangdg']);
}

export function isCompanyWideDocumentAdminUsername(
  username?: string | null,
): boolean {
  return parseAllowlist().has(String(username ?? '').trim().toLowerCase());
}
