import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, message } from "antd";
import { KeyOutlined } from "@ant-design/icons";
import { useNavigate, useSearchParams } from "react-router-dom";
import authService from "@/services/authService";
import { useAuthStore } from "@/store/authStore";
import { mapBackendAuthUser } from "@/utils/supplierSessionUser";
import { redirectToSupplierLogin } from "@/utils/supplierAuth";
import { saveAuthTokens } from "@/utils/authTokenStorage";
import logoImg from "@/assets/logo-bateco.png";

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
        const res = await authService.ssoExchange(code, {
          remember_me: false,
          device_label: "B-Office Web",
        });
        const payload = res?.data ?? res;
        const backendUser = payload.user;
        const accessToken = payload.accessToken;
        const supplierAccessToken =
          payload.supplier_access_token || payload.access_token || null;

        if (!backendUser || !accessToken) {
          throw new Error("Phản hồi SSO không hợp lệ");
        }

        if (!supplierAccessToken) {
          throw new Error(
            "Thiếu token Supplier — không thể gọi API hồ sơ cá nhân",
          );
        }

        saveAuthTokens({
          token: accessToken,
          supplierAccessToken,
          refreshToken:
            payload.supplier_refresh_token ?? payload.refresh_token ?? null,
          accessExpiresAt: payload.expires_at ?? null,
          refreshExpiresAt: payload.refresh_expires_at ?? null,
          rememberMe: Boolean(payload.remember_me),
        });

        const frontendUser = mapBackendAuthUser(backendUser);
        // Phải lưu JWT trước — apiClient đọc token từ store/cookie
        login(frontendUser, accessToken);

        try {
          const permissions = await authService.getMyPermissions();
          if (Array.isArray(permissions)) {
            const latest = useAuthStore.getState().user;
            if (latest) {
              useAuthStore.getState().setUser({ ...latest, permissions });
            }
          }
        } catch {
          // Giữ permissions từ SSO exchange nếu có
        }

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
    <div className="sso-auth-page">
      {error ? (
        <div className="sso-auth-error">
          <img src={logoImg} alt="Bateco" className="sso-auth-logo" />
          <Alert
            type="error"
            showIcon
            message={error}
            style={{ marginBottom: 16, maxWidth: 420, width: "100%" }}
          />
          <Button type="primary" onClick={redirectToSupplierLogin}>
            Quay lại đăng nhập Supplier
          </Button>
        </div>
      ) : (
        <img
          src={logoImg}
          alt="Bateco"
          className="sso-auth-logo sso-auth-logo-pulse"
        />
      )}
    </div>
  );
};

export default SsoCallbackPage;
