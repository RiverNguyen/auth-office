// User & Auth Types
export type Role =
  | "ADMIN"
  | "DIRECTOR"
  | "MANAGER"
  | "EMPLOYEE"
  | "CUSTOMER"
  | (string & {});

export interface User {
  id: string;
  /** Username đăng nhập (thường trùng `id` sau UserOrg). */
  username?: string;
  employeeId: string;
  fullName: string;
  displayName?: string;
  email: string;
  phone?: string;
  avatar?: string;
  address?: string;
  birthday?: string;
  gender?: string;
  branchId?: number;
  departmentId?: string;
  departmentName?: string;
  positionName?: string;
  role: Role;
  roleName: string;
  isActive: boolean;
  permissions?: string[];
  profile?: Record<string, unknown>;
  /** Từ Supplier /me — bắt buộc đổi MK lần đầu */
  mustChangePassword?: boolean;
}

export interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  /** False until cookie session has been checked with the BFF. */
  sessionReady: boolean;
  login: (user: User, token?: string) => void;
  logout: () => void;
  setUser: (user: User | null) => void;
  setSessionReady: (ready: boolean) => void;
  /** True when a cookie session is present. Tokens are not readable from JS. */
  checkAuth: () => boolean;
}

// Document Types
export type DocStatus =
  | "draft"
  | "submitted"
  | "reviewing"
  | "approved"
  | "signing"
  | "signed"
  | "published"
  | "rejected"
  | "revoked";
export type UrgencyLevel = "normal" | "urgent" | "express";
export type SecurityLevel = "public" | "secret" | "top_secret";

export interface Document {
  id: string;
  documentNumber: string;
  title: string;
  documentType: string;
  status: DocStatus;
  urgency: UrgencyLevel;
  security: SecurityLevel;
  creatorId: string;
  creatorName: string;
  departmentName: string;
  content?: string;
  createdAt: string;
  updatedAt: string;
}

// Department
export interface Department {
  id: string;
  code: string;
  name: string;
  parentId?: string;
  parentName?: string;
  managerId?: string;
  managerName?: string;
  employeeCount: number;
  isActive: boolean;
}

// Workflow
export interface WorkflowStep {
  id: string;
  order: number;
  name: string;
  action: string;
  assigneeRole: Role;
  assigneeName?: string;
  deadlineHours?: number;
}

export interface Workflow {
  id: string;
  name: string;
  steps: WorkflowStep[];
  isActive: boolean;
}

// Notification
export interface Notification {
  id: string;
  title: string;
  message: string;
  type: "document" | "approval" | "signature" | "system";
  isRead: boolean;
  createdAt: string;
  link?: string;
}

// Status label mapping
export const STATUS_LABELS: Record<DocStatus, string> = {
  draft: "Bản nháp",
  submitted: "Đã trình ký",
  reviewing: "Đang xét duyệt",
  approved: "Đã phê duyệt",
  signing: "Đang ký",
  signed: "Đã ký",
  published: "Đã ban hành",
  rejected: "Từ chối",
  revoked: "Thu hồi",
};

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Quản trị viên",
  DIRECTOR: "Giám đốc",
  MANAGER: "Trưởng phòng",
  EMPLOYEE: "Nhân viên",
  CUSTOMER: "Khách hàng",
};
