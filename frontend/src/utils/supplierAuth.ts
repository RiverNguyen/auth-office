const DEFAULT_SUPPLIER_LOGIN_URL = "http://192.168.10.209:8386/login";

export function getSupplierLoginUrl(): string {
  const env = (import.meta as ImportMeta & { env: Record<string, string> }).env;
  return env.VITE_SUPPLIER_LOGIN_URL || DEFAULT_SUPPLIER_LOGIN_URL;
}

export function redirectToSupplierLogin(): void {
  window.location.assign(getSupplierLoginUrl());
}
