/**
 * Users Service
 * API: /api/v1/users
 */
import apiClient from "./apiClient";

export interface BackendUser {
  id: number;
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
  employeeCode: string;
  fullName: string;
  displayName?: string;
  username: string;
  email: string;
  password: string;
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

  /** Chi tiết người dùng */
  getUser: (id: number) =>
    apiClient.get(`/api/v1/users/${id}`).then((r) => {
      // Backend trả shape: { message, data: safeUser }
      const body = r.data;
      return body?.data ?? body;
    }),

  /** Tạo người dùng mới */
  createUser: (data: CreateUserPayload) =>
    apiClient.post("/api/v1/users", data).then((r) => r.data),

  /** Cập nhật thông tin người dùng */
  updateUser: (id: number, data: UpdateUserPayload) =>
    apiClient.put(`/api/v1/users/${id}`, data).then((r) => r.data),

  /** Xóa người dùng (soft delete) */
  deleteUser: (id: number) =>
    apiClient.delete(`/api/v1/users/${id}`).then((r) => r.data),

  /** Khóa tài khoản */
  lockUser: (id: number) => apiClient.put(`/api/v1/users/${id}/lock`),

  /** Mở khóa tài khoản */
  unlockUser: (id: number) => apiClient.put(`/api/v1/users/${id}/unlock`),

  /** Đặt lại mật khẩu */
  resetPassword: (id: number, newPassword: string) =>
    apiClient.put(`/api/v1/users/${id}/reset-password`, { newPassword }),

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
