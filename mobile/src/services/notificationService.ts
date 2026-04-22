import apiClient from './apiClient';
import { unwrapList, unwrapResponse } from './response';

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  referenceType?: string;
  referenceId?: number;
  createdAt: string;
}

export interface NotificationListResult {
  data: NotificationItem[];
  metadata: { total: number; unreadCount: number; page: number; limit: number; totalPages: number };
}

const notificationService = {
  getNotifications: async (page = 1, limit = 20): Promise<NotificationListResult> => {
    const body = await apiClient.get('/api/v1/notifications', { params: { page, limit } }).then((r) => r.data);
    const data = unwrapList<NotificationItem>(body);
    const metadata = unwrapResponse<any>(body)?.metadata ?? body?.metadata ?? {
      total: data.length,
      unreadCount: data.filter((n) => !n.isRead).length,
      page,
      limit,
      totalPages: 1,
    };
    return { data, metadata };
  },
  markAsRead: (id: number) => apiClient.put(`/api/v1/notifications/${id}/read`).then((r) => unwrapResponse(r.data)),
  markAllRead: () => apiClient.put('/api/v1/notifications/mark-all-read').then((r) => unwrapResponse(r.data)),
  deleteReadAll: () => apiClient.delete('/api/v1/notifications/read').then((r) => unwrapResponse(r.data)),
  registerDeviceToken: (payload: { token: string; platform?: string; appVersion?: string; deviceName?: string }) =>
    apiClient.post('/api/v1/notifications/device-token', payload).then((r) => unwrapResponse(r.data)),
  unregisterDeviceToken: (token: string) =>
    apiClient.delete('/api/v1/notifications/device-token', { data: { token } }).then((r) => unwrapResponse(r.data)),
};

export default notificationService;
