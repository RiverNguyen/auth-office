import React, { useEffect, useRef, useState } from 'react';
import { Form, Input, Button, Steps, message, Result } from 'antd';
import { MailOutlined, LockOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import authService from '@/services/authService';
import { showErrorNotification } from '../../utils/notificationUtils';

const ForgotPasswordPage: React.FC = () => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const [step, setStep] = useState(0);
    const [loading, setLoading] = useState(false);
    const [email, setEmail] = useState('');
    const [otp, setOtp] = useState('');
    const [otpDigits, setOtpDigits] = useState<string[]>(Array(6).fill(''));
    const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);
    const otpInputsRef = useRef<Array<HTMLInputElement | null>>([]);
    const navigate = useNavigate();

    const handleSendOTP = async (values: { email: string }) => {
        setLoading(true);
        try {
            await authService.forgotPassword(values.email);
            message.success(`Yêu cầu thành công. Vui lòng kiểm tra Email/SMS. Mã OTP có hiệu lực trong 5 phút.`);
            setEmail(values.email);
            setOtpDigits(Array(6).fill(''));
            setOtp('');
            setOtpSecondsLeft(5 * 60);
            setStep(1);
        } catch (err: any) {
            showErrorNotification(err?.response?.data?.message ?? 'Gửi yêu cầu thất bại');
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOTP = async () => {
        const otpValue = otpDigits.join('');
        if (otpValue.length !== 6) {
            showErrorNotification('Nhập đủ 6 chữ số mã OTP');
            return;
        }
        setLoading(true);
        try {
            await authService.verifyOtp({ email, otp: otpValue });
            setOtp(otpValue);
            message.success('Mã OTP hợp lệ. Vui lòng nhập mật khẩu mới.');
            setStep(2);
        } catch (err: any) {
            showErrorNotification(err?.response?.data?.message ?? 'Mã OTP không đúng hoặc đã hết hạn');
        } finally {
            setLoading(false);
        }
    };

    const handleResetPassword = async (values: { password: string }) => {
        setLoading(true);
        try {
            await authService.resetPassword({
                email,
                otp,
                newPassword: values.password
            });
            setStep(3);
        } catch (err: any) {
            showErrorNotification(err?.response?.data?.message ?? 'Đặt lại mật khẩu thất bại');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (otpSecondsLeft <= 0) return;

        const timer = window.setInterval(() => {
            setOtpSecondsLeft((value) => Math.max(0, value - 1));
        }, 1000);

        return () => window.clearInterval(timer);
    }, [otpSecondsLeft]);

    return (
        <div className="login-page">
            {/* Left — Branding panel (Same as LoginPage) */}
            <div className="login-branding">
                <div className="login-branding-content">
                    <div className="login-branding-badge">ENTERPRISE</div>
                    <h1 className="login-branding-title">BATECO</h1>
                    <p className="login-branding-desc">
                        Hệ thống Quản lý & Ký số Văn bản doanh nghiệp.<br />
                        Số hóa quy trình — Ký số an toàn — Quản trị thông minh.
                    </p>
                </div>
                <p className="login-branding-footer">© 2026 BATECO v1.0 — Made in Vietnam 🇻🇳</p>
            </div>

            {/* Right — Forgot Password form */}
            <div className="login-form-panel">
                <div className="login-card forgot-password-card">
                    <div className="login-logo">
                        <h1>Quên mật khẩu</h1>
                        <p>Vui lòng thực hiện các bước để đặt lại mật khẩu.</p>
                    </div>

                    <Steps
                        current={step}
                        size="small"
                        className="forgot-steps"
                        direction={isMobile ? 'vertical' : 'horizontal'}
                        items={[
                            { title: 'Email' },
                            { title: 'OTP' },
                            { title: 'Mật khẩu mới' },
                        ]}
                    />

                    {step === 0 && (
                        <Form onFinish={handleSendOTP} layout="vertical" size="large">
                            <Form.Item
                                name="email"
                                label="Địa chỉ Email"
                                rules={[{ required: true, type: 'email', message: 'Nhập email hợp lệ' }]}
                            >
                                <Input prefix={<MailOutlined />} placeholder="Email đăng ký hệ thống" />
                            </Form.Item>
                            <Button type="primary" htmlType="submit" className="login-submit" loading={loading} block>
                                Gửi mã OTP
                            </Button>
                            <div className="forgot-actions">
                                <a onClick={() => navigate('/login')}>
                                    ← Quay lại đăng nhập
                                </a>
                            </div>
                        </Form>
                    )}

                    {step === 1 && (
                        <div>
                            <p className="otp-help">
                                Nhập mã OTP 6 chữ số đã gửi đến email của bạn.
                            </p>
                            <p className="otp-timer">
                                {otpSecondsLeft > 0
                                    ? `Mã xác nhận có hiệu lực trong ${otpSecondsLeft}s`
                                    : 'Mã xác nhận đã hết hạn. Vui lòng gửi lại mã OTP.'}
                            </p>
                            <div className="otp-row">
                                {otpDigits.map((digit, index) => (
                                    <input
                                        key={index}
                                        ref={(el) => (otpInputsRef.current[index] = el)}
                                        value={digit}
                                        type="text"
                                        inputMode="numeric"
                                        pattern="[0-9]*"
                                        maxLength={1}
                                        aria-label={`OTP digit ${index + 1}`}
                                        placeholder="•"
                                        onChange={(e) => {
                                            const value = e.target.value.replace(/\D/g, '');
                                            const nextDigits = [...otpDigits];
                                            nextDigits[index] = value ? value.slice(-1) : '';
                                            setOtpDigits(nextDigits);
                                            if (value && index < 5) {
                                                otpInputsRef.current[index + 1]?.focus();
                                            }
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
                                                otpInputsRef.current[index - 1]?.focus();
                                            }
                                        }}
                                        className="otp-cell"
                                    />
                                ))}
                            </div>
                            <Button type="primary" onClick={handleVerifyOTP} className="login-submit" loading={loading} block disabled={otpSecondsLeft <= 0}>
                                Xác thực
                            </Button>
                        </div>
                    )}

                    {step === 2 && (
                        <Form onFinish={handleResetPassword} layout="vertical" size="large">
                            <Form.Item
                                name="password"
                                label="Mật khẩu mới"
                                rules={[{ required: true, min: 8, message: 'Tối thiểu 8 ký tự' }]}
                            >
                                <Input.Password prefix={<LockOutlined />} placeholder="Nhập mật khẩu mới" />
                            </Form.Item>
                            <Form.Item
                                name="confirm"
                                label="Xác nhận mật khẩu"
                                dependencies={['password']}
                                rules={[
                                    { required: true, message: 'Xác nhận mật khẩu' },
                                    ({ getFieldValue }) => ({
                                        validator: (_, v) => v === getFieldValue('password') ? Promise.resolve() : Promise.reject('Mật khẩu không khớp')
                                    })
                                ]}
                            >
                                <Input.Password prefix={<LockOutlined />} placeholder="Xác nhận mật khẩu mới" />
                            </Form.Item>
                            <Button type="primary" htmlType="submit" className="login-submit" loading={loading} block>
                                Đặt lại mật khẩu
                            </Button>
                        </Form>
                    )}

                    {step === 3 && (
                        <Result
                            status="success"
                            title="Đặt lại mật khẩu thành công!"
                            subTitle="Bạn đã có thể đăng nhập bằng mật khẩu mới vừa thiết lập."
                            extra={
                                <Button type="primary" size="large" onClick={() => navigate('/login')} block>
                                    Đăng nhập ngay
                                </Button>
                            }
                        />
                    )}
                </div>
            </div>
        </div>
    );
};

export default ForgotPasswordPage;
