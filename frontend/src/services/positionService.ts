/**
 * Positions Service — /api/v1/positions
 */
import apiClient from './apiClient';

export interface Position {
  id: number;
  code: string;
  name: string;
  description?: string;
  level: number;
  status: string;
  branchId?: number;
  createdAt: string;
  updatedAt: string;
  _count?: { Users: number };
}

const positionService = {
  getPositions: () =>
    apiClient.get('/api/v1/positions').then(r => (r.data?.data ?? r.data) as Position[]),

  createPosition: (data: { code: string; name: string; description?: string; level: number }) =>
    apiClient.post('/api/v1/positions', data).then(r => r.data?.data ?? r.data),

  updatePosition: (id: number, data: { code: string; name: string; description?: string; level: number }) =>
    apiClient.put(`/api/v1/positions/${id}`, data).then(r => r.data?.data ?? r.data),

  deletePosition: (id: number) =>
    apiClient.delete(`/api/v1/positions/${id}`).then(r => r.data),
};

export default positionService;
