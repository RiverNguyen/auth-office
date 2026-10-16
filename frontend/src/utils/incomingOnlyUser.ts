/**
 * Chỉ admin trong danh sách này được xem toàn bộ văn bản.
 * Các ROLE_ADMIN khác (vd. tuandh) chỉ xem văn bản liên quan tới mình.
 */
const COMPANY_WIDE_ADMIN_USERNAMES = new Set(["giangdg"]);

export function isCompanyWideDocumentAdminUsername(
  username?: string | null,
): boolean {
  return COMPANY_WIDE_ADMIN_USERNAMES.has(
    String(username ?? "").trim().toLowerCase(),
  );
}

/** Admin được xem toàn bộ văn bản trong chi nhánh (chỉ giangdg). */
export function isCompanyWideDocumentAdmin(user?: {
  role?: string | null;
  roleCode?: string | null;
  username?: string | null;
  id?: string | null;
} | null): boolean {
  const role = String(
    (user as { roleCode?: string } | null | undefined)?.roleCode ??
      user?.role ??
      "",
  ).toUpperCase();
  const isAdmin = role === "ADMIN" || role === "ROLE_ADMIN";
  if (!isAdmin) return false;
  return isCompanyWideDocumentAdminUsername(user?.username ?? user?.id);
}
