const COMPANY_WIDE_ADMIN_USERNAMES = new Set(['giangdg']);

/** Chỉ giangdg (và allowlist) được xem toàn bộ văn bản khi là ADMIN. */
export function isCompanyWideDocumentAdminUsername(
  username?: string | null,
): boolean {
  return COMPANY_WIDE_ADMIN_USERNAMES.has(
    String(username ?? '').trim().toLowerCase(),
  );
}
