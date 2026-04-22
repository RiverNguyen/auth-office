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

const permissionService = {
  getAll: () =>
    apiClient.get('/api/v1/permissions').then(r => (r.data?.data ?? r.data) as Permission[]),

  getMatrix: () =>
    apiClient.get('/api/v1/permissions/matrix').then(r => (r.data?.data ?? r.data) as PermissionMatrix),

  assign: (roleId: number, permissionIds: number[]) =>
    apiClient.post('/api/v1/permissions/assign', { roleId, permissionIds }).then(r => r.data),
};

export default permissionService;
