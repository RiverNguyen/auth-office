/**
 * Permissions Service — /api/v1/permissions
 */
import apiClient from './apiClient';

export interface Permission {
  id: number;
  code: string;
  name: string;
  module: string;
}

export interface RoleMatrixEntry {
  roleId: number;
  roleName: string;
  roleCode: string;
  isSystem: boolean;
  permissionIds: number[];
}

export interface PermissionMatrix {
  permissions: Permission[];
  matrix: RoleMatrixEntry[];
}

/** Quyền riêng một người: grants = cho thêm ngoài vai trò, denies = chặn dù vai trò có */
export interface UserPermissionOverrides {
  username: string;
  role: { id: number; name: string; code: string };
  rolePermissionIds: number[];
  grants: number[];
  denies: number[];
}

const permissionService = {
  getAll: () =>
    apiClient.get('/api/v1/permissions').then(r => (r.data?.data ?? r.data) as Permission[]),

  getMatrix: () =>
    apiClient.get('/api/v1/permissions/matrix').then(r => (r.data?.data ?? r.data) as PermissionMatrix),

  getUserOverrides: (username: string) =>
    apiClient
      .get(`/api/v1/permissions/users/${encodeURIComponent(username)}`)
      .then(r => (r.data?.data ?? r.data) as UserPermissionOverrides),

  setUserOverrides: (username: string, grants: number[], denies: number[]) =>
    apiClient
      .put(`/api/v1/permissions/users/${encodeURIComponent(username)}`, { grants, denies })
      .then(r => r.data),

  assign: (roleId: number, permissionIds: number[]) =>
    apiClient.post('/api/v1/permissions/assign', { roleId, permissionIds }).then(r => r.data),
};

export default permissionService;
