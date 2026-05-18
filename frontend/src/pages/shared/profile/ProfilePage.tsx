import React, { useEffect, useMemo, useState } from 'react';
import { Form, Input, Button, Switch, Select, Upload, message, Row, Col, Avatar, Spin, Typography } from 'antd';
import {
    UserOutlined, SaveOutlined, LockOutlined, BellOutlined, SettingOutlined,
    CameraOutlined, MailOutlined, PhoneOutlined, TeamOutlined, IdcardOutlined,
    CheckCircleFilled, DeleteOutlined, PlusOutlined,
} from '@ant-design/icons';
import { useAuthStore } from '@/store/authStore';
import { useUIStore } from '@/store/uiStore';
import authService, { ROLE_CODE_MAP } from '@/services/authService';
import signatureService from '@/services/signatureService';
import settingsService from '@/services/settingsService';
import notificationService, {
    NotificationPreferences,
} from '@/services/notificationService';
import apiClient from '@/services/apiClient';
import { processSignatureBackground } from '@/utils/imageUtils';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import {
    getSystemNotificationPermission,
    isSystemNotificationSupported,
    requestSystemNotificationPermission,
} from '@/utils/systemNotifications';
import { playNotificationSound } from '@/utils/notificationSound';
import {
    formatExtList,
    getAllowedAvatarExtensions,
    getAllowedSignatureExtensions,
} from '@/utils/allowedFileExtensions';

const NOTIF_TYPES: Array<{
    key: 'systemNotificationsEnabled' | 'documentStatusNotificationsEnabled' | 'signingApprovalNotificationsEnabled';
    title: string;
    description: string;
}> = [
    {
        key: 'systemNotificationsEnabled',
        title: 'Thông báo hệ thống',
        description: 'Bảo trì, nâng cấp, thay đổi chính sách hệ thống',
    },
    {
        key: 'documentStatusNotificationsEnabled',
        title: 'Văn bản mới & cập nhật trạng thái',
        description: 'Nhận thông báo khi có văn bản mới hoặc trạng thái thay đổi',
    },
    {
        key: 'signingApprovalNotificationsEnabled',
        title: 'Yêu cầu ký & duyệt',
        description: 'Nhận thông báo khi có yêu cầu ký hoặc phê duyệt',
    },
];

type SectionProps = { color: string; icon: React.ReactNode; title: string; sub: string };
const SectionHead: React.FC<SectionProps> = ({ color, icon, title, sub }) => (
    <div className="profile-section-head">
        <div className={`profile-icon-box ${color}`}>{icon}</div>
        <div>
            <h2>{title}</h2>
            <p>{sub}</p>
        </div>
    </div>
);

const MisaSignatureImagesSection: React.FC<{ provider?: string }> = ({ provider }) => {
    const [images, setImages] = useState<Array<{ id: string; name: string; imageBase64: string }>>([]);
    const [loading, setLoading] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [generalSettings, setGeneralSettings] = useState<any>(null);
    const allowedSignatureExts = useMemo(
        () => getAllowedSignatureExtensions(generalSettings?.allowedExts),
        [generalSettings],
    );

    useEffect(() => {
        settingsService.getByGroup('general').then(setGeneralSettings).catch(() => {});
    }, []);

    const loadImages = async () => {
        setLoading(true);
        try {
            const res = await signatureService.listMyMisaSignatureImages();
            const list = res?.data ?? res ?? [];
            setImages(Array.isArray(list) ? list : []);
        } catch {
            setImages([]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (provider === 'MISA_ESIGN') void loadImages();
    }, [provider]);

    if (provider !== 'MISA_ESIGN') return null;

    return (
        <div style={{ marginTop: 28, paddingTop: 24, borderTop: '1px solid #e2e8f0' }}>
            <Typography.Title level={5} style={{ marginBottom: 4 }}>Ảnh chữ ký MISA eSign</Typography.Title>
            <Typography.Paragraph type="secondary" style={{ fontSize: 13, marginBottom: 16 }}>
                Tải đúng ảnh chữ ký mẫu bạn đã thêm trong app MISA eSign (khác với ảnh chữ ký E-Office dùng đóng dấu PDF).
            </Typography.Paragraph>
            <Spin spinning={loading}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
                    {images.map((img) => (
                        <div
                            key={img.id}
                            style={{
                                width: 140,
                                padding: 8,
                                borderRadius: 10,
                                border: '1px solid #e2e8f0',
                                background: '#fff',
                                position: 'relative',
                            }}
                        >
                            <div style={{ height: 64, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <img
                                    src={`data:image/png;base64,${img.imageBase64}`}
                                    alt={img.name}
                                    style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                                />
                            </div>
                            <Typography.Text style={{ fontSize: 11, display: 'block', marginTop: 4 }} ellipsis>
                                {img.name}
                            </Typography.Text>
                            <Button
                                type="text"
                                danger
                                size="small"
                                icon={<DeleteOutlined />}
                                style={{ position: 'absolute', top: 4, right: 4 }}
                                onClick={async () => {
                                    try {
                                        await signatureService.deleteMisaSignatureImage(img.id);
                                        message.success('Đã xóa ảnh');
                                        void loadImages();
                                    } catch (e: any) {
                                        message.error(e?.response?.data?.message ?? 'Xóa thất bại');
                                    }
                                }}
                            />
                        </div>
                    ))}
                </div>
                <Upload
                    accept={allowedSignatureExts.join(',')}
                    showUploadList={false}
                    beforeUpload={async (file) => {
                        const ext = '.' + String(file.name ?? '').split('.').pop()?.toLowerCase();
                        if (!allowedSignatureExts.includes(ext)) {
                            message.error(`Định dạng file ${ext} không nằm trong danh sách định dạng chữ ký được phép (${allowedSignatureExts.join(', ')})`);
                            return false;
                        }
                        setUploading(true);
                        try {
                            const processed = await processSignatureBackground(file);
                            const uploadFile = processed instanceof File
                                ? processed
                                : new File([processed], file.name, { type: processed.type || 'image/png' });
                            await signatureService.uploadMisaSignatureImage(uploadFile, file.name.replace(/\.[^.]+$/, ''));
                            message.success('Đã thêm ảnh chữ ký MISA');
                            void loadImages();
                        } catch (e: any) {
                            message.error(e?.response?.data?.message ?? 'Tải ảnh thất bại');
                        } finally {
                            setUploading(false);
                        }
                        return false;
                    }}
                >
                    <Button icon={<PlusOutlined />} loading={uploading}>
                        Thêm ảnh từ app MISA
                    </Button>
                </Upload>
            </Spin>
        </div>
    );
};

const DigitalSignatureConfigForm: React.FC = () => {
    const [form] = Form.useForm();
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [providers, setProviders] = useState<any[]>([]);
    const [selectedProvider, setSelectedProvider] = useState<string | undefined>();

    useEffect(() => {
        const fetchConfig = async () => {
            setLoading(true);
            try {
                // Fetch available providers
                const provRes = await signatureService.getProviders();
                setProviders(provRes.data?.providers || []);

                // Fetch user config
                const config = await authService.getDigitalSignatureConfig();
                if (config) {
                    form.setFieldsValue({
                        provider: config.provider,
                        username: config.username,
                    });
                    setSelectedProvider(config.provider);
                }
            } catch (err) {
                // Ignore
            } finally {
                setLoading(false);
            }
        };
        void fetchConfig();
    }, [form]);

    const onFinish = async (values: any) => {
        try {
            setSaving(true);
            await authService.updateDigitalSignatureConfig(
                values.provider,
                values.username,
                values.password
            );
            message.success('Cập nhật cấu hình Ký số thành công!');
            form.setFieldsValue({ password: '' }); // Clear password after saving
        } catch (err: any) {
            message.error(err?.response?.data?.message || 'Cập nhật cấu hình thất bại');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Spin spinning={loading}>
            <Form form={form} layout="vertical" onFinish={onFinish}>
                <Form.Item 
                    name="provider" 
                    label={<span className="profile-form-label">Phần mềm Ký số (Nhà cung cấp)</span>}
                    rules={[{ required: true, message: 'Vui lòng chọn phần mềm ký số' }]}
                >
                    <Select
                        size="large"
                        placeholder="Chọn nhà cung cấp"
                        onChange={(v) => setSelectedProvider(v)}
                    >
                        {providers.map(p => (
                            <Select.Option key={p.code} value={p.code}>
                                {p.name || p.label || p.code}
                            </Select.Option>
                        ))}
                    </Select>
                </Form.Item>
                <Form.Item 
                    name="username" 
                    label={<span className="profile-form-label">Tài khoản (Tên đăng nhập / Email / Số điện thoại)</span>}
                    rules={[{ required: true, message: 'Vui lòng nhập tài khoản' }]}
                >
                    <Input size="large" placeholder="Tài khoản đăng nhập ký số" />
                </Form.Item>
                <Form.Item 
                    name="password" 
                    label={<span className="profile-form-label">Mật khẩu / Mã PIN (Nhập nếu muốn đổi)</span>}
                    help="Nếu đã lưu mật khẩu trước đó, bạn có thể để trống trường này."
                >
                    <Input.Password size="large" placeholder="Mật khẩu ký số" />
                </Form.Item>
                <Button type="primary" htmlType="submit" size="large" loading={saving} block>
                    Lưu Cấu hình
                </Button>
                <MisaSignatureImagesSection provider={selectedProvider} />
            </Form>
        </Spin>
    );
};

const ProfilePage: React.FC = () => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const { user, setUser } = useAuthStore();
    const [activeTab, setActiveTab] = useState('info');
    const [loading, setLoading] = useState(false);
    const [savingInfo, setSavingInfo] = useState(false);
    const [savingPwd, setSavingPwd] = useState(false);
    const [uploadingAvatar, setUploadingAvatar] = useState(false);
    const [formInfo] = Form.useForm();
    const [formPwd] = Form.useForm();
    const [profile, setProfile] = useState<any>(null);

    const [mySignatureUrl, setMySignatureUrl] = useState<string | null>(null);
    const [generalSettings, setGeneralSettings] = useState<any>(null);
    const allowedAvatarExts = useMemo(
        () => getAllowedAvatarExtensions(generalSettings?.allowedExts),
        [generalSettings],
    );
    const allowedSignatureExts = useMemo(
        () => getAllowedSignatureExtensions(generalSettings?.allowedExts),
        [generalSettings],
    );
    const allowedAvatarLabel = useMemo(() => formatExtList(allowedAvatarExts), [allowedAvatarExts]);
    const allowedSignatureLabel = useMemo(() => formatExtList(allowedSignatureExts), [allowedSignatureExts]);
    const [uploadingSignature, setUploadingSignature] = useState(false);
    const { theme, setTheme, density, setDensity } = useUIStore();
    const [localTheme, setLocalTheme] = useState<'light' | 'dark' | 'auto'>(theme || 'light');
    const [localDensity, setLocalDensity] = useState<'compact' | 'default' | 'comfortable'>(density || 'default');
    const [desktopNotifPerm, setDesktopNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
        isSystemNotificationSupported() ? getSystemNotificationPermission() : 'unsupported'
    );
    const [notificationPrefs, setNotificationPrefs] = useState<NotificationPreferences>({
        emailEnabled: true,
        smsEnabled: false,
        inAppEnabled: true,
        systemNotificationsEnabled: true,
        documentStatusNotificationsEnabled: true,
        signingApprovalNotificationsEnabled: true,
    });
    const [loadingNotificationPrefs, setLoadingNotificationPrefs] = useState(false);
    const [savingNotificationPrefs, setSavingNotificationPrefs] = useState(false);

    const normalizeNotificationPrefs = (prefs: Partial<NotificationPreferences> | null | undefined): NotificationPreferences => ({
        emailEnabled: prefs?.emailEnabled === undefined ? true : !!prefs.emailEnabled,
        smsEnabled: prefs?.smsEnabled === undefined ? false : !!prefs.smsEnabled,
        inAppEnabled: prefs?.inAppEnabled === undefined ? true : !!prefs.inAppEnabled,
        systemNotificationsEnabled:
            prefs?.systemNotificationsEnabled === undefined ? true : !!prefs.systemNotificationsEnabled,
        documentStatusNotificationsEnabled:
            prefs?.documentStatusNotificationsEnabled === undefined ? true : !!prefs.documentStatusNotificationsEnabled,
        signingApprovalNotificationsEnabled:
            prefs?.signingApprovalNotificationsEnabled === undefined ? true : !!prefs.signingApprovalNotificationsEnabled,
    });

    const loadProfile = async () => {
        try {
            setLoading(true);
            const p = await authService.getProfile();
            setProfile(p);
            // Sync lại store để sidebar/app layout phản ánh đúng thông tin mới nhất.
            // Lưu ý: `user` trong store có thể chưa hydrate kịp ở lần mount đầu tiên.
            // Vì vậy cần setUser ngay cả khi store đang null.
            const roleCode = p?.Role?.code;
            const inferredRole = (roleCode && ROLE_CODE_MAP[roleCode]) || user?.role || 'EMPLOYEE';

            setUser({
                ...(user ?? ({} as any)),
                id: String(p?.id ?? user?.id ?? ''),
                employeeId: String(p?.employeeCode ?? user?.employeeId ?? ''),
                fullName: p?.fullName ?? user?.fullName,
                displayName: p?.displayName ?? user?.displayName,
                email: p?.email ?? user?.email,
                phone: p?.phone ?? user?.phone,
                avatar: p?.avatarUrl ?? (user as any)?.avatar,
                branchId: p?.branchId ?? user?.branchId,
                role: inferredRole,
                roleName: p?.Role?.name ?? user?.roleName,
                departmentName: p?.Department?.name ?? user?.departmentName,
                positionName: p?.Position?.name ?? user?.positionName,
                isActive: (p?.status ?? user?.isActive) === 'active' ? true : !!user?.isActive,
            } as any);
            formInfo.setFieldsValue({
                fullName: p?.fullName ?? user?.fullName,
                displayName: p?.displayName ?? user?.displayName ?? '',
                email: p?.email ?? user?.email,
                phone: p?.phone ?? user?.phone ?? '',
                departmentName: p?.Department?.name ?? user?.departmentName,
                positionName: p?.Position?.name ?? user?.positionName,
            });
        } catch {
            // fallback: still render with store user
        } finally {
            setLoading(false);
        }
    };

    const loadSignature = async () => {
        try {
            const r = await signatureService.getMySignature();
            if (r.signatureUrl) setMySignatureUrl(r.signatureUrl);
        } catch {
            // No signature setup yet
        }
    };

    const loadNotificationPreferences = async () => {
        try {
            setLoadingNotificationPrefs(true);
            const prefs = await notificationService.getPreferences();
            setNotificationPrefs(normalizeNotificationPrefs(prefs));
        } catch {
            // Keep default values when API is unavailable.
        } finally {
            setLoadingNotificationPrefs(false);
        }
    };

    useEffect(() => {
        void loadProfile();
        void loadSignature();
        void loadNotificationPreferences();
        settingsService.getByGroup('general').then(setGeneralSettings).catch(() => {});
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (theme) setLocalTheme(theme);
    }, [theme]);

    useEffect(() => {
        if (density) setLocalDensity(density);
    }, [density]);

    const handleUploadSignature = async (file: File) => {
        const ext = '.' + String(file.name ?? '').split('.').pop()?.toLowerCase();
        if (!allowedSignatureExts.includes(ext)) {
            message.error(`Định dạng file ${ext} không nằm trong danh sách định dạng chữ ký được phép (${allowedSignatureExts.join(', ')})`);
            return false;
        }
        // eslint-disable-next-line no-console
        console.log(`[Profile] Uploading signature: name=${file.name}, size=${(file.size/1024).toFixed(2)}KB, type=${file.type}`);
        setUploadingSignature(true);
        try {
            // Xử lý lọc nền trắng tại client trước khi upload
            const processedBlob = await processSignatureBackground(file);
            const processedFile = new File([processedBlob], file.name.replace(/\.[^/.]+$/, "") + ".png", { type: 'image/png' });
            
            const result = await signatureService.uploadSignature(processedFile);
            // eslint-disable-next-line no-console
            console.log(`[Profile] Upload success! New URL: ${result.signatureUrl}`);
            setMySignatureUrl(result.signatureUrl);
            message.success('Đã xử lý xóa nền & tải ảnh chữ ký thành công!');
        } catch (err) {
            // eslint-disable-next-line no-console
            console.error('[Profile] Upload error:', err);
            message.error('Lỗi tải ảnh chữ ký');
        } finally {
            setUploadingSignature(false);
        }
        return false;
    };

    const fullName = profile?.fullName || user?.fullName || '—';
    const displayName = profile?.displayName || user?.displayName || fullName;
    const email = profile?.email || user?.email || '—';
    const dept = profile?.Department?.name || user?.departmentName || '—';
    const pos = profile?.Position?.name || user?.positionName || '—';

    const initials = useMemo(() => {
        // Avatar/initials nên bám theo "Tên hiển thị" (displayName) để đồng nhất với UI.
        // Tránh lỗi lấy thiếu chữ cái đầu (ví dụ "Quản trị viên" bị thành "TV").
        const base = String(displayName || fullName || '').trim();
        if (!base) return 'U';
        const parts = base.split(/\s+/).filter(Boolean);
        // Giới hạn tối đa 3 chữ cái để hiển thị gọn trong Avatar.
        return parts.slice(0, 3).map((w: string) => w[0]).join('').toUpperCase();
    }, [fullName, displayName]);

    const apiBase = (import.meta as ImportMeta & { env: Record<string, string> }).env.VITE_API_URL || '';
    const uploadBase = apiBase
        .replace(/\/api\/v1\/?$/i, '')
        .replace(/\/api\/?$/i, '')
        .replace(/\/$/, '');
    const avatarUrl = profile?.avatarUrl || (user as any)?.avatarUrl || user?.avatar || null;
    const avatarSrc = avatarUrl
        ? avatarUrl.startsWith('http')
            ? avatarUrl
            : `${uploadBase}${avatarUrl}`
        : undefined;

    const mySignatureSrc = mySignatureUrl
        ? mySignatureUrl.startsWith('http') || mySignatureUrl.startsWith('blob:') || mySignatureUrl.startsWith('data:')
            ? mySignatureUrl
            : `${uploadBase}${mySignatureUrl}`
        : undefined;

    const tabs = [
        { key: 'info',         label: 'Thông tin cá nhân', icon: <UserOutlined /> },
        { key: 'password',     label: 'Đổi mật khẩu',     icon: <LockOutlined /> },
        { key: 'digitalSignature', label: 'Cấu hình Ký số', icon: <IdcardOutlined /> },
        { key: 'notification', label: 'Thông báo',          icon: <BellOutlined /> },
        { key: 'settings',     label: 'Giao diện',          icon: <SettingOutlined /> },
    ];

    return (
        <div>
            <Row gutter={isCompact ? [12, 12] : [24, 24]} align="top">
                {/* ── Sidebar ── */}
                <Col xs={24} md={24} lg={6}>
                    {/* Profile Card */}
                    <div className="content-card profile-card-avatar profile-sidebar-space">
                        <div className="profile-banner" />
                        <div className="profile-body">
                            <div className="profile-avatar-wrap">
                                <Avatar size={88} className="profile-avatar" src={avatarSrc}>
                                    {initials}
                                </Avatar>
                                <Upload
                                    showUploadList={false}
                                    accept={allowedAvatarExts.join(',')}
                                    disabled={uploadingAvatar}
                                    customRequest={async ({ file, onSuccess, onError }) => {
                                        try {
                                            setUploadingAvatar(true);
                                            const avatarFile = file as File;
                                            const ext = '.' + String(avatarFile.name ?? '').split('.').pop()?.toLowerCase();
                                            if (!allowedAvatarExts.includes(ext)) {
                                                const err = new Error(`Định dạng file ${ext} không nằm trong danh sách định dạng ảnh được phép (${allowedAvatarExts.join(', ')})`);
                                                message.error(err.message);
                                                onError?.(err as any);
                                                return;
                                            }
                                            const maxAvatarSize = 5 * 1024 * 1024;
                                            if (avatarFile.size > maxAvatarSize) {
                                                const err = new Error('Ảnh đại diện vượt quá dung lượng cho phép (tối đa 5MB).');
                                                message.error(err.message);
                                                onError?.(err as any);
                                                return;
                                            }

                                            const formData = new FormData();
                                            formData.append('file', avatarFile);

                                            const res = await apiClient.post('/api/v1/upload/image', formData, {
                                                headers: { 'Content-Type': 'multipart/form-data' },
                                            });
                                            const url = res.data?.data?.url ?? res.data?.url;
                                            if (!url) throw new Error('No avatar url returned');

                                            const updated = await authService.updateProfile({ avatarUrl: url });
                                            setProfile(updated);
                                            if (user) {
                                                setUser({
                                                    ...user,
                                                    displayName: updated?.displayName ?? user.displayName,
                                                    phone: updated?.phone ?? user.phone,
                                                    departmentName: updated?.Department?.name ?? user.departmentName,
                                                    positionName: updated?.Position?.name ?? user.positionName,
                                                    avatar: updated?.avatarUrl ?? user.avatar,
                                                });
                                            }
                                            message.success('✓ Đã cập nhật ảnh đại diện');
                                            onSuccess?.(updated);
                                        } catch (err: any) {
                                            const status = Number(err?.response?.status || 0);
                                            const raw = err?.response?.data?.message;
                                            const detail = Array.isArray(raw) ? raw.join('; ') : String(raw ?? err?.message ?? '');
                                            const low = detail.toLowerCase();

                                            const friendly =
                                                status === 413 ||
                                                low.includes('file too large') ||
                                                low.includes('limit_file_size') ||
                                                low.includes('payload too large')
                                                    ? 'Ảnh đại diện vượt quá dung lượng cho phép (tối đa 5MB).'
                                                    : (detail || 'Cập nhật ảnh đại diện thất bại');

                                            message.error(friendly);
                                            onError?.(err);
                                        } finally {
                                            setUploadingAvatar(false);
                                        }
                                    }}
                                >
                                    <button title="Thay ảnh đại diện" className="profile-camera-btn">
                                        <CameraOutlined />
                                    </button>
                                </Upload>
                            </div>
                            <p className="profile-name">{displayName}</p>
                            <p className="profile-pos">{pos}</p>
                            {allowedAvatarExts.length > 0 ? (
                                <p className="profile-avatar-ext-hint" style={{ fontSize: 11, color: 'var(--gray-500)', marginTop: 4, marginBottom: 0 }}>
                                    Ảnh đại diện: {allowedAvatarLabel} (tối đa 5MB)
                                </p>
                            ) : null}
                            <div className="profile-meta">
                                <div className="profile-meta-row">
                                    <MailOutlined />
                                    <span className="profile-meta-email">{email}</span>
                                </div>
                                <div className="profile-meta-row">
                                    <TeamOutlined />
                                    <span>{dept}</span>
                                </div>
                                <div className="profile-meta-row">
                                    <CheckCircleFilled />
                                    <span className="profile-status-text">Tài khoản hoạt động</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Tab Navigation */}
                    <div className="content-card">
                        {tabs.map((tab) => (
                            <button
                                key={tab.key}
                                onClick={() => setActiveTab(tab.key)}
                                className={`profile-tab-btn${activeTab === tab.key ? ' active' : ''}`}
                            >
                                {tab.icon}
                                <span>{tab.label}</span>
                            </button>
                        ))}
                    </div>
                </Col>

                {/* ── Main Content ── */}
                <Col xs={24} md={24} lg={18}>
                    <div className="content-card">

                        {/* TAB: Thông tin cá nhân */}
                        {activeTab === 'info' && (
                            <div className="profile-tab-content">
                                <SectionHead color="blue" icon={<UserOutlined />} title="Thông tin cá nhân" sub="Cập nhật thông tin hiển thị trên hệ thống" />
                                <Spin spinning={loading}>
                                <Form form={formInfo} layout="vertical">
                                    <Row gutter={16}>
                                        <Col xs={24} md={12}>
                                            <Form.Item name="fullName" label={<span className="profile-form-label">Họ và tên <span className="profile-form-label-sub">(không thể đổi)</span></span>}>
                                                <Input prefix={<UserOutlined />} disabled size="large" />
                                            </Form.Item>
                                        </Col>
                                        <Col xs={24} md={12}>
                                            <Form.Item name="email" label={<span className="profile-form-label">Email <span className="profile-form-label-sub">(không thể đổi)</span></span>}>
                                                <Input prefix={<MailOutlined />} disabled size="large" />
                                            </Form.Item>
                                        </Col>
                                    </Row>
                                    <Row gutter={16}>
                                        <Col xs={24} md={12}>
                                            <Form.Item
                                                name="displayName"
                                                label={<span className="profile-form-label">Tên hiển thị</span>}
                                                rules={[{ required: true, message: 'Nhập tên hiển thị' }]}
                                            >
                                                <Input prefix={<UserOutlined />} placeholder="VD: Nguyễn Văn A" size="large" />
                                            </Form.Item>
                                        </Col>
                                        <Col xs={24} md={12}>
                                            <Form.Item
                                                name="phone"
                                                label={<span className="profile-form-label">Số điện thoại</span>}
                                                rules={[
                                                    { required: false },
                                                    { pattern: /^[0-9+\-\s()]*$/, message: 'Số điện thoại không hợp lệ' },
                                                ]}
                                            >
                                                <Input prefix={<PhoneOutlined />} placeholder="VD: 0901234567" size="large" />
                                            </Form.Item>
                                        </Col>
                                    </Row>
                                    <Row gutter={16}>
                                        <Col xs={24} md={12}>
                                            <Form.Item name="departmentName" label={<span className="profile-form-label">Phòng ban</span>}>
                                                <Input prefix={<TeamOutlined />} disabled size="large" />
                                            </Form.Item>
                                        </Col>
                                        <Col xs={24} md={8}>
                                            <Form.Item name="positionName" label={<span className="profile-form-label">Chức danh</span>}>
                                                <Input prefix={<IdcardOutlined />} disabled size="large" />
                                            </Form.Item>
                                        </Col>
                                    </Row>
                                    <Button
                                        type="primary"
                                        icon={<SaveOutlined />}
                                        size="large"
                                        loading={savingInfo}
                                        onClick={async () => {
                                            try {
                                                const vals = await formInfo.validateFields(['displayName', 'phone']);
                                                setSavingInfo(true);
                                                const updated = await authService.updateProfile({
                                                    displayName: vals.displayName?.trim(),
                                                    phone: vals.phone?.trim() || undefined,
                                                    avatarUrl: profile?.avatarUrl,
                                                });
                                                setProfile(updated);
                                                // sync minimal data back to store
                                                if (user) {
                                                    setUser({
                                                        ...user,
                                                        displayName: updated?.displayName ?? user.displayName,
                                                        phone: updated?.phone ?? user.phone,
                                                        departmentName: updated?.Department?.name ?? user.departmentName,
                                                        positionName: updated?.Position?.name ?? user.positionName,
                                                        avatar: updated?.avatarUrl ?? user.avatar,
                                                    });
                                                }
                                                message.success('✓ Đã cập nhật hồ sơ');
                                            } catch (e: any) {
                                                if (e?.errorFields) return;
                                                message.error('Cập nhật thất bại');
                                            } finally {
                                                setSavingInfo(false);
                                            }
                                        }}
                                    >
                                        Lưu thay đổi
                                    </Button>
                                </Form>
                                </Spin>

                                <div style={{ marginTop: 40, paddingTop: 24, borderTop: '1px solid #f0f0f0' }}>
                                    <SectionHead
                                        color="purple"
                                        icon={<CameraOutlined />}
                                        title="Chữ ký cá nhân"
                                        sub={`Ảnh chữ ký (${allowedSignatureLabel || '—'}, tối đa 1GB). Hỗ trợ PNG/JPG/JPEG/WebP — tự tách nền khi đóng dấu PDF.`}
                                    />
                                    
                                    <div style={{ marginTop: 16 }}>
                                        {mySignatureUrl ? (
                                            <div style={{ 
                                                marginBottom: 16, 
                                                background: '#fff', 
                                                backgroundImage: 'radial-gradient(#e5e7eb 0.5px, transparent 0.5px), radial-gradient(#e5e7eb 0.5px, #fff 0.5px)',
                                                backgroundSize: '20px 20px',
                                                backgroundPosition: '0 0, 10px 10px',
                                                padding: '20px',
                                                borderRadius: 12,
                                                border: '1px solid #e2e8f0',
                                                display: 'inline-block'
                                            }}>
                                                <div style={{ position: 'relative' }}>
                                                    {/* Text background simulation */}
                                                    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.1, fontSize: 10, lineHeight: '12px', overflow: 'hidden', pointerEvents: 'none', color: '#000', textAlign: 'left' }}>
                                                        {Array(10).fill("Văn bản mẫu để kiểm tra độ trong suốt của chữ ký. ".repeat(5)).join("\n")}
                                                    </div>
                                                    <img 
                                                        src={mySignatureSrc} 
                                                        alt="Chữ ký" 
                                                        style={{ 
                                                            maxHeight: 120, 
                                                            position: 'relative',
                                                            zIndex: 1,
                                                            mixBlendMode: 'multiply',
                                                            display: 'block'
                                                        }} 
                                                    />
                                                </div>
                                                <div style={{ marginTop: 8, fontSize: 11, color: '#64748b', fontWeight: 500 }}>
                                                    ✨ Chế độ xem trước (Đã áp dụng khử nền)
                                                </div>
                                            </div>
                                        ) : (
                                            <p className="text-gray-500 mb-4">Bạn chưa thiết lập chữ ký cá nhân.</p>
                                        )}
                                        
                                        <Upload
                                            accept={allowedSignatureExts.join(',')}
                                            showUploadList={false}
                                            beforeUpload={handleUploadSignature}
                                        >
                                            <Button icon={<CameraOutlined />} loading={uploadingSignature}>
                                                {mySignatureUrl ? 'Đổi chữ ký số' : 'Thêm chữ ký số'}
                                            </Button>
                                        </Upload>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* TAB: Cấu hình Ký số (CA) */}
                        {activeTab === 'digitalSignature' && (
                            <div className="profile-tab-content">
                                <SectionHead color="indigo" icon={<IdcardOutlined />} title="Cấu hình Chữ ký số CA" sub="Cấu hình tài khoản chữ ký số (MISA eSign, VNPT CA,...) để ký văn bản tự động không cần đăng nhập lại." />
                                
                                <Spin spinning={loading}>
                                    <div className="profile-max-form" style={{ marginTop: 24 }}>
                                        <DigitalSignatureConfigForm />
                                    </div>
                                </Spin>
                            </div>
                        )}

                        {/* TAB: Đổi mật khẩu */}
                        {activeTab === 'password' && (
                            <div className="profile-tab-content">
                                <SectionHead color="orange" icon={<LockOutlined />} title="Đổi mật khẩu" sub="Mật khẩu tối thiểu 8 ký tự, bao gồm chữ và số" />
                                <div className="profile-max-form">
                                    <Form form={formPwd} layout="vertical">
                                        <Form.Item name="currentPassword" label={<span className="profile-form-label">Mật khẩu hiện tại</span>} rules={[{ required: true, message: 'Nhập mật khẩu hiện tại' }]}>
                                            <Input.Password placeholder="Nhập mật khẩu hiện tại" size="large" />
                                        </Form.Item>
                                        <Form.Item name="newPassword" label={<span className="profile-form-label">Mật khẩu mới</span>} rules={[{ required: true, min: 8, message: 'Mật khẩu tối thiểu 8 ký tự' }]}>
                                            <Input.Password placeholder="Tối thiểu 8 ký tự" size="large" />
                                        </Form.Item>
                                        <Form.Item
                                            name="confirmPassword"
                                            label={<span className="profile-form-label">Xác nhận mật khẩu mới</span>}
                                            dependencies={['newPassword']}
                                            rules={[
                                                { required: true, message: 'Nhập lại mật khẩu mới' },
                                                ({ getFieldValue }) => ({
                                                    validator(_, value) {
                                                        if (!value || getFieldValue('newPassword') === value) return Promise.resolve();
                                                        return Promise.reject(new Error('Mật khẩu không khớp'));
                                                    },
                                                }),
                                            ]}
                                        >
                                            <Input.Password placeholder="Nhập lại mật khẩu mới" size="large" />
                                        </Form.Item>
                                        <Button
                                            type="primary"
                                            block
                                            size="large"
                                            loading={savingPwd}
                                            onClick={async () => {
                                                try {
                                                    const vals = await formPwd.validateFields();
                                                    setSavingPwd(true);
                                                    await authService.changePassword(vals.currentPassword, vals.newPassword);
                                                    message.success('✓ Đổi mật khẩu thành công');
                                                    formPwd.resetFields();
                                                } catch (e: any) {
                                                    if (e?.errorFields) return;
                                                    message.error(e?.response?.data?.message ?? 'Đổi mật khẩu thất bại');
                                                } finally {
                                                    setSavingPwd(false);
                                                }
                                            }}
                                        >
                                            Đổi mật khẩu
                                        </Button>
                                    </Form>
                                </div>
                            </div>
                        )}

                        {/* TAB: Thông báo */}
                        {activeTab === 'notification' && (
                            <div className="profile-tab-content">
                                <SectionHead color="green" icon={<BellOutlined />} title="Cài đặt thông báo" sub="Chọn kênh và loại thông báo bạn muốn nhận" />
                                <Spin spinning={loadingNotificationPrefs}>
                                <div className="profile-notif-sections">
                                    <div>
                                        <p className="profile-notif-section-title">Kênh nhận thông báo</p>
                                        <div className="profile-notif-list">
                                            <div key="sound-notif" className="profile-notif-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                <span className="profile-notif-row-label">Âm thanh khi có thông báo</span>
                                                <Button
                                                    size="small"
                                                    type="link"
                                                    style={{ padding: 0 }}
                                                    onClick={() => playNotificationSound()}
                                                >
                                                    🔉 Nghe thử
                                                </Button>
                                            </div>
                                            <div className="profile-notif-row">
                                                <span className="profile-notif-row-label">Gửi Email</span>
                                                <Switch
                                                    checked={notificationPrefs.emailEnabled}
                                                    onChange={(checked) =>
                                                        setNotificationPrefs((prev) => ({
                                                            ...prev,
                                                            emailEnabled: checked,
                                                        }))
                                                    }
                                                />
                                            </div>
                                            <div className="profile-notif-row">
                                                <span className="profile-notif-row-label">Gửi SMS</span>
                                                <Switch
                                                    checked={notificationPrefs.smsEnabled}
                                                    onChange={(checked) =>
                                                        setNotificationPrefs((prev) => ({
                                                            ...prev,
                                                            smsEnabled: checked,
                                                        }))
                                                    }
                                                />
                                            </div>
                                            {isSystemNotificationSupported() ? (
                                                <div key="desktop-notif" className="profile-notif-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                    <span className="profile-notif-row-label">Thông báo máy tính</span>
                                                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                                        <Switch 
                                                            checked={desktopNotifPerm === 'granted'} 
                                                            disabled={desktopNotifPerm === 'denied'}
                                                        />
                                                        {desktopNotifPerm !== 'granted' && (
                                                            <Button
                                                                size="small"
                                                                type="primary"
                                                                onClick={async () => {
                                                                    const p = await requestSystemNotificationPermission();
                                                                    setDesktopNotifPerm(p);
                                                                    if (p === 'granted') message.success('✓ Đã bật thông báo máy tính');
                                                                    else if (p === 'denied') message.warning('Trình duyệt đã chặn quyền thông báo');
                                                                }}
                                                            >
                                                                Kiểm tra
                                                            </Button>
                                                        )}
                                                    </div>
                                                </div>
                                            ) : (
                                                <div key="desktop-notif" className="profile-notif-row" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                                    <span className="profile-notif-row-label">Thông báo máy tính</span>
                                                    <p className="profile-notif-row-sub" style={{ margin: 0 }}>
                                                        Thông báo native chỉ hoạt động trên HTTPS hoặc localhost. Hiện tại trang đang chạy trên HTTP nên tính năng này không thể bật.
                                                    </p>
                                                </div>
                                            )}
                                            <div className="profile-notif-row">
                                                <span className="profile-notif-row-label">Thông báo trong ứng dụng</span>
                                                <Switch
                                                    checked={notificationPrefs.inAppEnabled}
                                                    onChange={(checked) =>
                                                        setNotificationPrefs((prev) => ({
                                                            ...prev,
                                                            inAppEnabled: checked,
                                                        }))
                                                    }
                                                />
                                            </div>
                                        </div>
                                    </div>
                                    <div>
                                        <p className="profile-notif-section-title">Loại thông báo</p>
                                        <div className="profile-notif-list">
                                            {NOTIF_TYPES.map((item) => (
                                                <div key={item.key} className="profile-notif-row">
                                                    <div>
                                                        <p className="profile-notif-row-label">{item.title}</p>
                                                        <p className="profile-notif-row-sub">{item.description}</p>
                                                    </div>
                                                    <Switch
                                                        checked={notificationPrefs[item.key]}
                                                        onChange={(checked) =>
                                                            setNotificationPrefs((prev) => ({
                                                                ...prev,
                                                                [item.key]: checked,
                                                            }))
                                                        }
                                                    />
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                    <Button
                                        type="primary"
                                        size="large"
                                        loading={savingNotificationPrefs}
                                        onClick={async () => {
                                            try {
                                                setSavingNotificationPrefs(true);
                                                const saved =
                                                    await notificationService.updatePreferences(
                                                        notificationPrefs,
                                                    );
                                                setNotificationPrefs(normalizeNotificationPrefs(saved));
                                                message.success(
                                                    '✓ Đã lưu cài đặt thông báo',
                                                );
                                            } catch {
                                                message.error(
                                                    'Không thể lưu cài đặt thông báo',
                                                );
                                            } finally {
                                                setSavingNotificationPrefs(false);
                                            }
                                        }}
                                    >
                                        Lưu cài đặt
                                    </Button>
                                </div>
                                </Spin>
                            </div>
                        )}

                        {/* TAB: Giao diện */}
                        {activeTab === 'settings' && (
                            <div className="profile-tab-content">
                                <SectionHead color="purple" icon={<SettingOutlined />} title="Cài đặt giao diện" sub="Tuỳ chỉnh hiển thị theo sở thích cá nhân" />
                                <div style={{ maxWidth: 800 }}>
                                    <style dangerouslySetInnerHTML={{ __html: `
                                        .theme-card-grid {
                                            display: grid;
                                            grid-template-columns: repeat(3, 1fr);
                                            gap: 16px;
                                            margin-top: 12px;
                                            margin-bottom: 24px;
                                        }
                                        @media (max-width: 600px) {
                                            .theme-card-grid {
                                                grid-template-columns: 1fr;
                                            }
                                        }
                                        .theme-card, .density-card {
                                            border-radius: 12px;
                                            border: 2px solid #e2e8f0;
                                            padding: 16px;
                                            cursor: pointer;
                                            transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
                                            display: flex;
                                            flex-direction: column;
                                            align-items: center;
                                            background: #ffffff;
                                            position: relative;
                                            overflow: hidden;
                                            color: #1e293b;
                                        }
                                        .theme-card:hover, .density-card:hover {
                                            border-color: #cbd5e1;
                                            transform: translateY(-2px);
                                            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
                                        }
                                        .theme-card.active, .density-card.active {
                                            border-color: #3b82f6;
                                            background: #f0fdf4;
                                        }
                                        .theme-card .card-title, .density-card .card-title {
                                            font-weight: 600;
                                            font-size: 13px;
                                            color: #1e293b;
                                        }
                                        .theme-card .card-subtext, .density-card .card-subtext {
                                            font-size: 11px;
                                            color: #64748b;
                                            margin-top: 4px;
                                        }
                                        
                                        .theme-preview-mini {
                                            width: 100%;
                                            height: 70px;
                                            border-radius: 6px;
                                            margin-bottom: 12px;
                                            border: 1px solid #e2e8f0;
                                            position: relative;
                                            overflow: hidden;
                                        }
                                        .theme-preview-mini.light {
                                            background: #f8fafc;
                                        }
                                        .theme-preview-mini.dark {
                                            background: #0f172a;
                                        }
                                        .theme-preview-mini.auto {
                                            background: linear-gradient(135deg, #f8fafc 50%, #0f172a 50%);
                                        }
                                        .theme-preview-mini .mini-header {
                                            height: 12px;
                                            background: #3b82f6;
                                            width: 100%;
                                        }
                                        .theme-preview-mini.dark .mini-header {
                                            background: #1e293b;
                                        }
                                        .theme-preview-mini .mini-sidebar {
                                            position: absolute;
                                            left: 0;
                                            top: 12px;
                                            bottom: 0;
                                            width: 16px;
                                            background: #e2e8f0;
                                        }
                                        .theme-preview-mini.dark .mini-sidebar {
                                            background: #1e293b;
                                        }
                                        .theme-preview-mini .mini-content {
                                            position: absolute;
                                            left: 22px;
                                            top: 18px;
                                            right: 6px;
                                            height: 8px;
                                            background: #cbd5e1;
                                            border-radius: 2px;
                                        }
                                        .theme-preview-mini .mini-content-2 {
                                            position: absolute;
                                            left: 22px;
                                            top: 30px;
                                            right: 12px;
                                            height: 6px;
                                            background: #cbd5e1;
                                            border-radius: 2px;
                                        }
                                        .theme-preview-mini.dark .mini-content,
                                        .theme-preview-mini.dark .mini-content-2 {
                                            background: #475569;
                                        }
                                        
                                        .density-card-grid {
                                            display: grid;
                                            grid-template-columns: repeat(3, 1fr);
                                            gap: 16px;
                                            margin-top: 12px;
                                        }
                                        @media (max-width: 600px) {
                                            .density-card-grid {
                                                grid-template-columns: 1fr;
                                            }
                                        }
                                        .density-icon-preview {
                                            height: 50px;
                                            display: flex;
                                            align-items: center;
                                            justify-content: center;
                                            margin-bottom: 8px;
                                            width: 100%;
                                        }
                                        .density-line-container {
                                            display: flex;
                                            flex-direction: column;
                                            width: 60%;
                                        }
                                        .density-line {
                                            height: 4px;
                                            background: #94a3b8;
                                            border-radius: 2px;
                                            width: 100%;
                                        }

                                        /* DARK MODE STYLES */
                                        [data-theme="dark"] .theme-card,
                                        [data-theme="dark"] .density-card {
                                            background: #1e293b;
                                            border-color: #334155;
                                            color: #f8fafc;
                                        }
                                        [data-theme="dark"] .theme-card:hover,
                                        [data-theme="dark"] .density-card:hover {
                                            border-color: #475569;
                                            background: #273549;
                                            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
                                        }
                                        [data-theme="dark"] .theme-card.active,
                                        [data-theme="dark"] .density-card.active {
                                            border-color: #3b82f6;
                                            background: rgba(59, 130, 246, 0.15);
                                        }
                                        [data-theme="dark"] .theme-card .card-title,
                                        [data-theme="dark"] .density-card .card-title {
                                            color: #f8fafc;
                                        }
                                        [data-theme="dark"] .theme-card .card-subtext,
                                        [data-theme="dark"] .density-card .card-subtext {
                                            color: #94a3b8;
                                        }
                                        [data-theme="dark"] .theme-preview-mini {
                                            border-color: #334155;
                                        }
                                        [data-theme="dark"] .theme-preview-mini.light {
                                            background: #334155;
                                        }
                                    ` }} />

                                    <div style={{ marginBottom: 12 }}>
                                        <span className="profile-form-label" style={{ fontWeight: 600, fontSize: 14 }}>🎨 Chủ đề giao diện</span>
                                        <p style={{ margin: '4px 0 12px 0', fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>Lựa chọn màu sắc chủ đạo phù hợp với môi trường làm việc của bạn</p>
                                    </div>

                                    <div className="theme-card-grid">
                                        <div 
                                            className={`theme-card ${localTheme === 'light' ? 'active' : ''}`}
                                            onClick={() => {
                                                setLocalTheme('light');
                                                setTheme('light');
                                                message.success('☀️ Đã kích hoạt giao diện Sáng');
                                            }}
                                        >
                                            <div className="theme-preview-mini light">
                                                <div className="mini-header" />
                                                <div className="mini-sidebar" />
                                                <div className="mini-content" />
                                                <div className="mini-content-2" />
                                            </div>
                                            <span className="card-title">☀️ Giao diện Sáng</span>
                                        </div>

                                        <div 
                                            className={`theme-card ${localTheme === 'dark' ? 'active' : ''}`}
                                            onClick={() => {
                                                setLocalTheme('dark');
                                                setTheme('dark');
                                                message.success('🌙 Đã kích hoạt giao diện Tối');
                                            }}
                                        >
                                            <div className="theme-preview-mini dark">
                                                <div className="mini-header" />
                                                <div className="mini-sidebar" />
                                                <div className="mini-content" />
                                                <div className="mini-content-2" />
                                            </div>
                                            <span className="card-title">🌙 Giao diện Tối</span>
                                        </div>

                                        <div 
                                            className={`theme-card ${localTheme === 'auto' ? 'active' : ''}`}
                                            onClick={() => {
                                                setLocalTheme('auto');
                                                setTheme('auto');
                                                message.success('🔄 Đã đồng bộ giao diện theo hệ thống');
                                            }}
                                        >
                                            <div className="theme-preview-mini auto">
                                                <div className="mini-header" style={{ background: 'transparent' }} />
                                                <div className="mini-sidebar" style={{ background: 'transparent' }} />
                                                <div className="mini-content" style={{ background: 'rgba(148, 163, 184, 0.4)' }} />
                                            </div>
                                            <span className="card-title">🔄 Tự động (Hệ thống)</span>
                                        </div>
                                    </div>

                                    <div style={{ marginBottom: 12, marginTop: 32 }}>
                                        <span className="profile-form-label" style={{ fontWeight: 600, fontSize: 14 }}>📏 Mật độ hiển thị</span>
                                        <p style={{ margin: '4px 0 12px 0', fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>Thay đổi kích thước font chữ và khoảng cách đệm (padding) để tối ưu không gian hiển thị</p>
                                    </div>

                                    <div className="density-card-grid">
                                        <div 
                                            className={`density-card ${localDensity === 'compact' ? 'active' : ''}`}
                                            onClick={() => {
                                                setLocalDensity('compact');
                                                setDensity('compact');
                                                message.success('📏 Đã chuyển sang mật độ Thu gọn');
                                            }}
                                        >
                                            <div className="density-icon-preview">
                                                <div className="density-line-container" style={{ gap: '4px' }}>
                                                    <div className="density-line" />
                                                    <div className="density-line" />
                                                    <div className="density-line" />
                                                </div>
                                            </div>
                                            <span className="card-title">Thu gọn</span>
                                            <span className="card-subtext">Tiết kiệm không gian</span>
                                        </div>

                                        <div 
                                            className={`density-card ${localDensity === 'default' ? 'active' : ''}`}
                                            onClick={() => {
                                                setLocalDensity('default');
                                                setDensity('default');
                                                message.success('📏 Đã chuyển sang mật độ Mặc định');
                                            }}
                                        >
                                            <div className="density-icon-preview">
                                                <div className="density-line-container" style={{ gap: '8px' }}>
                                                    <div className="density-line" />
                                                    <div className="density-line" />
                                                    <div className="density-line" />
                                                </div>
                                            </div>
                                            <span className="card-title">Mặc định</span>
                                            <span className="card-subtext">Cân bằng & tự nhiên</span>
                                        </div>

                                        <div 
                                            className={`density-card ${localDensity === 'comfortable' ? 'active' : ''}`}
                                            onClick={() => {
                                                setLocalDensity('comfortable');
                                                setDensity('comfortable');
                                                message.success('📏 Đã chuyển sang mật độ Rộng rãi');
                                            }}
                                        >
                                            <div className="density-icon-preview">
                                                <div className="density-line-container" style={{ gap: '12px' }}>
                                                    <div className="density-line" />
                                                    <div className="density-line" />
                                                    <div className="density-line" />
                                                </div>
                                            </div>
                                            <span className="card-title">Rộng rãi</span>
                                            <span className="card-subtext">Dễ nhìn, thoáng đãng</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                    </div>
                </Col>
            </Row>
        </div>
    );
};

export default ProfilePage;
