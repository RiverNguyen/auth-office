import React, { useEffect, useState } from "react";
import { Alert, Button } from "antd";
import { useSearchParams } from "react-router-dom";
import { redirectToSupplierLogin } from "@/utils/supplierAuth";
import { clearAuthTokens } from "@/utils/authTokenStorage";
import logoImg from "@/assets/logo-bateco.png";

const ERROR_TEXT: Record<string, string> = {
  SSO_CODE_INVALID: "Mã đăng nhập SSO không hợp lệ",
  SSO_CODE_APP_MISMATCH: "Mã đăng nhập SSO không đúng ứng dụng",
  SSO_CODE_ALREADY_USED: "Mã đăng nhập SSO đã được sử dụng",
  SSO_CODE_EXPIRED: "Mã đăng nhập SSO đã hết hạn",
  SSO_CLIENT_INVALID: "Cấu hình SSO chưa hợp lệ",
  SSO_CLIENT_SECRET_INVALID: "Cấu hình SSO chưa hợp lệ",
  SSO_USER_INVALID: "Tài khoản SSO không khả dụng",
  TOKEN_APP_MISMATCH: "Phiên đăng nhập không thuộc B-Office",
};

/**
 * Error screen only. The one-time code is exchanged by the BFF at
 * GET /sso/callback, which sets HttpOnly cookies and redirects home.
 */
const SsoCallbackPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const errorCode = searchParams.get("error")?.trim() || "";
  const [error] = useState(
    ERROR_TEXT[errorCode] || "Đăng nhập SSO thất bại, vui lòng đăng nhập lại",
  );

  useEffect(() => {
    clearAuthTokens();
  }, []);

  return (
    <div className="sso-auth-page">
      <div className="sso-auth-error">
        <img src={logoImg} alt="Bateco" className="sso-auth-logo" />
        <Alert
          type="error"
          showIcon
          message={error}
          style={{ marginBottom: 16, maxWidth: 420, width: "100%" }}
        />
        <Button type="primary" onClick={redirectToSupplierLogin}>
          Đăng nhập lại
        </Button>
      </div>
    </div>
  );
};

export default SsoCallbackPage;
