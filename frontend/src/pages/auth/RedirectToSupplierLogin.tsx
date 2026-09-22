import React, { useEffect } from "react";
import { Button } from "antd";
import { redirectToSupplierLogin } from "@/utils/supplierAuth";

const logoImg = "/logo-auth.png";

const RedirectToSupplierLogin: React.FC = () => {
  useEffect(() => {
    redirectToSupplierLogin();
  }, []);

  return (
    <div className="sso-auth-page">
      <img
        src={logoImg}
        alt="Bateco"
        className="sso-auth-logo sso-auth-logo-pulse"
      />
      <Button
        type="link"
        onClick={redirectToSupplierLogin}
        style={{ marginTop: 16 }}
      >
        Mở trang đăng nhập Supplier
      </Button>
    </div>
  );
};

export default RedirectToSupplierLogin;
