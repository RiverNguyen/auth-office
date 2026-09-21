const DEFAULT_SUPPLIER_LOGIN_URL = "http://192.168.10.209:8386/login";

export function getSupplierLoginUrl(): string {
  const env = (import.meta as ImportMeta & { env: Record<string, string> }).env;
  return env.VITE_SUPPLIER_LOGIN_URL || DEFAULT_SUPPLIER_LOGIN_URL;
}

/** Hub host from the login URL. Cookie last_app is stored for this host. */
export function getGatewayHostname(): string {
  try {
    return new URL(getSupplierLoginUrl(), window.location.origin).hostname;
  } catch {
    return "";
  }
}

/**
 * Top-level URLs that share the hub host, so the browser sends the hub cookie.
 * Prefer the API port (cookie is sent there directly), then the current UI port.
 */
export function gatewayRememberUrls(appCode: string): string[] {
  const host = getGatewayHostname();
  if (!host) return [];
  const login = new URL(getSupplierLoginUrl(), window.location.origin);
  const back = encodeURIComponent(window.location.origin);
  const path = `/api/v1/auth/sso/remember-go?app=${encodeURIComponent(appCode)}&return_origin=${back}`;
  const urls: string[] = [];
  if (window.location.hostname === host) {
    urls.push(path);
    return urls;
  }
  urls.push(`${login.protocol}//${host}:4000${path}`);
  if (window.location.port && window.location.port !== "4000") {
    urls.push(`${login.protocol}//${host}:${window.location.port}${path}`);
  }
  return urls;
}

export async function firstReachableUrl(urls: string[]): Promise<string | null> {
  for (const url of urls) {
    if (url.startsWith("/")) return url;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 1200);
    try {
      await fetch(url, {
        mode: "no-cors",
        cache: "no-store",
        signal: ctrl.signal,
      });
      return url;
    } catch {
      /* next candidate */
    } finally {
      window.clearTimeout(timer);
    }
  }
  return null;
}

export function redirectToSupplierLogin(options?: { force?: boolean }): void {
  const url = new URL(getSupplierLoginUrl(), window.location.origin);
  if (options?.force) url.searchParams.set("force_login", "1");
  window.location.assign(url.toString());
}
