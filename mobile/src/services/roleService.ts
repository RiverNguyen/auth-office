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
}

const roleService = {
  getRoles: () =>
    apiClient.get('/api/v1/roles').then((r) => (r.data?.data ?? r.data) as Role[]),
};

export default roleService;

