import apiClient from './apiClient';

export type Role =
  | 'ADMIN'
  | 'DIRECTOR'
  | 'MANAGER'
  | 'SECRETARY'
  | 'EMPLOYEE';

export const ROLE_CODE_MAP: Record<string, Role> = {
  ROLE_ADMIN: 'ADMIN',
  ROLE_DIRECTOR: 'DIRECTOR',
  ROLE_MANAGER: 'MANAGER',
  ROLE_SECRETARY: 'SECRETARY',
  ROLE_EMPLOYEE: 'EMPLOYEE',
};

export interface BackendAuthUser {
  id: number;
  username: string;
  fullName: string;
  email: string;
  branchId: number;
  roleCode: string;
  roleName: string;
  displayName?: string | null;
  phone?: string | null;
  avatarUrl?: string | null;
  departmentName?: string | null;
  positionName?: string | null;
  mustChangePassword: boolean;
}

export interface LoginResponse {
  accessToken: string;
  user: BackendAuthUser;
}

export interface MobileAuthUser {
  id: string;
  employeeId: string;
  fullName: string;
  email: string;
  displayName?: string;
  phone?: string;
  avatar?: string;
  avatarUrl?: string;
  branchId: number;
  role: Role;
  roleName: string;
  departmentName?: string;
  positionName?: string;
  isActive: boolean;
}

export interface UpdateProfilePayload {
  displayName?: string;
  phone?: string;
  avatarUrl?: string;
}

const authService = {
  login: async (username: string, password: string): Promise<LoginResponse> => {
    const body = await apiClient
      .post('/api/v1/auth/login', { username, password })
      .then((r) => r.data);

    // Backend thường trả về wrapper: { statusCode, message, data: { accessToken, user } }
    const payload = body?.data ?? body;
    const accessToken = payload?.accessToken;
    const user = payload?.user;

    if (!accessToken || !user) {
      const message =
        body?.message ??
        payload?.message ??
        'Đăng nhập thất bại (phản hồi không hợp lệ)';
      throw new Error(
        Array.isArray(message) ? message.join(', ') : String(message),
      );
    }

    return { accessToken, user } as LoginResponse;
  },

  getMyPermissions: (): Promise<string[]> =>
    apiClient
      .get('/api/v1/auth/my-permissions')
      .then((r) => {
        const body = r.data;
        return Array.isArray(body) ? body : body?.data ?? body;
      }),

  getProfile: (): Promise<BackendAuthUser> =>
    apiClient
      .get('/api/v1/auth/profile')
      .then((r) => {
        const body = r.data;
        const raw = (body?.data ?? body);
        // Map nested Prisma objects to flat BackendAuthUser interface if needed
        return {
          ...raw,
          roleCode: raw.roleCode || raw.Role?.code,
          roleName: raw.roleName || raw.Role?.name,
          departmentName: raw.departmentName || raw.Department?.name,
          positionName: raw.positionName || raw.Position?.name,
        } as BackendAuthUser;
      }),

  updateProfile: (payload: UpdateProfilePayload): Promise<BackendAuthUser> =>
    apiClient
      .put('/api/v1/auth/profile', payload)
      .then((r) => {
        const body = r.data;
        const raw = (body?.data ?? body);
        return {
          ...raw,
          roleCode: raw.roleCode || raw.Role?.code,
          roleName: raw.roleName || raw.Role?.name,
          departmentName: raw.departmentName || raw.Department?.name,
          positionName: raw.positionName || raw.Position?.name,
        } as BackendAuthUser;
      }),

  changePassword: (currentPassword: string, newPassword: string): Promise<void> =>
    apiClient
      .post('/api/v1/auth/change-password', { currentPassword, newPassword })
      .then(() => undefined),
};

export default authService;

