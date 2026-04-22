import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import notificationService from './notificationService';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const seenIds = new Set<number>();
let seenIdsHydrated = false;
const SEEN_IDS_KEY = 'push_seen_notification_ids';

async function hydrateSeenIds() {
  if (seenIdsHydrated) return;
  try {
    const raw = await SecureStore.getItemAsync(SEEN_IDS_KEY);
    if (raw) {
      raw.split(',').forEach(id => {
        const n = parseInt(id, 10);
        if (!isNaN(n)) seenIds.add(n);
      });
    }
  } catch {
    // ignore
  } finally {
    seenIdsHydrated = true;
  }
}

async function saveSeenIds() {
  try {
    const ids = Array.from(seenIds).slice(-100); // keep only last 100 to avoid store size limits
    await SecureStore.setItemAsync(SEEN_IDS_KEY, ids.join(','));
  } catch {
    // ignore
  }
}

let androidChannelReady = false;
const TOKEN_SYNC_TTL_MS = 1000 * 60 * 60 * 8;
const TOKEN_LAST_SYNC_KEY = 'push_token_last_sync_at';

const pushNotificationService = {
  ensurePermissions: async () => {
    if (Platform.OS === 'android' && !androidChannelReady) {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'E-Office',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#0077EE',
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
      androidChannelReady = true;
    }
    const settings = await Notifications.getPermissionsAsync();
    let { status } = settings;
    if (status !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      status = requested.status;
    }
    return status === 'granted' || settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  },

  shouldSyncToken: async (token: string) => {
    const [savedToken, lastSyncRaw] = await Promise.all([
      SecureStore.getItemAsync('push_token'),
      SecureStore.getItemAsync(TOKEN_LAST_SYNC_KEY),
    ]);
    if (savedToken !== token) return true;
    const last = Number(lastSyncRaw ?? 0);
    if (!Number.isFinite(last) || last <= 0) return true;
    return Date.now() - last >= TOKEN_SYNC_TTL_MS;
  },

  markTokenSynced: async (token: string) => {
    await Promise.all([
      SecureStore.setItemAsync('push_token', token),
      SecureStore.setItemAsync(TOKEN_LAST_SYNC_KEY, String(Date.now())),
    ]);
  },

  clearLocalToken: async () => {
    await Promise.all([
      SecureStore.deleteItemAsync('push_token'),
      SecureStore.deleteItemAsync(TOKEN_LAST_SYNC_KEY),
    ]);
  },

  resetSeen: async () => {
    seenIds.clear();
    await SecureStore.deleteItemAsync(SEEN_IDS_KEY);
  },

  notifyUnread: async (items: Array<{ id: number; title: string; message: string; isRead: boolean }>) => {
    await hydrateSeenIds();
    const granted = await pushNotificationService.ensurePermissions();
    if (!granted) return;
    const unread = items.filter((n) => !n.isRead && !seenIds.has(n.id));
    if (unread.length > 0) {
      const n = unread[0]; // Assume the first is the newest
      unread.forEach((it) => seenIds.add(it.id)); 
      await saveSeenIds();
      await Notifications.scheduleNotificationAsync({
        content: {
          title: n.title || 'Thông báo mới',
          body: n.message || 'Bạn có thông báo mới trên E-Office',
          data: { notificationId: n.id },
          color: '#0077EE', // Màu xanh Bateco
        },
        trigger: null,
      });
    }
  },

  syncDeviceToken: async () => {
    try {
      const granted = await pushNotificationService.ensurePermissions();
      if (!granted) return;
      const projectId = (Constants as any)?.expoConfig?.extra?.eas?.projectId
        || (Constants as any)?.easConfig?.projectId;
      const tokenRes = await Notifications.getExpoPushTokenAsync(
        projectId ? { projectId } : undefined,
      );
      const token = tokenRes?.data;
      if (!token) return;
      const shouldSync = await pushNotificationService.shouldSyncToken(token);
      if (!shouldSync) return;
      await notificationService.registerDeviceToken({
        token,
        platform: Platform.OS,
        appVersion: String((Constants as any)?.expoConfig?.version ?? 'unknown'),
        deviceName: String((Constants as any)?.deviceName ?? ''),
      });
      await pushNotificationService.markTokenSynced(token);
    } catch {
      // ignore token registration failure in offline/dev
    }
  },

  unregisterDeviceToken: async () => {
    try {
      const token = await SecureStore.getItemAsync('push_token');
      if (token) {
        await notificationService.unregisterDeviceToken(token);
      }
      await pushNotificationService.clearLocalToken();
    } catch {
      // ignore
    }
  },
};

export default pushNotificationService;
