import React, { useEffect } from 'react';
import { Button, Card, Spin, Typography } from 'antd';
import { redirectToSupplierLogin } from '@/utils/supplierAuth';

const { Text, Title } = Typography;

const RedirectToSupplierLogin: React.FC = () => {
  useEffect(() => {
    redirectToSupplierLogin();
  }, []);

  return (
    <div className="login-page">
      <div className="login-form-panel" style={{ margin: '0 auto' }}>
        <Card style={{ width: 420, maxWidth: 'calc(100vw - 32px)', textAlign: 'center' }}>
          <Title level={3}>Đăng nhập SSO</Title>
          <Text type="secondary">Đang chuyển sang trang đăng nhập Supplier...</Text>
          <div style={{ padding: 24 }}>
            <Spin size="large" />
          </div>
          <Button type="primary" block onClick={redirectToSupplierLogin}>
            Mở trang đăng nhập Supplier
          </Button>
        </Card>
      </div>
    </div>
  );
};

export default RedirectToSupplierLogin;
