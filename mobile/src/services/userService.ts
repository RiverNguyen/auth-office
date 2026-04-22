import apiClient from './apiClient';
import { unwrapList } from './response';

export interface BackendUser {
  id: number;
  username: string;
  fullName: string;
  email: string;
  branchId: number;
  certActivated?: boolean;
  Role?: { id: number; code: string; name: string } | null;
  Department?: { id: number; name: string; code?: string } | null;
  departmentId?: number;
}

const userService = {
  getUsers: (params?: { page?: number; limit?: number; search?: string; roleId?: number; departmentId?: number }) =>
    apiClient.get('/api/v1/users', { params }).then((r) => ({ data: unwrapList<BackendUser>(r.data) })),
};

export default userService;

