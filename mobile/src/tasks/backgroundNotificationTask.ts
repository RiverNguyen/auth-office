/**
 * backgroundNotificationTask.ts
 *
 * Chạy định kỳ ngay cả khi app đang ở background (minimize).
 * Khi app bị kill hoàn toàn → chỉ FCM server-side push mới hoạt động.
 *
 * Cách hoạt động:
 * - Đăng ký task với TaskManager
 * - Đăng ký BackgroundFetch schedule (interval 15-30 phút theo giới hạn OS)
 * - Trong task: gọi API lấy notif unread → schedule local notification nếu có mới
 */

import * as TaskManager from 'expo-task-manager';
import * as BackgroundFetch from 'expo-background-fetch';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import axios from 'axios';

export const BACKGROUND_NOTIFICATION_TASK = 'background-notification-fetch';

const SEEN_IDS_KEY = 'push_seen_notification_ids';
const API_BASE_KEY = 'dms_api_base_url';
const AUTH_TOKEN_KEY = 'dms_token';

async function getSeenIds(): Promise<Set<number>> {
  try {
    const raw = await SecureStore.getItemAsync(SEEN_IDS_KEY);
    if (!raw) return new Set();
    const ids = raw.split(',').map((s) => parseInt(s, 10)).filter((n) => !isNaN(n));
    return new Set(ids);
  } catch {
    return new Set();
  }
}

async function saveSeenIds(ids: Set<number>) {
  try {
    const arr = Array.from(ids).slice(-200);
    await SecureStore.setItemAsync(SEEN_IDS_KEY, arr.join(','));
  } catch {
    // ignore
  }
}

// Định nghĩa task - phải được gọi ở top-level (trước khi app render)
TaskManager.defineTask(BACKGROUND_NOTIFICATION_TASK, async () => {
  try {
    const apiBase = await SecureStore.getItemAsync(API_BASE_KEY);
    const token = await SecureStore.getItemAsync(AUTH_TOKEN_KEY);

    if (!apiBase || !token) {
      return BackgroundFetch.BackgroundFetchResult.NoData;
    }

    const response = await axios.get(`${apiBase}/api/v1/notifications`, {
      params: { page: 1, limit: 50 },
      headers: { Authorization: `Bearer ${token}` },
      timeout: 10000,
    });

    const body = response.data;
    const items: Array<{ id: number; title: string; message: string; isRead: boolean }> =
      Array.isArray(body?.data)
        ? body.data
        : Array.isArray(body)
          ? body
          : [];

    const unread = items.filter((n) => !n.isRead);
    if (unread.length === 0) {
      return BackgroundFetch.BackgroundFetchResult.NoData;
    }

    const seenIds = await getSeenIds();
    const newItems = unread.filter((n) => !seenIds.has(n.id));

    if (newItems.length === 0) {
      return BackgroundFetch.BackgroundFetchResult.NoData;
    }

    // Hiển thị notification cho item mới nhất
    const newest = newItems[0];
    await Notifications.scheduleNotificationAsync({
      content: {
        title: newest.title || 'Thông báo mới',
        body: newest.message || `Bạn có ${newItems.length} thông báo chưa đọc`,
        data: { notificationId: newest.id },
        color: '#0077EE',
        sound: true,
      },
      trigger: null, // immediate
    });

    // Đánh dấu đã seen
    newItems.forEach((n) => seenIds.add(n.id));
    await saveSeenIds(seenIds);

    return BackgroundFetch.BackgroundFetchResult.NewData;
  } catch {
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

/**
 * Đăng ký background fetch schedule.
 * Gọi hàm này sau khi user đã đăng nhập.
 */
export async function registerBackgroundNotificationTask() {
  try {
    const status = await BackgroundFetch.getStatusAsync();
    if (
      status === BackgroundFetch.BackgroundFetchStatus.Restricted ||
      status === BackgroundFetch.BackgroundFetchStatus.Denied
    ) {
      // OS không cho phép background fetch
      return;
    }

    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_NOTIFICATION_TASK);
    if (!isRegistered) {
      await BackgroundFetch.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK, {
        minimumInterval: 60 * 15, // 15 phút (iOS giới hạn tối thiểu)
        stopOnTerminate: false,   // Android: tiếp tục sau khi app bị kill
        startOnBoot: true,        // Android: khởi động lại sau khi reboot
      });
    }
  } catch {
    // Ignore nếu không hỗ trợ
  }
}

/**
 * Hủy đăng ký khi logout.
 */
export async function unregisterBackgroundNotificationTask() {
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_NOTIFICATION_TASK);
    if (isRegistered) {
      await BackgroundFetch.unregisterTaskAsync(BACKGROUND_NOTIFICATION_TASK);
    }
  } catch {
    // ignore
  }
}
