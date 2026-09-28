import React, { useEffect } from "react";
import { Button } from "antd";
import { Navigate } from "react-router-dom";
import { redirectToGatewayLogin } from "@/utils/supplierAuth";
import { useAuthStore } from "@/store/authStore";
import { useAuthReady } from "@/hooks/useAuthReady";

const logoImg = "/logo-auth.png";

/**
 * Route /login của app.
 * Phiên B-Office còn hạn → ở lại app (tab mới không bị đẩy sang picker).
 * Hết phiên → hard nav form đăng nhập Gateway.
 */
const RedirectToSupplierLogin: React.FC = () => {
  const ready = useAuthReady();
  const { isAuthenticated, user } = useAuthStore();
  const stayInApp = ready && isAuthenticated && !!user;

  useEffect(() => {
    if (!ready || stayInApp) return;
    redirectToGatewayLogin();
  }, [ready, stayInApp]);

  if (stayInApp) return <Navigate to="/dashboard" replace />;

  return (
    <div className="sso-auth-page">
      <img
        src={logoImg}
        alt="Bateco"
        className="sso-auth-logo sso-auth-logo-pulse"
      />
      <Button
        type="link"
        onClick={redirectToGatewayLogin}
        style={{ marginTop: 16 }}
        disabled={!ready}
      >
        Mở trang đăng nhập Supplier
      </Button>
    </div>
  );
};

export default RedirectToSupplierLogin;
