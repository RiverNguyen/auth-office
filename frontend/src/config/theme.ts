import type { ThemeConfig } from 'antd';

export const lightTheme: ThemeConfig = {
    token: {
        colorPrimary: '#4f46e5',
        colorSuccess: '#10b981',
        colorWarning: '#f59e0b',
        colorError: '#ef4444',
        colorInfo: '#3b82f6',
        borderRadius: 10,
        fontFamily: "'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        fontSize: 14,
        colorBgContainer: '#ffffff',
        colorBgLayout: '#f1f5f9',
        colorBorder: '#cbd5e1',
        colorText: '#1e293b',
        colorTextSecondary: '#64748b',
    },
    components: {
        Layout: {
            siderBg: '#0f172a',
            headerBg: '#ffffff',
            headerHeight: 64,
        },
        Menu: {
            darkItemBg: 'transparent',
            darkItemSelectedBg: '#4f46e5',
            darkItemHoverBg: 'rgba(255,255,255,0.06)',
            itemBorderRadius: 10,
        },
        Button: {
            borderRadius: 10,
            controlHeight: 40,
            primaryShadow: '0 4px 12px rgba(79, 70, 229, 0.25)',
        },
        Input: {
            borderRadius: 10,
            controlHeight: 42,
        },
        Select: {
            borderRadius: 10,
            controlHeight: 42,
        },
        Table: {
            headerBg: '#f8fafc',
            borderRadius: 0,
        },
        Card: {
            borderRadius: 14,
        },
        Modal: {
            borderRadius: 14,
        },
        Tag: {
            borderRadiusSM: 12,
        },
    },
};

export const darkTheme: ThemeConfig = {
    ...lightTheme,
    token: {
        ...lightTheme.token,
        colorBgContainer: '#1e293b',
        colorBgLayout: '#0f172a',
        colorBgElevated: '#1e293b',
        colorBorder: '#475569',
        colorText: '#e2e8f0',
        colorTextSecondary: '#94a3b8',
    },
};
