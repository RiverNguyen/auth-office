/**
 * Thông báo native của trình duyệt / OS (Windows toast, macOS banner…).
 * Khác với toast Ant Design: hiển thị khi tab không active hoặc cửa sổ trình duyệt nền.
 *
 * Giới hạn: cần HTTPS (hoặc localhost), user phải cấp quyền.
 * Khi đóng hẳn trình duyệt: cần Web Push + Service Worker (backend) — chưa có trong util này.
 */

export function isSystemNotificationSupported(): boolean {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;

    const isSecure = window.isSecureContext === true;
    const isLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

    return isSecure || isLocalhost;
}

export function getSystemNotificationPermission(): NotificationPermission | 'unsupported' {
    if (!isSystemNotificationSupported()) return 'unsupported';
    return Notification.permission;
}

export async function requestSystemNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
    if (!isSystemNotificationSupported()) return 'unsupported';
    try {
        return await Notification.requestPermission();
    } catch {
        return Notification.permission;
    }
}

export type ShowSystemNotificationOptions = {
    /** Dùng làm tag để gộp / thay thế toast cùng sự kiện */
    tag: string;
    title: string;
    body: string;
    onClick?: () => void;
};

/**
 * Hiển thị một thông báo hệ thống. Chỉ gọi khi permission === 'granted'.
 */
export function showSystemNotification(options: ShowSystemNotificationOptions): void {
    if (!isSystemNotificationSupported() || Notification.permission !== 'granted') return;

    try {
        const n = new Notification(options.title, {
            body: options.body,
            tag: options.tag,
            silent: false,
        });
        n.onclick = () => {
            window.focus();
            n.close();
            options.onClick?.();
        };
    } catch {
        /* một số trình duyệt / iframe chặn */
    }
}
