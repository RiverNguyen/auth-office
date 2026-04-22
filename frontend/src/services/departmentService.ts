/**
 * Departments Service
 * API: /api/v1/departments
 */
import apiClient from './apiClient';

export interface Department {
  id: number;
  branchId?: number;
  parentId?: number | null;
  managerId?: number | null;
  name: string;
  code: string;
  description?: string;
  type?: string;
  quota?: number;
  sortOrder?: number;
  isActive: boolean;
  createdAt: string;
  Parent?: { id: number; name: string } | null;
  Head?: { id: number; fullName: string } | null;
  _count?: { Users: number };
  Domains?: { Domain: { id: number, name: string } }[];
}

export interface DepartmentPayload {
  name: string;
  code: string;
  parentId?: number | null;
  managerId?: number | null;
  description?: string;
  type?: string;
  quota?: number;
  sortOrder?: number;
  status?: string;
  domainIds?: number[];
}

const transformDept = (d: any): Department => ({
  ...d,
  isActive: d.isActive !== undefined ? d.isActive : d.status === 'active',
  Head: d.Head ?? d.Manager ?? null,
});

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
};

export default departmentService;
