import React, { useEffect } from "react";
import { redirectToSsoFailed } from "@/utils/supplierAuth";
import { clearAuthTokens } from "@/utils/authTokenStorage";

const logoImg = "/logo-auth.png";

/**
 * Fallback khi request không đi qua server.
 * Không gọi verify-code từ browser. Code one-time không được retry.
 */
const SsoCallbackPage: React.FC = () => {
  useEffect(() => {
    clearAuthTokens();
    redirectToSsoFailed();
  }, []);

  return (
    <div className="sso-auth-page">
      <img
        src={logoImg}
        alt="Bateco"
        className="sso-auth-logo sso-auth-logo-pulse"
      />
    </div>
  );
};

export default SsoCallbackPage;
