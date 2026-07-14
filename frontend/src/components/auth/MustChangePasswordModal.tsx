/**
 * Modal bắt buộc đổi mật khẩu khi Supplier /me.must_change_password = true.
 * false → không hiện.
 */
import React, { useEffect, useState } from 'react';
import { Alert, Button, Form, Input, Modal, message } from 'antd';
import { LockOutlined, WarningOutlined } from '@ant-design/icons';
import authService from '@/services/authService';
import { useAuthStore } from '@/store/authStore';
import { useMediaQuery } from '@/hooks/useMediaQuery';

const MustChangePasswordModal: React.FC = () => {
  const isMobile = useMediaQuery('(max-width: 768px)');
  const { user, setUser } = useAuthStore();
  const mustChange = Boolean(user?.mustChangePassword);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  useEffect(() => {
    setOpen(mustChange);
    if (!mustChange) form.resetFields();
  }, [mustChange, form]);

  const onFinish = async (vals: {
    currentPassword: string;
    newPassword: string;
  }) => {
    try {
      setSaving(true);
      await authService.changePassword(vals.currentPassword, vals.newPassword);
      message.success('Đổi mật khẩu thành công!');
      form.resetFields();
      if (user) setUser({ ...user, mustChangePassword: false });
      setOpen(false);
    } catch (err: any) {
      message.error(
        err?.response?.data?.error?.message ||
          err?.response?.data?.message ||
          err?.message ||
          'Đổi mật khẩu thất bại',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={
        <span>
          <WarningOutlined style={{ color: '#f59e0b', marginRight: 8 }} />
          Bắt buộc đổi mật khẩu
        </span>
      }
      open={open}
      footer={null}
      closable={false}
      maskClosable={false}
      keyboard={false}
      width={isMobile ? '100%' : 420}
      destroyOnClose
    >
      <Alert
        type="warning"
        showIcon
        message="Tài khoản của bạn yêu cầu đổi mật khẩu trước khi sử dụng hệ thống."
        style={{ marginBottom: 20 }}
      />
      <Form form={form} layout="vertical" onFinish={onFinish}>
        <Form.Item
          name="currentPassword"
          label="Mật khẩu hiện tại"
          rules={[{ required: true, message: 'Nhập mật khẩu hiện tại' }]}
        >
          <Input.Password
            prefix={<LockOutlined />}
            placeholder="Mật khẩu hiện tại"
          />
        </Form.Item>
        <Form.Item
          name="newPassword"
          label="Mật khẩu mới"
          rules={[
            { required: true, message: 'Nhập mật khẩu mới' },
            { min: 8, message: 'Tối thiểu 8 ký tự' },
          ]}
        >
          <Input.Password
            prefix={<LockOutlined />}
            placeholder="Tối thiểu 8 ký tự"
          />
        </Form.Item>
        <Form.Item
          name="confirmPassword"
          label="Xác nhận mật khẩu mới"
          dependencies={['newPassword']}
          rules={[
            { required: true, message: 'Xác nhận mật khẩu mới' },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue('newPassword') === value) {
                  return Promise.resolve();
                }
                return Promise.reject(new Error('Mật khẩu xác nhận không khớp'));
              },
            }),
          ]}
        >
          <Input.Password
            prefix={<LockOutlined />}
            placeholder="Nhập lại mật khẩu mới"
          />
        </Form.Item>
        <Button
          type="primary"
          htmlType="submit"
          block
          loading={saving}
          style={{ marginTop: 4 }}
        >
          Đổi mật khẩu & Tiếp tục
        </Button>
      </Form>
    </Modal>
  );
};

export default MustChangePasswordModal;
