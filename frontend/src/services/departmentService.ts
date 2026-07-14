/**
 * Departments Service
 * API: /api/v1/departments
 */
import apiClient from './apiClient';

export interface Department {
  id: number;
  branchId?: number;
  parentId?: number | null;
  /** @deprecated Prefer managerUsername — may hold username string after UserOrg migration */
  managerId?: string | number | null;
  managerUsername?: string | null;
  name: string;
  code: string;
  description?: string;
  type?: string;
  quota?: number;
  sortOrder?: number;
  isActive: boolean;
  createdAt: string;
  Parent?: { id: number; name: string } | null;
  Head?: { id?: string | number; username?: string; fullName: string } | null;
  _count?: { Users: number };
  Domains?: { Domain: { id: number, name: string } }[];
}

export interface DepartmentPayload {
  name: string;
  code: string;
  parentId?: number | null;
  managerId?: string | number | null;
  managerUsername?: string | null;
  description?: string;
  type?: string;
  quota?: number;
  sortOrder?: number;
  status?: string;
  domainIds?: number[];
}

export interface BravoDeptTreeNode {
  id: number;
  bravoId: number;
  parentId?: number | null;
  code: string;
  name: string;
  name2?: string;
  branchCode?: string;
  isGroup?: boolean;
  children?: BravoDeptTreeNode[];
}

export interface BravoDepartmentPayload {
  code: string;
  name: string;
  name2?: string;
  branchCode?: string;
  parentId?: number | null;
}

const transformDept = (d: any): Department => {
  const managerUsername =
    d.managerUsername ??
    d.Manager?.username ??
    (typeof d.managerId === 'string' ? d.managerId : null) ??
    null;
  return {
    ...d,
    isActive: d.isActive !== undefined ? d.isActive : d.status === 'active',
    managerUsername,
    // Compat: existing UI compares u.id === dept.managerId (both usernames now)
    managerId: managerUsername ?? d.managerId ?? null,
    Head: d.Head ?? d.Manager ?? null,
  };
};

const departmentService = {
  /** Danh sách phòng ban */
  getDepartments: () =>
    apiClient.get(`/api/v1/departments?t=${Date.now()}`).then(r => {
      const body = r.data;
      const arr = Array.isArray(body) ? body : body?.data ?? [];
      return arr.map(transformDept) as Department[];
    }),

  /** Chi tiết phòng ban */
  getDepartment: (id: number) =>
    apiClient.get(`/api/v1/departments/${id}`).then(r => {
      const body = r.data;
      return transformDept(body?.data ?? body) as Department;
    }),

  /** Tạo phòng ban mới */
  createDepartment: (dto: DepartmentPayload) =>
    apiClient.post('/api/v1/departments', dto).then(r => r.data),

  /** Cập nhật phòng ban */
  updateDepartment: (id: number, dto: DepartmentPayload) =>
    apiClient.put(`/api/v1/departments/${id}`, dto).then(r => r.data),

  /** Xóa phòng ban (soft delete) */
  deleteDepartment: (id: number) =>
    apiClient.delete(`/api/v1/departments/${id}`).then(r => r.data),

  /** Cây phòng ban từ Bravo B20Dept */
  getBravoTree: () =>
    apiClient.get('/api/v1/departments/bravo-tree').then(r => ({
      data: (r.data?.data ?? []) as BravoDeptTreeNode[],
      total: r.data?.metadata?.total ?? 0,
      groupCount: r.data?.metadata?.groupCount ?? 0,
      unitCount: r.data?.metadata?.unitCount ?? 0,
      message: r.data?.message as string | undefined,
    })),

  createBravoDepartment: (dto: BravoDepartmentPayload) =>
    apiClient.post('/api/v1/departments/bravo', dto).then(r => r.data),

  updateBravoDepartment: (id: number, dto: BravoDepartmentPayload) =>
    apiClient.put(`/api/v1/departments/bravo/${id}`, dto).then(r => r.data),

  deleteBravoDepartment: (id: number) =>
    apiClient.delete(`/api/v1/departments/bravo/${id}`).then(r => r.data),
};

export default departmentService;
