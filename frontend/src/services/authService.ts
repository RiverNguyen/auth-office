/**
 * Auth Service — SSO exchange qua B-Office backend;
 * profile / password / sessions / 2FA qua Supplier Auth API.
 */
import apiClient from "./apiClient";
import signatureService from "./signatureService";
import supplierAuthClient, {
  resolveSupplierSsoSwitchUrl,
} from "./supplierAuthClient";
import type { Role } from "@/types";
import {
  clearAuthTokens,
  getSupplierAccessToken,
  isSupplierAccessTokenFresh,
  loadAuthTokens,
  saveAuthTokens,
} from "@/utils/authTokenStorage";
import { mapBackendAuthUser } from "@/utils/supplierSessionUser";
import {
  redirectToGatewayLogin,
  redirectToGatewayPicker,
  safeRelativePath,
} from "@/utils/supplierAuth";
import { useAuthStore } from "@/store/authStore";
import {
  applyServerUserTheme,
  currentThemeRevision,
} from "./themeService";
import { validateUploadFile } from "@/utils/allowedFileExtensions";

export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  email: string;
  branchId: number;
  roleCode: string;
  roleName: string;
  departmentName?: string | null;
  positionName?: string | null;
  mustChangePassword: boolean;
}

export interface LoginResponse {
  accessToken: string;
  user: AuthUser;
}

export type SsoSwitchAppCode = "portal" | "supplier";

export interface SsoSwitchResponse {
  mode?: string;
  app_code?: SsoSwitchAppCode | string;
  redirect_url: string;
}

export interface UpdateProfilePayload {
  /** Họ và tên (= tên hiển thị) */
  fullName?: string;
  displayName?: string;
  phone?: string;
  avatarUrl?: string;
  address?: string;
  birthday?: string | null;
  gender?: string;
  name?: string;
  tel?: string;
  image?: string;
  /** File ảnh đại diện — gửi multipart vì Supplier validate `image` là file ảnh */
  imageFile?: File;
  email?: string;
  language?: string;
  signatureImage?: string | null;
  approvalSignatureImage?: string | null;
  digitalSignatureProvider?: string | null;
  digitalSignatureUsername?: string | null;
  digitalSignaturePassword?: string | null;
  misaSignatureImages?: MisaSignatureImage[] | null;
}

export interface MisaSignatureImage {
  id: string;
  name: string;
  /** Base64 thuần (không kèm data:image/...;base64,) — gửi PATCH Supplier */
  imageBase64: string;
  imageUrl?: string;
  certAlias?: string;
}

export interface SupplierUser {
  id: number | string;
  username?: string;
  email?: string | null;
  type?: string;
  status?: string;
  language?: string;
  must_change_password?: boolean;
  is_two_factor_enabled?: boolean;
  roles?: string[];
  role?: { id?: number; code?: string; name?: string } | null;
  name?: string;
  signatureImage?: string | null;
  signature_image?: string | null;
  approvalSignatureImage?: string | null;
  approval_signature_image?: string | null;
  digitalSignatureProvider?: string | null;
  digital_signature_provider?: string | null;
  digitalSignatureUsername?: string | null;
  digital_signature_username?: string | null;
  digitalSignaturePassword?: string | null;
  digital_signature_password?: string | null;
  misaSignatureImages?: MisaSignatureImage[] | string | null;
  misa_signature_images?: MisaSignatureImage[] | string | null;
  /** true = Light, false = Dark, null = Light */
  mode_switch?: boolean | null;
  profile?: Record<string, unknown> | null;
}

export interface SupplierSession {
  id: number | string;
  device_label?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  last_used_at?: string | null;
  created_at?: string | null;
  expires_at?: string | null;
  /** Docs: is_current; một số bản trả current */
  is_current?: boolean;
  current?: boolean;
}

function isCurrentSession(session: SupplierSession): boolean {
  return Boolean(session.is_current ?? session.current);
}

/** Maps backend roleCode → frontend Role enum */
export const ROLE_CODE_MAP: Record<string, Role> = {
  ROLE_ADMIN: "ADMIN",
  ROLE_DIRECTOR: "DIRECTOR",
  ROLE_MANAGER: "MANAGER",
  ROLE_EMPLOYEE: "EMPLOYEE",
  ROLE_CUSTOMER: "CUSTOMER",
  // Legacy — map Văn thư cũ về Nhân viên
  ROLE_SECRETARY: "EMPLOYEE",
  ADMIN: "ADMIN",
  DIRECTOR: "DIRECTOR",
  MANAGER: "MANAGER",
  SECRETARY: "EMPLOYEE",
  EMPLOYEE: "EMPLOYEE",
  CUSTOMER: "CUSTOMER",
};

function supplierAuthConfig() {
  const token = getSupplierAccessToken();
  if (!token) {
    throw new Error("Phiên Supplier đã hết — vui lòng đăng nhập lại");
  }
  return { headers: { Authorization: `Bearer ${token}` } };
}

function unwrapBody<T = unknown>(body: unknown): T {
  if (body && typeof body === "object" && "data" in (body as object)) {
    return (body as { data: T }).data;
  }
  if (body && typeof body === "object" && "user" in (body as object)) {
    return (body as { user: T }).user;
  }
  return body as T;
}

function pickString(
  source: Record<string, unknown> | null | undefined,
  keys: string[],
): string {
  if (!source) return "";
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" || typeof value === "boolean")
      return String(value);
  }
  return "";
}

function stableMisaImageId(
  row: Record<string, unknown>,
  index: number,
): string {
  const explicit = String(row.id ?? "").trim();
  if (explicit) return explicit;
  const name = String(row.name ?? "Chữ ký MISA").trim();
  const payload = String(
    row.imageBase64 ??
      row.image_base64 ??
      row.filePath ??
      row.file_path ??
      row.imageUrl ??
      row.image_url ??
      "",
  ).trim();
  const key = `${name}::${payload.slice(0, 96)}`;
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return `misa-${index}-${hash.toString(36)}`;
}

function parseMisaSignatureImages(value: unknown): MisaSignatureImage[] {
  if (!value) return [];
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, index) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const pathOrData = String(
        row.filePath ??
          row.file_path ??
          row.imageUrl ??
          row.image_url ??
          row.url ??
          row.image ??
          row.imageBase64 ??
          row.image_base64 ??
          row.base64 ??
          "",
      ).trim();
      if (!pathOrData) return null;

      const isPathOrHttp =
        pathOrData.startsWith("/") ||
        pathOrData.startsWith("http://") ||
        pathOrData.startsWith("https://") ||
        pathOrData.startsWith("data:");

      const normalized = isPathOrHttp
        ? pathOrData
        : pathOrData.replace(/^data:image\/[a-zA-Z+]+;base64,/, "");

      const parsed: MisaSignatureImage = {
        id: stableMisaImageId(row, index),
        name: String(row.name ?? `Chữ ký ${index + 1}`),
        imageBase64: normalized,
      };
      if (normalized.startsWith("/") || normalized.startsWith("http")) {
        parsed.imageUrl = normalized.startsWith("http")
          ? new URL(normalized).pathname
          : normalized;
      }
      const certAlias =
        typeof row.certAlias === "string"
          ? row.certAlias
          : typeof row.cert_alias === "string"
            ? row.cert_alias
            : undefined;
      if (certAlias) parsed.certAlias = certAlias;
      return parsed;
    })
    .filter((item): item is MisaSignatureImage => item !== null);
}

/**
 * Chuẩn hóa ảnh MISA trước khi PATCH Supplier.
 * Shape: [{ id, name, imageBase64, certAlias? }] — imageBase64 là base64 thật.
 */
async function toSupplierMisaImagesPayload(list: MisaSignatureImage[]) {
  return Promise.all(
    list.map(async (item) => {
      let raw = (item.imageBase64 || item.imageUrl || "").trim();
      raw = raw.replace(/^data:image\/[a-zA-Z+]+;base64,/, "");

      // Path cũ / URL → đọc file rồi chuyển base64
      if (
        raw.startsWith("/") ||
        raw.startsWith("http://") ||
        raw.startsWith("https://")
      ) {
        const res = await fetch(raw);
        if (!res.ok) {
          throw new Error("Không tải được ảnh chữ ký để chuyển base64");
        }
        const blob = await res.blob();
        raw = await blobToBase64(blob);
      }

      if (!raw || raw.startsWith("/") || raw.startsWith("http")) {
        throw new Error("Ảnh chữ ký MISA phải là chuỗi base64");
      }

      const row: Record<string, string> = {
        id: item.id,
        name: item.name,
        imageBase64: raw,
      };
      if (item.certAlias) row.certAlias = item.certAlias;
      return row;
    }),
  );
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.replace(/^data:[^;]+;base64,/, "");
      if (!base64) reject(new Error("Không đọc được ảnh"));
      else resolve(base64);
    };
    reader.onerror = () => reject(new Error("Không đọc được ảnh"));
    reader.readAsDataURL(blob);
  });
}

function fileToBase64(file: File): Promise<string> {
  return blobToBase64(file);
}

/** Map Supplier GET /me → object dùng cho ProfilePage */
export function mapSupplierMeToProfile(supplierUser: SupplierUser) {
  const profile =
    supplierUser.profile && typeof supplierUser.profile === "object"
      ? supplierUser.profile
      : {};
  const rawRole = supplierUser.roles?.[0] || "EMPLOYEE";
  const roleObj =
    supplierUser.role && typeof supplierUser.role === "object"
      ? (supplierUser.role as Record<string, unknown>)
      : null;
  const roleCode = String(
    (typeof roleObj?.code === "string" && roleObj.code) || rawRole,
  ).startsWith("ROLE_")
    ? String((typeof roleObj?.code === "string" && roleObj.code) || rawRole)
    : `ROLE_${String((typeof roleObj?.code === "string" && roleObj.code) || rawRole).toUpperCase()}`;
  const roleName =
    (typeof roleObj?.name === "string" && roleObj.name.trim()) ||
    roleCode.replace(/^ROLE_/, "");
  const fullName =
    pickString(profile, [
      "fullName",
      "full_name",
      "name",
      "displayName",
      "display_name",
    ]) ||
    supplierUser.name?.trim() ||
    supplierUser.username ||
    "";
  const email =
    pickString(profile, ["email", "mail"]) || supplierUser.email?.trim() || "";
  const phone = pickString(profile, ["tel", "phone", "phoneNumber", "mobile"]);
  const avatarUrl = pickString(profile, [
    "image",
    "image_url",
    "avatarUrl",
    "avatar_url",
    "avatar",
  ]);
  const signatureImage =
    (typeof supplierUser.signatureImage === "string" &&
      supplierUser.signatureImage.trim()) ||
    (typeof supplierUser.signature_image === "string" &&
      supplierUser.signature_image.trim()) ||
    pickString(profile, ["signatureImage", "signature_image"]) ||
    null;

  const approvalSignatureImage =
    (typeof supplierUser.approvalSignatureImage === "string" &&
      supplierUser.approvalSignatureImage.trim()) ||
    (typeof supplierUser.approval_signature_image === "string" &&
      supplierUser.approval_signature_image.trim()) ||
    pickString(profile, [
      "approvalSignatureImage",
      "approval_signature_image",
    ]) ||
    null;

  const digitalSignatureProvider =
    pickString(supplierUser as unknown as Record<string, unknown>, [
      "digitalSignatureProvider",
      "digital_signature_provider",
    ]) ||
    pickString(profile, [
      "digitalSignatureProvider",
      "digital_signature_provider",
    ]) ||
    null;

  const digitalSignatureUsername =
    pickString(supplierUser as unknown as Record<string, unknown>, [
      "digitalSignatureUsername",
      "digital_signature_username",
    ]) ||
    pickString(profile, [
      "digitalSignatureUsername",
      "digital_signature_username",
    ]) ||
    null;

  const misaSignatureImages = parseMisaSignatureImages(
    supplierUser.misaSignatureImages ??
      supplierUser.misa_signature_images ??
      profile.misaSignatureImages ??
      profile.misa_signature_images,
  );

  const statusRaw =
    pickString(supplierUser as unknown as Record<string, unknown>, [
      "status",
    ]) ||
    pickString(profile, ["status"]) ||
    null;

  return {
    id: Number(supplierUser.id) || supplierUser.id,
    username: supplierUser.username || "",
    fullName,
    displayName:
      pickString(profile, ["displayName", "display_name", "name"]) || fullName,
    email,
    phone: phone || null,
    avatarUrl: avatarUrl || null,
    signatureImage,
    approvalSignatureImage,
    digitalSignatureProvider,
    digitalSignatureUsername,
    digitalSignaturePassword: null as string | null, // /me không trả password
    misaSignatureImages,
    departmentName:
      pickString(profile, [
        "dept_name",
        "departmentName",
        "department_name",
        "deptName",
        "DeptName0",
      ]) ||
      pickString(supplierUser as unknown as Record<string, unknown>, [
        "dept_name",
        "departmentName",
      ]) ||
      null,
    positionName:
      pickString(profile, [
        "job_position_name",
        "positionName",
        "position_name",
        "jobTitleName",
        "JobTitleName0",
        "title",
      ]) ||
      pickString(supplierUser as unknown as Record<string, unknown>, [
        "job_position_name",
        "positionName",
      ]) ||
      null,
    roleCode,
    roleName,
    roles: supplierUser.roles ?? [roleCode],
    status: statusRaw,
    language: supplierUser.language ?? "vi",
    mustChangePassword: Boolean(supplierUser.must_change_password),
    isTwoFactorEnabled: Boolean(supplierUser.is_two_factor_enabled),
    profile,
    Department:
      pickString(profile, ["dept_name", "departmentName", "deptName"]) ||
      pickString(supplierUser as unknown as Record<string, unknown>, [
        "dept_name",
      ])
        ? {
            name:
              pickString(profile, [
                "dept_name",
                "departmentName",
                "deptName",
              ]) ||
              pickString(supplierUser as unknown as Record<string, unknown>, [
                "dept_name",
              ]),
          }
        : null,
    Position:
      pickString(profile, [
        "job_position_name",
        "positionName",
        "jobTitleName",
        "title",
      ]) ||
      pickString(supplierUser as unknown as Record<string, unknown>, [
        "job_position_name",
      ])
        ? {
            name:
              pickString(profile, [
                "job_position_name",
                "positionName",
                "jobTitleName",
                "title",
              ]) ||
              pickString(supplierUser as unknown as Record<string, unknown>, [
                "job_position_name",
              ]),
          }
        : null,
  };
}

let refreshPromise: Promise<string> | null = null;

async function clearServerSession(): Promise<void> {
  try {
    await apiClient.post("/api/v1/auth/session/clear");
  } catch {
    /* cookie HttpOnly vẫn cần server xóa; lỗi mạng thì xóa phần JS được */
  }
  clearAuthTokens();
}

async function refreshSupplierAccessToken(): Promise<string> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const { rememberMe } = loadAuthTokens();
    const res = await apiClient.post("/api/v1/auth/refresh");
    const raw = res.data as Record<string, unknown>;
    const data = (
      raw?.data && typeof raw.data === "object" ? raw.data : raw
    ) as {
      access_token?: string;
      expires_at?: string;
      refresh_expires_at?: string;
    };
    if (!data.access_token) throw new Error("Refresh token thất bại");

    saveAuthTokens({
      token: data.access_token,
      supplierAccessToken: data.access_token,
      accessExpiresAt: data.expires_at ?? null,
      refreshExpiresAt: data.refresh_expires_at ?? null,
      rememberMe,
    });
    return data.access_token;
  })();

  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

// Attach Supplier Bearer token; refresh once on 401 then retry.
supplierAuthClient.interceptors.request.use((config) => {
  const token = getSupplierAccessToken();
  if (token && !config.headers?.Authorization) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

supplierAuthClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error?.response?.status;
    const body = error?.response?.data as
      | {
          code?: string;
          message?: string;
          error?: { code?: string };
          details?: { must_change_password?: boolean };
        }
      | undefined;
    const errorCode = body?.code || body?.error?.code || "";
    if (status === 403 && (errorCode === "PASSWORD_CHANGE_REQUIRED" || body?.details?.must_change_password)) {
      const { user, setUser } = useAuthStore.getState();
      if (user && !user.mustChangePassword) {
        setUser({ ...user, mustChangePassword: true });
      }
      return Promise.reject(error);
    }
    if (status === 403 && errorCode === "TOKEN_APP_MISMATCH") {
      void clearServerSession().finally(() => redirectToGatewayLogin());
      return Promise.reject(error);
    }
    const refreshMessage = String(body?.message ?? "");
    if (status === 401 && /refresh reuse/i.test(refreshMessage)) {
      void clearServerSession().finally(() => redirectToGatewayLogin());
      return Promise.reject(error);
    }

    const original = error?.config as
      | { _retry?: boolean; headers?: Record<string, string>; url?: string }
      | undefined;
    const url = String(original?.url ?? "");
    // Không refresh khi chính các API auth đang fail (tránh vòng lặp / lỗi logout)
    const isAuthBootstrap =
      /\/(refresh|login|forgot-password|reset-password|logout|logout-all|leave-app|gateway\/logout)$/i.test(
        url,
      );

    if (status === 401 && original?._retry) {
      void clearServerSession().finally(() => redirectToGatewayLogin());
      return Promise.reject(error);
    }

    if (status === 401 && original && !original._retry && !isAuthBootstrap) {
      original._retry = true;
      try {
        const nextToken = await refreshSupplierAccessToken();
        original.headers = {
          ...(original.headers ?? {}),
          Authorization: `Bearer ${nextToken}`,
        };
        return supplierAuthClient.request(original);
      } catch {
        void clearServerSession().finally(() => redirectToGatewayLogin());
      }
    }
    return Promise.reject(error);
  },
);

const authService = {
  /** Đăng nhập local — giữ để tương thích; SSO là luồng chính */
  login: (username: string, password: string): Promise<any> =>
    apiClient
      .post("/api/v1/auth/login", { username, password })
      .then((r) => r.data),

  /** Đổi mã SSO Supplier thành phiên đăng nhập B-Office */
  ssoExchange: (
    code: string,
    options?: { remember_me?: boolean; device_label?: string },
  ): Promise<any> =>
    apiClient
      .post("/api/v1/auth/sso/exchange", {
        code,
        device_label: options?.device_label ?? "B-Office Web",
      })
      .then((r) => r.data),

  /** POST Auth Gateway sso-switch — chuyển sang app khác bằng phiên SSO hiện tại */
  ssoSwitch: (
    appCode: SsoSwitchAppCode,
    options?: { redirect_path?: string },
  ): Promise<SsoSwitchResponse> =>
    supplierAuthClient
      .post(
        resolveSupplierSsoSwitchUrl(),
        {
          app_code: appCode,
          ...(safeRelativePath(options?.redirect_path)
            ? { redirect_path: safeRelativePath(options?.redirect_path) }
            : {}),
        },
        supplierAuthConfig(),
      )
      .then((r) => {
        const body = unwrapBody<SsoSwitchResponse>(r.data);
        if (!body?.redirect_url) {
          throw new Error("Máy chủ SSO chưa trả về đường dẫn chuyển hệ thống");
        }
        return body;
      }),

  /** GET /api/auth/me */
  getMe: async (): Promise<SupplierUser> => {
    const revisionAtFetch = currentThemeRevision();
    // F5: nếu access token hết hạn nhưng còn refresh → gia hạn trước
    if (!isSupplierAccessTokenFresh()) {
      try {
        await refreshSupplierAccessToken();
      } catch {
        /* để /me tự 401 + interceptor xử lý */
      }
    }

    const res = await supplierAuthClient.get(
      "/api/auth/me",
      supplierAuthConfig(),
    );
    const body = res.data as {
      user?: SupplierUser;
      data?: { user?: SupplierUser } | SupplierUser;
    };
    const nested =
      body?.data && typeof body.data === "object" && "user" in body.data
        ? body.data.user
        : (body?.data as SupplierUser | undefined);
    const user = body?.user
      ? body.user
      : nested && typeof nested === "object"
        ? nested
        : (body as SupplierUser);
    applyServerUserTheme(res.data, revisionAtFetch);
    return user;
  },

  /**
   * @deprecated Hồ sơ đọc từ Supplier /me — giữ hàm để tương thích chỗ cũ, luôn trả null.
   */
  getLocalOrgProfile: async (): Promise<{
    departmentName?: string | null;
    positionName?: string | null;
    bravoDepartmentNames?: string[] | null;
    bravoJobTitleName?: string | null;
    Department?: { name?: string } | null;
    Position?: { name?: string } | null;
  } | null> => null,

  /** Hồ sơ cá nhân — luôn lấy từ Supplier /me, không đọc localStorage */
  getProfile: async () => {
    const me = await authService.getMe();
    return mapSupplierMeToProfile(me);
  },

  /** PATCH Supplier /api/auth/profile */
  updateProfile: async (data: UpdateProfilePayload) => {
    const current = await authService.getProfile();
    const email = String(data.email ?? current.email ?? "").trim();
    const name = String(
      data.name ??
        data.fullName ??
        data.displayName ??
        current.fullName ??
        current.displayName ??
        "",
    ).trim();
    const tel = String(data.tel ?? data.phone ?? current.phone ?? "").trim();

    // Supplier validate field `image` bằng rule file ảnh → phải multipart, không gửi path string.
    if (data.imageFile instanceof File) {
      const unsafeErr = await validateUploadFile(data.imageFile);
      if (unsafeErr) throw new Error(unsafeErr);
      const form = new FormData();
      form.append("email", email);
      form.append("name", name);
      form.append("tel", tel);
      form.append("image", data.imageFile);
      if (data.signatureImage !== undefined && data.signatureImage !== null) {
        form.append("signature_image", data.signatureImage);
      }
      if (
        data.approvalSignatureImage !== undefined &&
        data.approvalSignatureImage !== null
      ) {
        form.append("approval_signature_image", data.approvalSignatureImage);
      }

      await supplierAuthClient.patch("/api/auth/profile", form, {
        headers: {
          Authorization: `Bearer ${getSupplierAccessToken()}`,
          // Để axios tự set multipart boundary — không set Content-Type tay
        },
        transformRequest: [
          (body, headers) => {
            if (body instanceof FormData && headers) {
              delete headers["Content-Type"];
            }
            return body;
          },
        ],
      });
      return authService.getProfile();
    }

    const payload: Record<string, unknown> = { email, name, tel };

    // Không gửi `image` dạng string/path — Supplier sẽ báo "phải là ảnh".
    // Field ký số: snake_case khớp Supplier DigitalSignatureRule /me.
    if (data.signatureImage !== undefined) {
      payload.signature_image = data.signatureImage;
    }
    if (data.approvalSignatureImage !== undefined) {
      payload.approval_signature_image = data.approvalSignatureImage;
    }
    if (data.digitalSignatureProvider !== undefined) {
      payload.digital_signature_provider = data.digitalSignatureProvider;
    }
    if (data.digitalSignatureUsername !== undefined) {
      payload.digital_signature_username = data.digitalSignatureUsername;
    }
    if (
      data.digitalSignaturePassword !== undefined &&
      data.digitalSignaturePassword !== null &&
      String(data.digitalSignaturePassword).trim()
    ) {
      payload.digital_signature_password = String(
        data.digitalSignaturePassword,
      ).trim();
    }
    // Supplier DigitalSignatureRule: misa_signature_images bắt buộc và phải là chuỗi JSON.
    const misaSource =
      data.misaSignatureImages !== undefined
        ? (data.misaSignatureImages ?? [])
        : (current.misaSignatureImages ?? []);
    const misaItems = await toSupplierMisaImagesPayload(misaSource);
    payload.misa_signature_images = JSON.stringify(misaItems);

    await supplierAuthClient.patch(
      "/api/auth/profile",
      payload,
      supplierAuthConfig(),
    );
    return authService.getProfile();
  },

  /** POST /api/auth/change-password */
  changePassword: (currentPassword: string, newPassword: string) =>
    supplierAuthClient
      .post(
        "/api/auth/change-password",
        {
          current_password: currentPassword,
          new_password: newPassword,
          new_password_confirmation: newPassword,
        },
        supplierAuthConfig(),
      )
      .then((r) => r.data),

  /** POST /api/auth/refresh */
  refreshSession: refreshSupplierAccessToken,

  /**
   * POST /api/auth/leave-app — rời app, giữ Gateway session, về picker.
   * Khác logout: không kết thúc phiên Gateway.
   */
  leaveApp: async () => {
    try {
      const token = getSupplierAccessToken();
      if (token) {
        await supplierAuthClient.post(
          "/api/auth/leave-app",
          {},
          { headers: { Authorization: `Bearer ${token}` } },
        );
      }
    } catch {
      /* vẫn clear + về picker */
    } finally {
      await clearServerSession();
      redirectToGatewayPicker();
    }
  },

  /**
   * POST /api/auth/logout — hủy phiên app và mọi gateway session.
   * Không gọi leave-app. Cookie HttpOnly xóa qua server app.
   */
  logout: async () => {
    const token = getSupplierAccessToken();
    try {
      if (token) {
        await supplierAuthClient.post(
          "/api/auth/logout",
          {},
          { headers: { Authorization: `Bearer ${token}` } },
        );
      }
    } catch {
      /* ignore — token có thể đã hết hạn */
    } finally {
      await clearServerSession();
    }
  },

  /** POST /api/auth/logout-all — thu hồi mọi phiên (kể cả hiện tại) */
  logoutAll: async () => {
    try {
      const token = getSupplierAccessToken();
      if (token) {
        await supplierAuthClient.post(
          "/api/auth/logout-all",
          {},
          { headers: { Authorization: `Bearer ${token}` } },
        );
      }
    } catch {
      /* ignore */
    } finally {
      await clearServerSession();
    }
  },

  /** GET /api/auth/sessions */
  getSessions: async (): Promise<SupplierSession[]> => {
    const res = await supplierAuthClient.get(
      "/api/auth/sessions",
      supplierAuthConfig(),
    );
    const body = unwrapBody<
      SupplierSession[] | { sessions?: SupplierSession[] }
    >(res.data);
    let list: SupplierSession[] = [];
    if (Array.isArray(body)) list = body;
    else if (body && typeof body === "object" && Array.isArray(body.sessions)) {
      list = body.sessions;
    }
    return list.map((s) => ({
      ...s,
      is_current: isCurrentSession(s),
    }));
  },

  /** DELETE /api/auth/sessions/{id} */
  deleteSession: (sessionId: number | string) =>
    supplierAuthClient
      .delete(`/api/auth/sessions/${sessionId}`, supplierAuthConfig())
      .then((r) => r.data),

  /** PATCH /api/auth/language */
  updateLanguage: (language: "vi" | "en") =>
    supplierAuthClient
      .patch("/api/auth/language", { language }, supplierAuthConfig())
      .then((r) => r.data),

  /** POST /api/auth/2fa/setup — tạo secret + otpauth_url (chưa bật đến khi confirm) */
  setupTwoFactor: async () => {
    const res = await supplierAuthClient.post(
      "/api/auth/2fa/setup",
      {},
      supplierAuthConfig(),
    );
    const d = unwrapBody<Record<string, unknown>>(res.data) as Record<
      string,
      unknown
    >;
    const pick = (keys: string[]) => {
      for (const k of keys) {
        const v = d?.[k];
        if (typeof v === "string" && v.trim()) return v.trim();
      }
      return undefined;
    };
    const codes = d?.recovery_codes ?? d?.backup_codes;
    return {
      secret: pick(["secret", "totp_secret", "manual_entry_key"]),
      qrCodeUrl: pick(["qr_code_url", "qr_url", "qr_code", "qr_image_url"]),
      qrCodeSvg: pick(["qr_code_svg", "qr_svg"]),
      otpauthUrl: pick(["otpauth_url", "provisioning_uri", "otp_auth_url"]),
      recoveryCodes: Array.isArray(codes) ? codes.map(String) : undefined,
    };
  },

  /** POST /api/auth/2fa/confirm — body: { code } */
  confirmTwoFactor: (code: string) =>
    supplierAuthClient
      .post(
        "/api/auth/2fa/confirm",
        { code: code.trim() },
        supplierAuthConfig(),
      )
      .then((r) => unwrapBody(r.data)),

  /** POST /api/auth/2fa/disable — body: { password, totp_code } */
  disableTwoFactor: (password: string, totpCode: string) =>
    supplierAuthClient
      .post(
        "/api/auth/2fa/disable",
        { password, totp_code: totpCode.trim() },
        supplierAuthConfig(),
      )
      .then((r) => unwrapBody(r.data)),

  /** Trạng thái 2FA từ GET /me */
  getTwoFactorStatus: async (): Promise<boolean> => {
    const me = await authService.getMe();
    return Boolean(me.is_two_factor_enabled);
  },

  forgotPassword: (email: string) =>
    apiClient
      .post("/api/v1/auth/forgot-password", { email })
      .then((r) => r.data),

  verifyOtp: (payload: { email: string; otp: string }) =>
    apiClient.post("/api/v1/auth/verify-otp", payload).then((r) => r.data),

  resetPassword: (payload: any) =>
    apiClient.post("/api/v1/auth/reset-password", payload).then((r) => r.data),

  getMyPermissions: (): Promise<string[]> =>
    apiClient.get("/api/v1/auth/my-permissions").then((r) => {
      const body = r.data;
      if (Array.isArray(body)) return body;
      if (Array.isArray(body?.data)) return body.data;
      return [];
    }),

  /**
   * Đồng bộ dept_id / row_id_job_position từ Supplier /me → user_org (B-Office).
   * Gắn position_id local để luồng ký & Số NV chức danh khớp.
   */
  syncSupplierOrg: (profile: Record<string, unknown>) => {
    const deptIdRaw = profile.dept_id ?? profile.deptId;
    const deptId =
      deptIdRaw != null && Number.isFinite(Number(deptIdRaw))
        ? Number(deptIdRaw)
        : undefined;
    const payload: Record<string, unknown> = {};
    if (deptId != null && deptId > 0) payload.dept_id = deptId;
    const deptName = String(
      profile.dept_name ?? profile.departmentName ?? "",
    ).trim();
    if (deptName) payload.dept_name = deptName;
    const rowId = String(
      profile.row_id_job_position ?? profile.rowId_JobPosition0 ?? "",
    ).trim();
    if (rowId) payload.row_id_job_position = rowId;
    const jobTitle = String(
      profile.job_position_name ?? profile.jobPositionName ?? "",
    ).trim();
    if (jobTitle) payload.job_position_name = jobTitle;
    if (Object.keys(payload).length === 0) {
      return Promise.resolve(null);
    }
    return apiClient
      .post("/api/v1/auth/sync-supplier-org", payload)
      .then((r) => r.data);
  },

  /** Cấu hình ký số — đọc từ Supplier GET /me + credential E-Office (hasPassword) */
  getDigitalSignatureConfig: async () => {
    const profile = await authService.getProfile();
    let hasPassword = false;
    let eofficeUsername: string | null = null;
    let eofficeProvider: string | null = null;
    try {
      const local = await apiClient
        .get("/api/v1/users/me/digital-signature-config")
        .then((r) => r.data?.data ?? r.data);
      hasPassword = Boolean(local?.hasPassword);
      eofficeUsername = local?.username ?? null;
      eofficeProvider = local?.provider ?? null;
    } catch {
      /* E-Office chưa có credential — vẫn dùng Supplier */
    }
    return {
      provider: profile.digitalSignatureProvider || eofficeProvider || null,
      username: profile.digitalSignatureUsername || eofficeUsername || null,
      hasPassword,
      misaSignatureImages: profile.misaSignatureImages ?? [],
    };
  },

  /**
   * Cấu hình ký số — PATCH Supplier /profile + lưu credential E-Office (auto-login khi ký).
   */
  updateDigitalSignatureConfig: async (
    provider: string,
    username: string,
    password?: string,
  ) => {
    const payload: UpdateProfilePayload = {
      digitalSignatureProvider: provider,
      digitalSignatureUsername: username,
    };
    if (password?.trim()) {
      payload.digitalSignaturePassword = password.trim();
    }
    const profile = await authService.updateProfile(payload);
    try {
      await apiClient.post("/api/v1/users/me/digital-signature-config", {
        provider,
        username,
        ...(password?.trim() ? { password: password.trim() } : {}),
      });
    } catch {
      /* Không chặn nếu E-Office lỗi — Supplier đã lưu */
    }
    return profile;
  },

  /** Danh sách ảnh chữ ký MISA từ Supplier /me */
  listMisaSignatureImages: async (): Promise<MisaSignatureImage[]> => {
    const profile = await authService.getProfile();
    return profile.misaSignatureImages ?? [];
  },

  /** Thêm/cập nhật ảnh chữ ký MISA — PATCH Supplier /profile (imageBase64 thật) */
  upsertMisaSignatureImage: async (
    file: File,
    name?: string,
    certAlias?: string,
    replaceId?: string,
  ): Promise<MisaSignatureImage[]> => {
    const unsafeErr = await validateUploadFile(file);
    if (unsafeErr) throw new Error(unsafeErr);
    const imageBase64 = await fileToBase64(file);
    const current = await authService.listMisaSignatureImages();
    const next = replaceId
      ? current.filter((item) => item.id !== replaceId)
      : [...current];
    next.push({
      id: replaceId || `misa-${Date.now()}`,
      name: name?.trim() || `Chữ ký MISA ${next.length + 1}`,
      imageBase64,
      certAlias: certAlias || undefined,
    });
    const updated = await authService.updateProfile({
      misaSignatureImages: next,
    });
    return updated.misaSignatureImages ?? next;
  },

  /** Xóa ảnh chữ ký MISA — PATCH Supplier /profile + đồng bộ B-Office local */
  deleteMisaSignatureImage: async (
    id: string,
    currentList?: MisaSignatureImage[],
  ): Promise<MisaSignatureImage[]> => {
    const current =
      currentList ?? (await authService.listMisaSignatureImages());
    const next = current.filter((item) => item.id !== id);
    if (next.length === current.length) {
      throw new Error("Không tìm thấy ảnh chữ ký để xóa");
    }

    await authService.updateProfile({
      misaSignatureImages: next,
    });

    // Best-effort: xóa mirror local B-Office (id có thể khác nếu tạo từ luồng cũ)
    try {
      await signatureService.deleteMisaSignatureImage(id);
    } catch {
      try {
        const local = await signatureService.listMyMisaSignatureImages();
        const localItems = Array.isArray(local?.data)
          ? local.data
          : Array.isArray(local)
            ? local
            : [];
        const target = current.find((item) => item.id === id);
        const match = localItems.find(
          (row: { id?: string; name?: string }) =>
            row.id === id || (target?.name && row.name === target.name),
        );
        if (match?.id) {
          await signatureService.deleteMisaSignatureImage(match.id);
        }
      } catch {
        /* B-Office chưa có bản mirror — bỏ qua */
      }
    }

    // Supplier /me đôi khi trả dữ liệu cũ ngay sau PATCH — UI dùng danh sách đã tính
    return next;
  },

  /** Helper: map Supplier user → frontend User (sau SSO) */
  mapSupplierUser: mapBackendAuthUser,
};

export default authService;
