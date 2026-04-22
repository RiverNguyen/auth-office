/**
 * Department Groups Service
 * API: /api/v1/department-groups
 */
import apiClient from './apiClient';

export interface DepartmentGroupMemberUser {
  id: number;
  fullName: string;
  username: string;
  avatarUrl?: string;
  roleId?: number;
}

export interface DepartmentGroup {
  id: number;
  branchId: number;
  departmentId: number;
  code: string;
  name: string;
  tone: string;
  status: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  Department?: { id: number; name: string; code: string };
  Members?: { id: number; userId: number; User: DepartmentGroupMemberUser }[];
  _count?: { Members: number };
}

export interface DepartmentGroupPayload {
  departmentId: number;
  code: string;
  name: string;
  tone?: string;
  sortOrder?: number;
  status?: string;
  memberUserIds?: number[];
}

const departmentGroupService = {
  getGroups: (params?: { departmentId?: number }) =>
    apiClient.get('/api/v1/department-groups', { params }).then((r) => {
      const body = r.data;
      return (body?.data ?? body ?? []) as DepartmentGroup[];
    }),

  createGroup: (dto: DepartmentGroupPayload) =>
    apiClient.post('/api/v1/department-groups', dto).then((r) => r.data),

  updateGroup: (id: number, dto: DepartmentGroupPayload) =>
    apiClient.put(`/api/v1/department-groups/${id}`, dto).then((r) => r.data),

  deleteGroup: (id: number) =>
    apiClient.delete(`/api/v1/department-groups/${id}`).then((r) => r.data),
};

export default departmentGroupService;

