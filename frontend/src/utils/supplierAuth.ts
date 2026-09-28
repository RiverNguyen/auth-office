/**
 * Redirect sang Login Gateway (hard navigation, tuyệt đối).
 *
 * Cookie `bateco_gateway` chỉ tồn tại trên origin Gateway, nên B-Office không gọi
 * `GET /api/auth/gateway/session` hay `POST /api/auth/gateway/sso-login`.
 * Trang `/login` của Gateway (không có `?select=1`) tự làm hai bước đó khi còn phiên
 * và `last_app` hợp lệ.
 *
 * - Hết phiên Office / mở app khi chưa login → `{LOGIN_URL}/login` (Gateway tự vào last_app)
 * - Đổi hệ thống (leave-app) → `{LOGIN_URL}/login?select=1` (ép picker, không auto last_app)
 * - Không dùng `{LOGIN_URL}/` vì origin này đang 302 sang `/login?select=1`
 */

const env = (import.meta as ImportMeta & { env: Record<string, string> }).env;

/** Origin Login Gateway (không kèm /login). */
export function getLoginGatewayUrl(): string {
  const explicit = env.VITE_LOGIN_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");

  const loginPage = env.VITE_SUPPLIER_LOGIN_URL?.trim();
  if (loginPage) {
    return loginPage.replace(/\/login\/?$/i, "").replace(/\/$/, "");
  }

  throw new Error(
    "Missing VITE_LOGIN_URL (or VITE_SUPPLIER_LOGIN_URL). Set it in frontend/.env.development (local) or frontend/.env.production (deploy).",
  );
}

/** Trang login thường (không ép picker). */
export function getSupplierLoginUrl(): string {
  const explicit = env.VITE_SUPPLIER_LOGIN_URL?.trim();
  if (explicit) return explicit.replace(/\?.*$/, "");
  return `${getLoginGatewayUrl()}/login`;
}

/**
 * Ép màn chọn hệ thống. `?select=1` khiến Gateway bỏ qua last_app
 * và không gọi `gateway/sso-login`. Chỉ dùng cho "Đổi hệ thống".
 */
export function getGatewayPickerUrl(): string {
  return `${getLoginGatewayUrl()}/login?select=1`;
}

/**
 * Hard nav tới `/login` của Gateway (không `?select=1`).
 * Gateway đọc session + last_app rồi tự `POST /api/auth/gateway/sso-login`.
 */
export function redirectToGatewayLogin(): void {
  window.location.replace(getSupplierLoginUrl());
}

/** Hard nav → picker chọn hệ thống (sau leave-app). */
export function redirectToGatewayPicker(): void {
  window.location.replace(getGatewayPickerUrl());
}

/** Đăng xuất hẳn — Gateway hủy session và không tự đẩy lại app. */
export function getGatewayLogoutUrl(): string {
  return `${getLoginGatewayUrl()}/login?logout=1`;
}

export function redirectToGatewayLogout(): void {
  window.location.replace(getGatewayLogoutUrl());
}

/** Callback SSO thất bại. Không retry cùng code. */
export function redirectToSsoFailed(): void {
  window.location.replace(`${getLoginGatewayUrl()}/login?error=sso_failed`);
}

/** Path tương đối bắt đầu bằng /, không phải // và không phải URL tuyệt đối. */
export function safeRelativePath(path?: string | null): string | undefined {
  if (!path) return undefined;
  const value = path.trim();
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("://") ||
    value.includes("\\")
  ) {
    return undefined;
  }
  return value;
}

/** @deprecated Dùng redirectToGatewayLogin cho logout. */
export function redirectToSupplierLogin(): void {
  redirectToGatewayLogin();
}
