/**
 * M19 — Notifications Service
 * API: /api/v1/notifications
 */
import apiClient from './apiClient';

export interface Notification {
  id: number;
  branchId: number;
  userId: number;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'error' | 'approval' | 'signature' | 'publish' | 'rejection' | 'overdue';
  referenceType?: string;
  referenceId?: number;
  isRead: boolean;
  readAt?: string;
  createdAt: string;
}

export interface NotificationListResponse {
  data: Notification[];
  metadata: { page: number; limit: number; total: number; totalPages: number; unreadCount: number };
}

export interface NotificationPreferences {
  emailEnabled: boolean;
  smsEnabled: boolean;
  inAppEnabled: boolean;
  systemNotificationsEnabled: boolean;
  documentStatusNotificationsEnabled: boolean;
  signingApprovalNotificationsEnabled: boolean;
}

const unwrapData = <T>(payload: any): T => {
  if (payload && typeof payload === 'object' && 'data' in payload) {
    return payload.data as T;
  }
  return payload as T;
};

const notificationService = {
  /** Lấy danh sách thông báo (phân trang) */
  getNotifications: (page = 1, limit = 10) =>
    apiClient.get('/api/v1/notifications', { params: { page, limit } }).then(r => r.data),

  /** Đánh dấu một thông báo đã đọc */
  markAsRead: (id: number) =>
    apiClient.put(`/api/v1/notifications/${id}/read`).then(r => r.data),

  /** Đánh dấu tất cả đã đọc */
  markAllRead: () =>
    apiClient.put('/api/v1/notifications/mark-all-read').then(r => r.data),

  /** Xóa tất cả thông báo đã đọc */
  deleteReadAll: () =>
    apiClient.delete('/api/v1/notifications/read').then(r => r.data),

  /** Lấy cấu hình thông báo cá nhân */
  getPreferences: (): Promise<NotificationPreferences> =>
    apiClient.get('/api/v1/notifications/preferences').then(r => unwrapData<NotificationPreferences>(r.data)),

  /** Lưu cấu hình thông báo cá nhân */
  updatePreferences: (payload: Partial<NotificationPreferences>): Promise<NotificationPreferences> =>
    apiClient.put('/api/v1/notifications/preferences', payload).then(r => unwrapData<NotificationPreferences>(r.data)),
};

export default notificationService;
