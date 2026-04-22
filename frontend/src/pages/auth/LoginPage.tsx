import React, { useState, useEffect, useRef } from 'react';
import { Form, Input, Button, message, Modal, Alert } from 'antd';
import type { InputRef } from 'antd';
import { UserOutlined, LockOutlined, EyeInvisibleOutlined, EyeOutlined, SafetyCertificateOutlined, FileProtectOutlined, CloudServerOutlined, KeyOutlined, WarningOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import authService, { ROLE_CODE_MAP } from '@/services/authService';
import type { User } from '@/types';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { showErrorNotification } from '../../utils/notificationUtils';

const LoginPage: React.FC = () => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const [loading, setLoading] = useState(false);
    const [changePwdOpen, setChangePwdOpen] = useState(false);
    const [changePwdSaving, setChangePwdSaving] = useState(false);
    const [pendingNav, setPendingNav] = useState('/dashboard');
    const [loginWarning, setLoginWarning] = useState<string | null>(null);
    const [lockInfo, setLockInfo] = useState<{ lockedUntil: string; message: string } | null>(null);
    const [remainingSeconds, setRemainingSeconds] = useState(0);
    const [changePwdForm] = Form.useForm();
    const [form] = Form.useForm();
    const usernameRef = useRef<InputRef>(null);
    const passwordRef = useRef<InputRef>(null);
    const submittingRef = useRef(false);
    const navigate = useNavigate();
    const { login } = useAuthStore();

    /** Xử lý sau khi login thành công — fetch permissions rồi kiểm tra mustChangePassword */
    const handleLoginSuccess = async (
        backendUser: { mustChangePassword: boolean },
        accessToken: string,
        frontendUser: User,
        dest: string,
    ) => {
        login(frontendUser, accessToken);
        try {
            const permissions = await authService.getMyPermissions();
            const updatedUser: User = { ...frontendUser, permissions };
            login(updatedUser, accessToken);
        } catch {
            /* permissions fetch failed — continue with empty permissions */
        }
        if (backendUser.mustChangePassword) {
            setPendingNav(dest);
            setChangePwdOpen(true);
        } else {
            navigate(dest);
        }
    };

    const setFieldError = (field: 'username' | 'password', error: string) => {
        form.setFields([{ name: field, errors: [error] }]);
        if (field === 'username') {
            usernameRef.current?.focus();
        } else {
            passwordRef.current?.focus();
        }
    };

    const clearLoginFieldErrors = () => {
        form.setFields([
            { name: 'username', errors: [] },
            { name: 'password', errors: [] },
        ]);
    };

    const handleChangePwd = async (vals: { currentPassword: string; newPassword: string }) => {
        setChangePwdSaving(true);
        try {
            await authService.changePassword(vals.currentPassword, vals.newPassword);
            message.success('Đổi mật khẩu thành công!');
            setChangePwdOpen(false);
            changePwdForm.resetFields();
            navigate(pendingNav);
        } catch (err: any) {
            const text = err?.response?.data?.message ?? 'Đổi mật khẩu thất bại';
            showErrorNotification(text);
        } finally {
            setChangePwdSaving(false);
        }
    };

    useEffect(() => {
        if (!lockInfo) return;

        const expiry = new Date(lockInfo.lockedUntil);
        const updateTimer = () => {
            const seconds = Math.max(0, Math.ceil((expiry.getTime() - Date.now()) / 1000));
            setRemainingSeconds(seconds);
            if (seconds <= 0) {
                setLockInfo(null);
            }
        };

        updateTimer();
        const interval = window.setInterval(updateTimer, 1000);
        return () => window.clearInterval(interval);
    }, [lockInfo]);

    const formatDuration = (seconds: number) => {
        const minutes = Math.floor(seconds / 60);
        const secs = seconds % 60;
        if (minutes > 0) {
            return `${minutes} phút ${secs.toString().padStart(2, '0')} giây`;
        }
        return `${secs} giây`;
    };

    const parseLockedUntilFromMessage = (text: string): string | undefined => {
        const regex = /sau\s+(\d{1,2}:\d{2}:\d{2})\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/i;
        const match = text.match(regex);
        if (!match) return undefined;
        const [, time, day, month, year] = match;
        const normalized = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${time}`;
        const parsed = new Date(normalized);
        return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
    };

    const onFinish = async (values: { username: string; password: string }) => {
        if (submittingRef.current) return;
        if (lockInfo && remainingSeconds > 0) {
            setLoginWarning(lockInfo.message);
            return;
        }
        submittingRef.current = true;
        clearLoginFieldErrors();
        setLoginWarning(null);
        setLoading(true);
        try {
            const res = await authService.login(values.username, values.password);
            const { accessToken, user: backendUser } = res.data;
            setLockInfo(null);
            const rawRoleCode = backendUser.roleCode;
            const mappedRole = ROLE_CODE_MAP[rawRoleCode];
            const role = mappedRole || (rawRoleCode.startsWith('ROLE_') ? rawRoleCode.substring(5) : rawRoleCode);
            const frontendUser: User = {
                id: String(backendUser.id),
                employeeId: backendUser.username,
                fullName: backendUser.fullName,
                email: backendUser.email,
                branchId: backendUser.branchId,
                role,
                roleName: backendUser.roleName,
                departmentName: backendUser.departmentName ?? undefined,
                positionName: backendUser.positionName ?? undefined,
                isActive: true,
            };
            message.success({
                content: <span>Xin chào, <strong>{backendUser.fullName}</strong>! Đăng nhập thành công.</span>,
                duration: 2,
                icon: <KeyOutlined style={{ color: '#4f46e5' }} />,
            });
            handleLoginSuccess(backendUser, accessToken, frontendUser, role === 'ADMIN' ? '/admin/dashboard' : '/dashboard');
        } catch (err: any) {
            const body = err?.response?.data;
            let msg = 'Tài khoản hoặc mật khẩu không đúng';
            let lockedUntil: string | undefined;

            if (body) {
                if (typeof body.message === 'string') {
                    msg = body.message;
                    lockedUntil = parseLockedUntilFromMessage(msg);
                } else if (body.message && typeof body.message === 'object') {
                    msg = body.message.message ?? msg;
                    lockedUntil = body.message.lockedUntil ?? body.lockedUntil;
                    if (!lockedUntil && typeof msg === 'string') {
                        lockedUntil = parseLockedUntilFromMessage(msg);
                    }
                } else {
                    lockedUntil = body.lockedUntil;
                    if (!lockedUntil && typeof body.message === 'string') {
                        msg = body.message;
                        lockedUntil = parseLockedUntilFromMessage(msg);
                    }
                }
            }

            clearLoginFieldErrors();
            if (lockedUntil) {
                setLoginWarning(msg);
                setLockInfo({ lockedUntil: String(lockedUntil), message: msg });
            } else if (msg === 'Tài khoản không tồn tại') {
                setFieldError('username', msg);
            } else {
                setFieldError('password', msg);
            }
        } finally {
            setLoading(false);
            submittingRef.current = false;
        }
    };

    return (
        <>
            <div className="login-page">
                {/* Left — Branding panel */}
                <div className="login-branding">
                    <div className="login-branding-content">
                        <div className="login-branding-badge">ENTERPRISE</div>
                        <h1 className="login-branding-title">BATECO</h1>
                        <p className="login-branding-desc">
                            Hệ thống Quản lý & Ký số Văn bản doanh nghiệp.<br />
                            Số hóa quy trình — Ký số an toàn — Quản trị thông minh.
                        </p>
                        <div className="login-features">
                            <div className="login-feature">
                                <FileProtectOutlined style={{ fontSize: 22 }} />
                                <div>
                                    <strong>Ký số hợp pháp</strong>
                                    <span>Tuân thủ Nghị định 30/2020 & Luật Giao dịch điện tử</span>
                                </div>
                            </div>
                            <div className="login-feature">
                                <SafetyCertificateOutlined style={{ fontSize: 22 }} />
                                <div>
                                    <strong>Bảo mật đa lớp</strong>
                                    <span>JWT + OTP + phân quyền RBAC 5 cấp</span>
                                </div>
                            </div>
                            <div className="login-feature">
                                <CloudServerOutlined style={{ fontSize: 22 }} />
                                <div>
                                    <strong>Cloud-ready</strong>
                                    <span>Triển khai On-premise hoặc Cloud linh hoạt</span>
                                </div>
                            </div>
                        </div>
                    </div>
                    <p className="login-branding-footer">© 2026 BATECO v1.0 — Made in Vietnam 🇻🇳</p>
                </div>

                {/* Right — Login form */}
                <div className="login-form-panel">
                    <div className="login-card">
                        <div className="login-logo">
                            <h1>Đăng nhập</h1>
                            <p>Chào mừng trở lại! Vui lòng đăng nhập để tiếp tục.</p>
                        </div>

                        <Form form={form} name="login" onFinish={onFinish} autoComplete="off" layout="vertical" size="large">
                            <Form.Item name="username" label="Tên đăng nhập" rules={[{ required: true, message: 'Nhập tên đăng nhập' }]}>
                                <Input ref={usernameRef} prefix={<UserOutlined />} placeholder="admin / director / employee..." />
                            </Form.Item>

                            <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, message: 'Nhập mật khẩu' }]}>
                                <Input.Password
                                    ref={passwordRef}
                                    prefix={<LockOutlined />}
                                    placeholder="••••••••"
                                    iconRender={(v) => v ? <EyeOutlined /> : <EyeInvisibleOutlined />}
                                />
                            </Form.Item>
                            {loginWarning && (
                                <Alert
                                    type="warning"
                                    showIcon
                                    message={loginWarning}
                                    style={{ marginBottom: 16 }}
                                />
                            )}

                            <div className="login-actions">
                                <span className="login-session-tip">Phiên đăng nhập: 8 giờ</span>
                                <a href="/forgot-password" title="Khôi phục mật khẩu qua Email">Quên mật khẩu?</a>
                            </div>

                            <Form.Item style={{ marginTop: 20 }}>
                                <Button type="primary" htmlType="submit" className="login-submit" loading={loading} disabled={!!lockInfo && remainingSeconds > 0}>
                                    ĐĂNG NHẬP
                                </Button>
                            </Form.Item>
                        </Form>

                    </div>
                </div>
            </div>

            <Modal
                title="Tài khoản bị khóa tạm thời"
                open={!!lockInfo}
                footer={[
                    <Button key="close" onClick={() => setLockInfo(null)}>
                        Đóng
                    </Button>,
                ]}
                closable
                maskClosable={false}
                width={isMobile ? '100%' : 420}
            >
                <p className="login-lock-modal-message">{lockInfo?.message}</p>
                <p className="login-lock-modal-countdown">
                    Thời gian mở khóa còn: <strong>{formatDuration(remainingSeconds)}</strong>
                </p>
                <p className="login-lock-modal-note">
                    Bạn có thể thử lại khi thanh đếm về 0.
                </p>
            </Modal>

            {/* ── Bắt buộc đổi mật khẩu ── */}
            <Modal
                title={<span><WarningOutlined style={{ color: '#f59e0b', marginRight: 8 }} />Bắt buộc đổi mật khẩu</span>}
                open={changePwdOpen}
                footer={null}
                closable={false}
                maskClosable={false}
                width={isMobile ? '100%' : 420}
            >
                <Alert
                    type="warning"
                    showIcon
                    message="Tài khoản của bạn yêu cầu đổi mật khẩu trước khi sử dụng hệ thống."
                    style={{ marginBottom: 20 }}
                />
                <Form form={changePwdForm} layout="vertical" onFinish={handleChangePwd}>
                    <Form.Item
                        name="currentPassword"
                        label="Mật khẩu hiện tại"
                        rules={[{ required: true, message: 'Nhập mật khẩu hiện tại' }]}
                    >
                        <Input.Password prefix={<LockOutlined />} placeholder="Mật khẩu hiện tại" />
                    </Form.Item>
                    <Form.Item
                        name="newPassword"
                        label="Mật khẩu mới"
                        rules={[
                            { required: true, message: 'Nhập mật khẩu mới' },
                            { min: 8, message: 'Tối thiểu 8 ký tự' },
                        ]}
                    >
                        <Input.Password prefix={<LockOutlined />} placeholder="Tối thiểu 8 ký tự" />
                    </Form.Item>
                    <Form.Item
                        name="confirmPassword"
                        label="Xác nhận mật khẩu mới"
                        dependencies={['newPassword']}
                        rules={[
                            { required: true, message: 'Xác nhận mật khẩu mới' },
                            ({ getFieldValue }) => ({
                                validator(_, value) {
                                    if (!value || getFieldValue('newPassword') === value) return Promise.resolve();
                                    return Promise.reject(new Error('Mật khẩu xác nhận không khớp'));
                                },
                            }),
                        ]}
                    >
                        <Input.Password prefix={<LockOutlined />} placeholder="Nhập lại mật khẩu mới" />
                    </Form.Item>
                    <Button type="primary" htmlType="submit" block loading={changePwdSaving} style={{ marginTop: 4 }}>
                        Đổi mật khẩu & Tiếp tục
                    </Button>
                </Form>
            </Modal>
        </>
    );
};

export default LoginPage;
