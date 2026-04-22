import React, { useEffect, useState } from 'react';
import { Alert, Button, message, Switch, Space } from 'antd';
import {
    getSystemNotificationPermission,
    isSystemNotificationSupported,
    requestSystemNotificationPermission,
} from '@/utils/systemNotifications';
import { isNotificationSoundMuted, setNotificationSoundMuted, playNotificationSound } from '@/utils/notificationSound';

/**
 * Hướng dẫn bật Notification API (toast hệ điều hành khi tab ẩn).
 */
const DesktopNotificationSettings: React.FC = () => {
    const [sysPerm, setSysPerm] = useState<NotificationPermission | 'unsupported'>(() =>
        getSystemNotificationPermission(),
    );
    const [soundOn, setSoundOn] = useState(() => !isNotificationSoundMuted());

    useEffect(() => {
        const sync = () => setSysPerm(getSystemNotificationPermission());
        document.addEventListener('visibilitychange', sync);
        return () => document.removeEventListener('visibilitychange', sync);
    }, []);

    if (!isSystemNotificationSupported() || sysPerm === 'unsupported') {
        return null;
    }

    return (
        <>
            {sysPerm !== 'granted' && (
                <Alert
                    type="info"
                    showIcon
                    style={{ marginBottom: 16 }}
                    message="Thông báo trên màn hình máy tính"
                    description="Thông báo mới sẽ hiện trên thanh Windows / macOS (kể cả khi đang xem tab khác) với âm thanh thông báo."
                    action={
                        <Button
                            size="small"
                            type="primary"
                            onClick={async () => {
                                const p = await requestSystemNotificationPermission();
                                setSysPerm(p);
                                if (p === 'granted') message.success('Đã bật thông báo máy tính');
                                else if (p === 'denied') {
                                    message.warning('Trình duyệt đã chặn. Mở cài đặt trang web và cho phép thông báo.');
                                }
                            }}
                        >
                            Kiểm tra
                        </Button>
                    }
                />
            )}
            <div style={{ marginBottom: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 13, color: 'var(--gray-600)' }}>Âm thanh khi có thông báo mới</span>
                <Space>
                    <Switch
                        checked={soundOn}
                        onChange={(on) => {
                            setSoundOn(on);
                            setNotificationSoundMuted(!on);
                            if (on) playNotificationSound();
                        }}
                    />
                    {soundOn && (
                        <Button type="link" size="small" style={{ padding: 0 }} onClick={() => playNotificationSound()}>
                            Nghe thử
                        </Button>
                    )}
                </Space>
            </div>
        </>
    );
};

export default DesktopNotificationSettings;
