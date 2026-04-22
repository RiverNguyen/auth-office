import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import notificationService from '../services/notificationService';
import pushNotificationService from '../services/pushNotificationService';
import documentService from '../services/documentService';
import { useAuth } from '../state/AuthContext';
import { useNotifications } from '../state/NotificationContext';

export default function NotificationBootstrap() {
  const router = useRouter();
  const { user } = useAuth();
  const { setUnreadCount } = useNotifications();

  // Prompt for permissions as soon as the app starts, not wait for login
  useEffect(() => {
    void pushNotificationService.ensurePermissions();
  }, []);

  useEffect(() => {
    if (!user) return;

    let stopped = false;
    void pushNotificationService.ensurePermissions();
    void pushNotificationService.syncDeviceToken();

    const handleNotificationPress = (
      data:
        | {
            referenceType?: string;
            referenceId?: number | string;
            localFilePath?: string;
            actionType?: string;
          }
        | undefined,
    ) => {
      // Xử lý mở tệp tin cục bộ (sau khi tải về)
      if (data?.actionType === 'OPEN_FILE' && data.localFilePath) {
        import('react-native-blob-util').then(({ default: ReactNativeBlobUtil }) => {
          // Thử dùng Intent của hệ thống trước
          ReactNativeBlobUtil.android.actionViewIntent(data.localFilePath!, 'application/pdf');
        }).catch(err => {
          console.log('[NotificationBootstrap] System viewer failed, falling back to in-app viewer:', err);
          // Nếu hệ thống không mở được (do thiếu app PDF), có thể mở lại chính màn hình PDF trong app
          if (data.referenceId) {
             router.push(`/(drawer)/documents/${Number(data.referenceId)}?from=notifications` as any);
          }
        });
        return;
      }

      if (data?.referenceType === 'document' && data.referenceId) {
        router.push(`/(drawer)/documents/${Number(data.referenceId)}?from=notifications` as any);
        return;
      }
      router.push('/(drawer)/notifications' as any);
    };

    const pullAndNotify = async () => {
      try {
        const res = await notificationService.getNotifications(1, 50);
        if (stopped) return;

        // Sync global unread count
        if (res?.metadata?.unreadCount !== undefined) {
          setUnreadCount(res.metadata.unreadCount);
        }

        const isLeader = ['DIRECTOR', 'MANAGER'].includes(String((user as any)?.role ?? '').toUpperCase());

        const isNeedSign = (n: any) =>
          ['sign', 'approval', 'review'].includes(String(n?.type ?? '').toLowerCase())
          || String(n?.title ?? '').toLowerCase().includes('ký')
          || String(n?.message ?? '').toLowerCase().includes('chờ bạn');

        // Leader sign notifications: enrich with document title/type/urgency so we can show the 3 templates.
        let docMetaById: Record<number, { title: string; urgency?: string }> = {};
        if (isLeader) {
          const needSignNotis = res.data.filter(
            (n: any) =>
              n?.referenceType === 'document' &&
              Number.isFinite(n?.referenceId) &&
              isNeedSign(n),
          );
          const docIds = [...new Set(needSignNotis.map((n: any) => Number(n.referenceId)))]
            .filter((id) => Number.isFinite(id))
            .slice(0, 15);
          const metas = await Promise.all(
            docIds.map(async (docId) => {
              try {
                const docRes = await documentService.getDocumentById(docId);
                const doc = (docRes as any)?.data ?? docRes;
                return [
                  docId,
                  {
                    title: String(doc?.title ?? ''),
                    urgency: doc?.urgency ? String(doc.urgency) : undefined,
                  },
                ] as const;
              } catch {
                return null;
              }
            }),
          );
          metas.forEach((m) => {
            if (!m) return;
            const [id, meta] = m;
            if (!meta.title) return;
            docMetaById[id] = meta;
          });
        }

        const mappedForLocal = res.data.map((n: any) => {
          const text = `${n?.title ?? ''} ${n?.message ?? ''}`.toLowerCase();
          const urgencyEmoji =
            text.includes('hỏa tốc') || text.includes('hoa toc') || text.includes('thượng khẩn')
              ? '⚡'
              : text.includes('khẩn') || text.includes('khan')
                ? '⚠️'
                : '📄';

          const needSign = isNeedSign(n);
          const refId = n?.referenceType === 'document' && Number.isFinite(n?.referenceId) ? Number(n.referenceId) : null;
          const meta = refId != null ? docMetaById[refId] : undefined;
          const vbTitle = meta?.title || String(n?.message ?? '').slice(0, 60) || 'văn bản';
          const urgencyRaw = String(meta?.urgency ?? '');

          if (isLeader && needSign && refId != null && meta) {
            const templateTitle =
              urgencyRaw.includes('hoa_toc') || urgencyRaw.includes('hỏa_tốc') || urgencyRaw.includes('hỏa toc')
                ? '⚡ HỎA TỐC: Cần chữ ký của sếp ngay lúc này!'
                : urgencyRaw.includes('khan') || urgencyRaw.includes('khẩn')
                  ? '⚠️ Sếp ơi, văn bản này cần được ưu tiên ạ'
                  : '📄 Thưa sếp, một chút việc nhỏ ạ';

            const templateMessage =
              urgencyRaw.includes('hoa_toc') || urgencyRaw.includes('hỏa_tốc') || urgencyRaw.includes('hỏa toc')
                ? `Thưa sếp, việc này thực sự rất gấp, "${vbTitle}" đang chờ sếp ký duyệt để kịp giờ G. Mong sếp hỗ trợ team xử lý ngay để không bị gián đoạn tiến độ chung. Mọi người trông chờ vào sếp ạ! 🚀🔥🚨`
                : urgencyRaw.includes('khan') || urgencyRaw.includes('khẩn')
                  ? `Thưa sếp, văn bản "${vbTitle}" đang ở bước chờ sếp phê duyệt để team kịp vận hành. Sếp dành chút thời gian quý báu "chốt" giúp em với ạ. Cảm ơn sếp đã luôn đồng hành cùng mọi người! ⏳📝`
                  : `Dạ sếp, khi nào nghỉ tay hoặc có chút thời gian trống, sếp xem qua giúp em văn bản "${vbTitle}" nhé. Team đang đợi sếp "tiếp sức" để triển khai tiếp ạ. Chúc sếp một ngày làm việc thật cảm hứng! ✨`;

            return {
              ...n,
              title: templateTitle,
              message: templateMessage,
            };
          }

          return {
            ...n,
            title: `${urgencyEmoji} ${String(n?.title ?? 'Thông báo mới')}`,
          };
        });

        await pushNotificationService.notifyUnread(mappedForLocal);
      } catch {
        // ignore network/transient errors
      }
    };

    // Immediate sync + periodic pull so users don't need manual reload.
    void pullAndNotify();
    const timer = setInterval(() => {
      void pullAndNotify();
    }, 5000);

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void pushNotificationService.syncDeviceToken();
        void pullAndNotify();
      }
    });

    const receivedSub = Notifications.addNotificationReceivedListener(() => {
      // Keep list fresh in-app on all screens.
      void pullAndNotify();
    });

    const responseSub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const data = response.notification.request.content.data as
          | {
              referenceType?: string;
              referenceId?: number | string;
            }
          | undefined;
        handleNotificationPress(data);
      },
    );

    return () => {
      stopped = true;
      clearInterval(timer);
      appStateSub.remove();
      receivedSub.remove();
      responseSub.remove();
    };
  }, [router, user]);

  // Only handle initial/cold-start notification ONCE per app session
  useEffect(() => {
    void Notifications.getLastNotificationResponseAsync().then((last) => {
      if (!last) return;
      const data = last.notification.request.content.data as
        | {
            referenceType?: string;
            referenceId?: number | string;
          }
        | undefined;

      // Small delay to ensure navigation is ready
      setTimeout(() => {
        const handleNotificationPress = (
          d:
            | {
                referenceType?: string;
                referenceId?: number | string;
              }
            | undefined,
        ) => {
          if (d?.referenceType === 'document' && d.referenceId) {
            router.push(`/(drawer)/documents/${Number(d.referenceId)}?from=notifications` as any);
            return;
          }
          router.push('/(drawer)/notifications' as any);
        };
        handleNotificationPress(data);
      }, 500);
    });
  }, []); // Run only once on mount

  return null;
}
