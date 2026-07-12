/**
 * Auth Service — wraps POST /api/v1/auth/login and related endpoints
 */
import apiClient from './apiClient';
import type { Role } from '@/types';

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

export interface UpdateProfilePayload {
  displayName?: string;
  phone?: string;
  avatarUrl?: string;
}

/** Maps backend roleCode → frontend Role enum */
export const ROLE_CODE_MAP: Record<string, Role> = {
  ROLE_ADMIN: 'ADMIN',
  ROLE_DIRECTOR: 'DIRECTOR',
  ROLE_MANAGER: 'MANAGER',
  ROLE_SECRETARY: 'SECRETARY',
  ROLE_EMPLOYEE: 'EMPLOYEE',
};

const authService = {
  /** Đăng nhập — trả về { accessToken, user } */
  login: (username: string, password: string): Promise<any> =>
    apiClient
      .post('/api/v1/auth/login', { username, password })
      .then(r => r.data),

  /** Đổi mã SSO Supplier thành token B-Office */
  ssoExchange: (code: string): Promise<any> =>
    apiClient
      .post('/api/v1/auth/sso/exchange', { code })
      .then(r => r.data),

  /** Lấy thông tin cá nhân (profile) */
  getProfile: () =>
    apiClient.get('/api/v1/auth/profile').then(r => {
      const body = r.data;
      // Backend trả { message, data: safeUser }
      return body?.data ?? body;
    }),

  /** Cập nhật thông tin cá nhân */
  updateProfile: (data: UpdateProfilePayload) =>
    apiClient.put('/api/v1/auth/profile', data).then(r => {
      const body = r.data;
      return body?.data ?? body;
    }),

  /** Đổi mật khẩu */
  changePassword: (currentPassword: string, newPassword: string) =>
    apiClient
      .post('/api/v1/auth/change-password', { currentPassword, newPassword })
      .then(r => r.data),

  /** Quên mật khẩu - gửi OTP */
  forgotPassword: (email: string) =>
    apiClient.post('/api/v1/auth/forgot-password', { email }).then(r => r.data),

  /** Xác thực mã OTP trước khi nhập mật khẩu mới */
  verifyOtp: (payload: { email: string; otp: string }) =>
    apiClient.post('/api/v1/auth/verify-otp', payload).then(r => r.data),

  /** Đặt lại mật khẩu với OTP */
  resetPassword: (payload: any) =>
    apiClient.post('/api/v1/auth/reset-password', payload).then(r => r.data),

  /** Lấy danh sách permission codes của user đang đăng nhập */
  getMyPermissions: (): Promise<string[]> =>
    apiClient.get('/api/v1/auth/my-permissions').then(r => {
      const body = r.data;
      if (Array.isArray(body)) return body;
      if (Array.isArray(body?.data)) return body.data;
      return [];
    }),

  /** Lấy cấu hình chữ ký số */
  getDigitalSignatureConfig: () =>
    apiClient.get('/api/v1/users/me/digital-signature-config').then(r => {
      const body = r.data;
      return body?.data ?? body;
    }),

  /** Cập nhật cấu hình chữ ký số */
  updateDigitalSignatureConfig: (provider: string, username: string, password?: string) =>
    apiClient.post('/api/v1/users/me/digital-signature-config', { provider, username, password }).then(r => {
      const body = r.data;
      return body?.data ?? body;
    }),
};

export default authService;
