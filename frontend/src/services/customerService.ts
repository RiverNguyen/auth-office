/**
 * Customers Service
 * API: /api/v1/customers
 */
import apiClient from './apiClient';

export interface Customer {
  id: number;
  branchId?: number;
  fullName: string;
  email: string;
  phone?: string;
  address?: string;
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export interface CustomerListResponse {
  data: Customer[];
  metadata: { total: number; page: number; limit: number; totalPages: number };
}

export interface CreateCustomerPayload {
  fullName: string;
  email: string;
  phone?: string;
  address?: string;
  status?: 'active' | 'inactive';
}

export interface UpdateCustomerPayload {
  fullName?: string;
  email?: string;
  phone?: string;
  address?: string;
  status?: 'active' | 'inactive';
}

const customerService = {
  getCustomers: (params?: { page?: number; limit?: number; search?: string; status?: string }) =>
    apiClient.get('/api/v1/customers', { params }).then(r => {
      const body = r.data;
      const inner = body?.data ?? body;
      return {
        data: (Array.isArray(inner) ? inner : inner?.data ?? []) as Customer[],
        metadata: inner?.metadata ?? { total: 0, page: 1, limit: 20, totalPages: 1 },
      } as CustomerListResponse;
    }),

  getCustomer: (id: number) =>
    apiClient.get(`/api/v1/customers/${id}`).then(r => (r.data?.data ?? r.data) as Customer),

  createCustomer: (data: CreateCustomerPayload) =>
    apiClient.post('/api/v1/customers', data).then(r => (r.data?.data ?? r.data) as Customer),

  updateCustomer: (id: number, data: UpdateCustomerPayload) =>
    apiClient.put(`/api/v1/customers/${id}`, data).then(r => (r.data?.data ?? r.data) as Customer),

  deleteCustomer: (id: number) =>
    apiClient.delete(`/api/v1/customers/${id}`).then(r => r.data),
};

export default customerService;
