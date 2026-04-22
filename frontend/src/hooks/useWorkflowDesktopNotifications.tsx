import { useEffect, useRef } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import notificationService, { type Notification } from '@/services/notificationService';
import { navigateFromDocumentNotification } from '@/utils/notificationNavigation';
import { EOFFICE_DOCUMENTS_REFRESH } from '@/constants/events';
import { isSystemNotificationSupported, showSystemNotification } from '@/utils/systemNotifications';
import { playNotificationSound } from '@/utils/notificationSound';

const POLL_MS = 5000;
const PAGE_LIMIT = 25;

function shouldToastWorkflow(n: Notification): boolean {
    if (n.isRead) return false;
    if (n.referenceType === 'document' || n.referenceType === 'deadline_reminder') return true;
    const t = n.type;
    return (
        t === 'approval' ||
        t === 'signature' ||
        t === 'publish' ||
        t === 'rejection' ||
        t === 'warning' ||
        t === 'error' ||
        t === 'success' ||
        t === 'info' ||
        t === 'overdue'
    );
}

type UserLite = { id?: string | number; role?: string } | null;

/**
 * Polling thông báo: toast góc màn hình khi có văn bản / luồng mới,
 * cập nhật badge, phát sự kiện refetch danh sách văn bản (không cần F5).
 */
export function useWorkflowDesktopNotifications(
    user: UserLite,
    navigate: NavigateFunction,
    setUnreadCount: (n: number) => void,
): void {
    const userId = user?.id != null ? String(user.id) : null;
    const userRef = useRef(user);
    const navigateRef = useRef(navigate);
    userRef.current = user;
    navigateRef.current = navigate;

    useEffect(() => {
        if (!userId) return;

        const storageKey = `eoffice:notifWatermark:${userId}`;
        let cancelled = false;

        const tick = async () => {
            try {
                const res = await notificationService.getNotifications(1, PAGE_LIMIT);
                if (cancelled) return;

                const list: Notification[] = res.data ?? [];
                const unread = res.metadata?.unreadCount ?? 0;
                setUnreadCount(unread);

                const maxId = list.length ? Math.max(...list.map((n: Notification) => n.id)) : 0;
                const raw = sessionStorage.getItem(storageKey);
                let watermark = raw ? parseInt(raw, 10) : NaN;

                if (!Number.isFinite(watermark)) {
                    sessionStorage.setItem(storageKey, String(maxId));
                    window.dispatchEvent(new Event('notification-updated'));
                    return;
                }

                const newItems = list
                    .filter((n: Notification) => n.id > watermark)
                    .sort((a: Notification, b: Notification) => a.id - b.id);

                let nextWatermark = watermark;
                let shouldRefreshDocs = false;

                const canOsNotify =
                    isSystemNotificationSupported() && typeof Notification !== 'undefined' && Notification.permission === 'granted';

                for (const n of newItems) {
                    nextWatermark = Math.max(nextWatermark, n.id);
                    if (!shouldToastWorkflow(n)) continue;
                    shouldRefreshDocs = true;
                    if (!canOsNotify) continue;

                    const go = () => void navigateFromDocumentNotification(navigateRef.current, userRef.current, n);

                    playNotificationSound();
                    showSystemNotification({
                        tag: `eoffice-notif-${n.id}`,
                        title: n.title,
                        body: n.message || '',
                        onClick: go,
                    });
                }

                if (nextWatermark > watermark) {
                    sessionStorage.setItem(storageKey, String(nextWatermark));
                }

                if (shouldRefreshDocs) {
                    window.dispatchEvent(new CustomEvent(EOFFICE_DOCUMENTS_REFRESH));
                }
                window.dispatchEvent(new Event('notification-updated'));
            } catch {
                /* ignore network errors */
            }
        };

        void tick();
        const interval = setInterval(tick, POLL_MS);
        return () => {
            cancelled = true;
            clearInterval(interval);
        };
    }, [userId, navigate, setUnreadCount]);
}
