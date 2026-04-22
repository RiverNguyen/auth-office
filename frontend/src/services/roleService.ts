/**
 * Roles Service — /api/v1/roles
 */
import apiClient from './apiClient';

export interface Role {
  id: number;
  code: string;
  name: string;
  description?: string;
  isSystem: boolean;
  status: string;
  branchId?: number;
  createdAt: string;
  updatedAt: string;
  _count?: { Users: number; RolePermissions: number };
}

const roleService = {
  getRoles: () =>
    apiClient.get('/api/v1/roles').then(r => (r.data?.data ?? r.data) as Role[]),

  getRoleById: (id: number) =>
    apiClient.get(`/api/v1/roles/${id}`).then(r => r.data?.data ?? r.data),

  createRole: (data: { code: string; name: string; description?: string; isSystem?: boolean }) =>
    apiClient.post('/api/v1/roles', data).then(r => r.data?.data ?? r.data),

  updateRole: (id: number, data: { name: string; description?: string }) =>
    apiClient.put(`/api/v1/roles/${id}`, data).then(r => r.data?.data ?? r.data),

  deleteRole: (id: number) =>
    apiClient.delete(`/api/v1/roles/${id}`).then(r => r.data),
};

export default roleService;
