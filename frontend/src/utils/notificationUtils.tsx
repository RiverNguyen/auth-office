import { message } from 'antd';
import { CheckCircleOutlined, CloseCircleOutlined } from '@ant-design/icons';

/**
 * Hiển thị thông báo lỗi theo style 3 dòng căn giữa cao cấp.
 * Tự động tách text theo dấu ". "
 */
export const showErrorNotification = (text: any, fallback = 'Thao tác thất bại') => {
    let rawText = '';
    if (Array.isArray(text)) {
        rawText = text.join('. ');
    } else if (typeof text === 'string') {
        rawText = text;
    } else if (text && typeof text === 'object') {
        rawText = JSON.stringify(text);
    } else {
        rawText = fallback;
    }
    const parts = rawText.split('. ');

    message.error({
        content: (
            <div style={{
                textAlign: 'left',
                minWidth: 280,
                padding: '4px 0',
                display: 'flex',
                flexDirection: 'column',
                gap: 4
            }}>
                <div style={{
                    fontWeight: 700,
                    fontSize: '15px',
                    lineHeight: '22px',
                    color: '#ef4444'
                }}>
                    {parts[0]}{parts.length > 1 ? '.' : ''}
                </div>
                {parts.length > 1 && (
                    <div style={{
                        fontSize: '13px',
                        lineHeight: '18px',
                        color: 'rgba(0,0,0,0.65)',
                        fontWeight: 500
                    }}>
                        {parts[1]}{parts.length > 2 ? '.' : ''}
                    </div>
                )}
                {parts.length > 2 && (
                    <div style={{
                        fontSize: '12px',
                        lineHeight: '16px',
                        opacity: 0.5,
                        marginTop: 2
                    }}>
                        {parts[2]}
                    </div>
                )}
            </div>
        ),
        style: { marginTop: '10vh' },
        icon: <CloseCircleOutlined style={{ fontSize: 22, marginTop: 4 }} />,
        duration: 1,
        className: 'premium-notification-error'
    });
};

export const showSuccessNotification = (msg: string) => {
    message.success({
        content: (
            <div style={{ textAlign: 'left', padding: '4px 0' }}>
                <div style={{ fontWeight: 700, fontSize: '15px', color: '#10b981' }}>Thành công</div>
                <div style={{ fontSize: '13px', color: 'rgba(0,0,0,0.65)' }}>{msg}</div>
            </div>
        ),
        style: { marginTop: '10vh' },
        icon: <CheckCircleOutlined style={{ fontSize: 22, marginTop: 4 }} />,
        duration: 1,
        className: 'premium-notification-success'
    });
};
