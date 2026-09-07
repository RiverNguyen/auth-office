/**
 * Positions Service — CRUD chức danh trực tiếp trên Bravo B20HrmOther (Type=CVU)
 * API: /api/v1/positions
 */
import apiClient from "./apiClient";

export interface Position {
  id: number;
  code: string;
  name: string;
  description?: string | null;
  bravoId?: number | null;
  bravoRowId?: string | null;
  /** Local `positions.id` when mirrored for UserOrg / workflow. */
  localId?: number | null;
  sortOrder?: number;
  level?: number;
  quota?: number;
  status: string;
  branchId?: number;
  createdAt?: string;
  updatedAt?: string;
  _count?: { Users: number };
}

export interface PositionUser {
  username: string | null;
  employeeCode: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  departmentName: string | null;
  positionName: string | null;
  hasLocalAccount: boolean;
  localStatus: string | null;
  roleName: string | null;
}

export type PositionPayload = {
  code: string;
  name: string;
  description?: string;
  status?: "active" | "inactive";
};

const positionService = {
  getPositions: (params?: { includeInactive?: boolean }) =>
    apiClient
      .get("/api/v1/positions", {
        params: params?.includeInactive ? { includeInactive: true } : undefined,
      })
      .then((r) => (r.data?.data ?? r.data) as Position[]),

  createPosition: (data: PositionPayload) =>
    apiClient
      .post("/api/v1/positions", data)
      .then((r) => (r.data?.data ?? r.data) as Position),

  updatePosition: (id: number, data: PositionPayload) =>
    apiClient
      .put(`/api/v1/positions/${id}`, data)
      .then((r) => (r.data?.data ?? r.data) as Position),

  deletePosition: (id: number) =>
    apiClient.delete(`/api/v1/positions/${id}`).then((r) => r.data),

  /** Mirror Bravo → local positions (UserOrg / workflow). */
  syncBravoPositions: () =>
    apiClient.post("/api/v1/positions/sync-bravo").then((r) => r.data),

  getPositionUsers: (position: Pick<Position, "id" | "bravoRowId">) =>
    apiClient
      .get(`/api/v1/positions/${position.id}/users`, {
        params: position.bravoRowId ? { rowId: position.bravoRowId } : undefined,
      })
      .then((r) => (r.data?.data ?? r.data) as PositionUser[]),
};

export default positionService;
