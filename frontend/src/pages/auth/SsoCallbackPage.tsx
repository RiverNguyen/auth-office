import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Spin, Typography, message } from "antd";
import { KeyOutlined } from "@ant-design/icons";
import { useNavigate, useSearchParams } from "react-router-dom";
import authService from "@/services/authService";
import { useAuthStore } from "@/store/authStore";
import { mapBackendAuthUser } from "@/utils/supplierSessionUser";
import { redirectToSupplierLogin } from "@/utils/supplierAuth";

const { Text, Title } = Typography;

const SsoCallbackPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { login } = useAuthStore();
  const exchangeStartedRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const code = searchParams.get("code")?.trim();

    if (!code) {
      redirectToSupplierLogin();
      return;
    }

    if (!/^[a-fA-F0-9]{64}$/.test(code)) {
      setError("Mã đăng nhập SSO không hợp lệ");
      return;
    }

    if (exchangeStartedRef.current) return;
    exchangeStartedRef.current = true;

    const exchange = async () => {
      try {
        const res = await authService.ssoExchange(code);
        const payload = res?.data ?? res;
        const backendUser = payload.user;
        const accessToken = payload.accessToken;

        if (!backendUser || !accessToken) {
          throw new Error("Phản hồi SSO không hợp lệ");
        }

        const frontendUser = mapBackendAuthUser(backendUser);

        login(frontendUser, accessToken);
        message.success({
          content: (
            <span>
              Xin chào, <strong>{frontendUser.fullName}</strong>! Đăng nhập SSO
              thành công.
            </span>
          ),
          duration: 2,
          icon: <KeyOutlined style={{ color: "#4f46e5" }} />,
        });
        navigate(
          frontendUser.role === "ADMIN" ? "/admin/dashboard" : "/dashboard",
          { replace: true },
        );
      } catch (err: any) {
        const body = err?.response?.data;
        const text =
          body?.message ||
          body?.error ||
          err?.message ||
          "Đăng nhập SSO thất bại, vui lòng đăng nhập lại";
        setError(
          typeof text === "string"
            ? text
            : "Đăng nhập SSO thất bại, vui lòng đăng nhập lại",
        );
      }
    };

    void exchange();
  }, [login, navigate, searchParams]);

  return (
    <div className="login-page">
      <div className="login-form-panel" style={{ margin: "0 auto" }}>
        <Card style={{ width: 420, maxWidth: "calc(100vw - 32px)" }}>
          <div style={{ textAlign: "center", marginBottom: 20 }}>
            <Title level={3}>Đăng nhập SSO</Title>
            <Text type="secondary">
              Đang xác thực mã đăng nhập từ Supplier...
            </Text>
          </div>

          {error ? (
            <>
              <Alert
                type="error"
                showIcon
                message={error}
                style={{ marginBottom: 16 }}
              />
              <Button type="primary" block onClick={redirectToSupplierLogin}>
                Quay lại đăng nhập Supplier
              </Button>
            </>
          ) : (
            <div style={{ textAlign: "center", padding: 24 }}>
              <Spin size="large" />
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};

export default SsoCallbackPage;
