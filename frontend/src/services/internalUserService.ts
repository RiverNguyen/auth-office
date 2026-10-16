/**
 * CRUD Internal Users — Supplier API /api/system/internal-users
 * Dùng access_token Supplier sau SSO (Bearer).
 */
import supplierAuthClient from './supplierAuthClient';

export interface InternalUserListItem {
  id: number | null;
  username: string;
  full_name: string | null;
  tel: string | null;
  email: string | null;
  dept_name: string | null;
  /** Có thể có trên list hoặc lấy từ chi tiết khi xuất Excel */
  gender?: string | null;
  job_position_name?: string | null;
}

export interface InternalUserRole {
  id: number;
  code: string;
  name: string;
}

export interface InternalUserProfile {
  email?: string | null;
  name?: string | null;
  tel?: string | null;
  birthday?: string | null;
  gender?: string | null;
  address?: string | null;
  employee_id_qltt?: string | null;
  employee_id_qlgt?: string | null;
  image?: string | null;
  /** Bravo B20Dept.Id */
  dept_id?: number | null;
  dept_name?: string | null;
  /** Bravo B20HrmOther.RowId (Parent = CVU) */
  row_id_job_position?: string | null;
  job_position_name?: string | null;
}

export interface InternalUserDetail {
  id: number;
  username: string;
  type: string;
  status: 'active' | 'inactive' | string;
  language: 'vi' | 'en' | string;
  must_change_password: boolean;
  can_login_boffice?: boolean;
  can_login_portal?: boolean;
  can_login_supplier?: boolean;
  role: InternalUserRole | null;
  profile: InternalUserProfile | null;
}

export interface InternalUserListResponse {
  items: InternalUserListItem[];
  pagination: {
    current_page: number;
    per_page: number;
    total: number;
    last_page: number;
    from: number | null;
    to: number | null;
  };
}

export interface CreateInternalUserItem {
  username: string;
  password: string;
  language?: 'vi' | 'en';
  role_id?: number | null;
  can_login_boffice?: boolean;
  can_login_portal?: boolean;
  can_login_supplier?: boolean;
}

export interface UpdateInternalUserPayload {
  username?: string;
  email?: string;
  password?: string;
  status?: 'active' | 'inactive';
  language?: 'vi' | 'en';
  role_id?: number | null;
  tel?: string;
  name?: string;
  birthday?: string;
  gender?: string;
  address?: string;
  employee_id_qltt?: string;
  employee_id_qlgt?: string;
  image?: string | null;
  dept_id?: number | null;
  row_id_job_position?: string | null;
  can_login_boffice?: boolean;
  can_login_portal?: boolean;
  can_login_supplier?: boolean;
}

export interface LookupRole {
  id: number;
  code: string;
  name: string;
}

export interface LookupEmployee {
  id?: number | string;
  employee_id?: string | number;
  username?: string;
  name?: string;
  full_name?: string;
  label?: string;
  value?: string | number;
  email?: string | null;
  dept_name?: string | null;
}

export interface LookupDepartment {
  id: number;
  name: string;
}

export interface LookupPosition {
  row_id: string;
  name: string;
  code?: string;
}

export function employeeLookupValue(emp: LookupEmployee): string {
  const raw = emp.employee_id ?? emp.value ?? emp.id ?? emp.username;
  return raw == null ? '' : String(raw);
}

export function employeeLookupLabel(emp: LookupEmployee): string {
  if (typeof emp.label === 'string' && emp.label.trim()) return emp.label.trim();
  const name = (emp.full_name || emp.name || emp.username || '').trim();
  const code = emp.employee_id != null ? String(emp.employee_id) : '';
  const username = emp.username?.trim();
  if (name && username && name !== username) return `${name} (${username})`;
  if (name && code && name !== code) return `${name} (${code})`;
  return name || code || username || '—';
}

type SupplierEnvelope<T> = {
  success?: boolean;
  message?: string;
  data?: T;
};

function unwrapData<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in body) {
    return (body as SupplierEnvelope<T>).data as T;
  }
  return body as T;
}

function supplierErrorMessage(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: unknown } })?.response?.data;
  if (!data || typeof data !== 'object') {
    return fallback;
  }

  const body = data as {
    message?: unknown;
    error?: {
      code?: unknown;
      message?: unknown;
      details?: {
        field?: unknown;
        message?: unknown;
      };
    };
    data?: { code?: unknown };
  };

  if (body.data?.code === 'cannot_delete_self') {
    return 'Không thể xóa chính tài khoản đang đăng nhập.';
  }

  const details = body.error?.details;
  const detailMessages = details?.message;
  if (Array.isArray(detailMessages)) {
    const joined = detailMessages
      .filter((m): m is string => typeof m === 'string' && m.trim() !== '')
      .join(' ');
    if (joined) return joined;
  }
  if (typeof detailMessages === 'string' && detailMessages.trim()) {
    return detailMessages.trim();
  }

  if (typeof body.error?.message === 'string' && body.error.message.trim()) {
    return body.error.message.trim();
  }
  if (typeof body.message === 'string' && body.message.trim()) {
    return body.message.trim();
  }

  return fallback;
}

/** Field name from Supplier validation envelope, if any. */
export function supplierErrorField(err: unknown): string | null {
  const details = (
    err as {
      response?: { data?: { error?: { details?: { field?: unknown } } } };
    }
  )?.response?.data?.error?.details;
  if (typeof details?.field === 'string' && details.field.trim()) {
    return details.field.trim();
  }
  return null;
}


const INTERNAL_USERS = '/api/system/internal-users';

const internalUserService = {
  getUsers: (params?: {
    page?: number;
    per_page?: number;
    search?: string;
    sort?: 'username' | 'full_name' | 'tel' | 'email' | 'dept_name';
    order?: 'asc' | 'desc';
  }): Promise<InternalUserListResponse> =>
    supplierAuthClient
      .get(INTERNAL_USERS, {
        params: {
          page: params?.page ?? 1,
          per_page: params?.per_page ?? 20,
          search: params?.search || undefined,
          sort: params?.sort,
          order: params?.order,
        },
      })
      .then((r) => {
        const data = unwrapData<InternalUserListResponse>(r.data);
        return {
          items: Array.isArray(data?.items) ? data.items : [],
          pagination: data?.pagination ?? {
            current_page: 1,
            per_page: params?.per_page ?? 20,
            total: 0,
            last_page: 1,
            from: null,
            to: null,
          },
        };
      }),

  getUser: (id: number): Promise<InternalUserDetail> =>
    supplierAuthClient.get(`${INTERNAL_USERS}/${id}`).then((r) => {
      return unwrapData<InternalUserDetail>(r.data);
    }),

  createUsers: (items: CreateInternalUserItem[]): Promise<InternalUserDetail[]> =>
    supplierAuthClient
      .post(INTERNAL_USERS, { items })
      .then((r) => {
        const data = unwrapData<InternalUserDetail[] | InternalUserDetail>(r.data);
        return Array.isArray(data) ? data : data ? [data] : [];
      }),

  updateUser: (id: number, payload: UpdateInternalUserPayload): Promise<InternalUserDetail> =>
    supplierAuthClient
      .patch(`${INTERNAL_USERS}/${id}`, payload)
      .then((r) => unwrapData<InternalUserDetail>(r.data)),

  deleteUser: (id: number): Promise<void> =>
    supplierAuthClient.delete(`${INTERNAL_USERS}/${id}`).then(() => undefined),

  getRoles: (): Promise<LookupRole[]> =>
    supplierAuthClient.get('/api/lookup/roles').then((r) => {
      const data = unwrapData<LookupRole[] | { items?: LookupRole[] }>(r.data);
      if (Array.isArray(data)) return data;
      if (data && typeof data === 'object' && Array.isArray(data.items)) {
        return data.items;
      }
      return [];
    }),

  /** GET /api/lookup/employees?exclude_user_id={id} */
  getEmployees: (excludeUserId?: number | null): Promise<LookupEmployee[]> =>
    supplierAuthClient
      .get('/api/lookup/employees', {
        params:
          excludeUserId != null && Number.isFinite(Number(excludeUserId))
            ? { exclude_user_id: Number(excludeUserId) }
            : undefined,
      })
      .then((r) => {
        const data = unwrapData<LookupEmployee[] | { items?: LookupEmployee[] }>(
          r.data,
        );
        if (Array.isArray(data)) return data;
        if (data && typeof data === 'object' && Array.isArray(data.items)) {
          return data.items;
        }
        return [];
      }),

  /** GET /api/lookup/departments — Bravo B20Dept */
  getDepartments: (): Promise<LookupDepartment[]> =>
    supplierAuthClient.get('/api/lookup/departments').then((r) => {
      const data = unwrapData<LookupDepartment[] | { items?: LookupDepartment[] }>(
        r.data,
      );
      if (Array.isArray(data)) return data;
      if (data && typeof data === 'object' && Array.isArray(data.items)) {
        return data.items;
      }
      return [];
    }),

  /** GET /api/lookup/positions — Bravo B20HrmOther (CVU) */
  getPositions: (): Promise<LookupPosition[]> =>
    supplierAuthClient.get('/api/lookup/positions').then((r) => {
      const data = unwrapData<LookupPosition[] | { items?: LookupPosition[] }>(
        r.data,
      );
      const rows = Array.isArray(data)
        ? data
        : data && typeof data === 'object' && Array.isArray(data.items)
          ? data.items
          : [];
      return rows
        .map((row) => {
          const raw = row as LookupPosition & {
            id?: string | number;
            rowId?: string;
            code?: string;
          };
          const row_id = String(
            raw.row_id ?? raw.rowId ?? raw.id ?? '',
          ).trim();
          const name = String(raw.name ?? '').trim();
          const code = String(raw.code ?? '').trim();
          if (!row_id || !name) return null;
          return { row_id, name, ...(code ? { code } : {}) };
        })
        .filter((o): o is LookupPosition => !!o);
    }),

  errorMessage: supplierErrorMessage,
  errorField: supplierErrorField,
};

export default internalUserService;
