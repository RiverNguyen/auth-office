/**
 * Users Service
 * API: /api/v1/users
 * Path id = username (UserOrg PK)
 */
import apiClient from "./apiClient";

export interface BackendUser {
  /** Username (UserOrg PK); backend may also echo as `username`. */
  id: string;
  username: string;
  fullName: string;
  displayName?: string;
  email: string;
  phone?: string;
  employeeCode?: string;
  status: "active" | "inactive" | "locked";
  createdAt?: string;
  birthDate?: string;
  hometown?: string;
  joinDate?: string;
  notificationPhone?: string;
  usbTokenCode?: string;
  caPhone?: string;
  certActivated?: boolean;
  Role?: { id: number; name: string; code: string };
  permissions?: string[];
  Department?: { id: number; name: string; code?: string };
  Position?: { id: number; name: string; code?: string; level?: number };
  departmentId?: number;
  bravoDepartmentIds?: number[];
  bravoDepartmentNames?: string[];
  bravoJobTitleName?: string;
  /** Bravo B20HrmOther RowId (CVU…) — từ đồng bộ nhân sự. */
  bravoJobPositionRowId?: string;
  DepartmentManaged?: { id: number; name: string }[];
  bravoId?: number;
  hasLocalAccount?: boolean;
  source?: "bravo" | "local";
}

export interface UserListResponse {
  data: BackendUser[];
  metadata: { total: number; page: number; limit: number; totalPages: number };
}

export interface CreateUserPayload {
  employeeCode?: string;
  fullName: string;
  displayName?: string;
  username: string;
  email: string;
  /** Optional — UserOrg has no local password; kept for API compat */
  password?: string;
  phone?: string;
  departmentId?: number | null;
  bravoDepartmentIds?: number[];
  positionId?: number | null;
  roleId?: number;
  status?: "active" | "inactive";
  birthDate?: string;
  hometown?: string;
  joinDate?: string;
  notificationPhone?: string;
  usbTokenCode?: string;
  caPhone?: string;
  certActivated?: boolean;
}

export interface UpdateUserPayload {
  fullName?: string;
  displayName?: string;
  email?: string;
  phone?: string;
  departmentId?: number | null;
  bravoDepartmentIds?: number[];
  positionId?: number | null;
  roleId?: number;
  status?: "active" | "inactive";
  birthDate?: string;
  hometown?: string;
  joinDate?: string;
  notificationPhone?: string;
  usbTokenCode?: string;
  caPhone?: string;
  certActivated?: boolean;
}

function userPathId(id: string | number): string {
  return encodeURIComponent(String(id));
}

const userService = {
  /** Danh sách người dùng — phân trang */
  getUsers: (params?: {
    page?: number;
    limit?: number;
    search?: string;
    roleId?: number;
    departmentId?: number;
    positionId?: number;
  }) =>
    apiClient.get("/api/v1/users", { params }).then((r) => {
      const body = r.data;
      // Support multiple backend response shapes:
      // A) { message, data: BackendUser[], metadata }
      // B) { statusCode, message, data: { data: BackendUser[], metadata } }
      // C) BackendUser[]
      const inner =
        body?.data?.data && body?.data?.metadata
          ? body.data
          : body?.data && body?.metadata
            ? body
            : (body?.data ?? body);
      return {
        data: (Array.isArray(inner)
          ? inner
          : (inner?.data ?? [])) as BackendUser[],
        metadata: inner?.metadata ?? {
          total: 0,
          page: 1,
          limit: 20,
          totalPages: 1,
        },
      } as UserListResponse;
    }),

  /** Chi tiết người dùng (id = username) */
  getUser: (id: string | number) =>
    apiClient.get(`/api/v1/users/${userPathId(id)}`).then((r) => {
      const body = r.data;
      return body?.data ?? body;
    }),

  /** Tạo người dùng mới */
  createUser: (data: CreateUserPayload) =>
    apiClient.post("/api/v1/users", data).then((r) => r.data),

  /** Cập nhật thông tin người dùng (id = username) */
  updateUser: (id: string | number, data: UpdateUserPayload) =>
    apiClient.put(`/api/v1/users/${userPathId(id)}`, data).then((r) => r.data),

  /** Xóa người dùng (soft delete) */
  deleteUser: (id: string | number) =>
    apiClient.delete(`/api/v1/users/${userPathId(id)}`).then((r) => r.data),

  /** Khóa tài khoản */
  lockUser: (id: string | number) =>
    apiClient.put(`/api/v1/users/${userPathId(id)}/lock`),

  /** Mở khóa tài khoản */
  unlockUser: (id: string | number) =>
    apiClient.put(`/api/v1/users/${userPathId(id)}/unlock`),

  /** Đặt lại mật khẩu (legacy endpoint; may be no-op on UserOrg) */
  resetPassword: (id: string | number, newPassword: string) =>
    apiClient.put(`/api/v1/users/${userPathId(id)}/reset-password`, {
      newPassword,
    }),

  /** Xuất Excel */
  exportUsers: () =>
    apiClient
      .get("/api/v1/users/export", { responseType: "blob" })
      .then((r) => r.data),

  /** Đồng bộ tài khoản từ Bravo */
  syncBravoAccounts: () =>
    apiClient.post("/api/v1/users/sync-bravo-accounts").then((r) => r.data),

  /** Nhập Excel */
  importUsers: (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return apiClient
      .post("/api/v1/users/import", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then((r) => r.data);
  },
};

export default userService;
