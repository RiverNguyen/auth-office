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
}

const departmentService = {
  getDepartments: () =>
    apiClient.get('/api/v1/departments').then((r) => {
      const body = r.data;
      const arr = Array.isArray(body) ? body : body?.data ?? [];
      return arr as Department[];
    }),
};

export default departmentService;

