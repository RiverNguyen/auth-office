import React, { useEffect, useState } from "react";
import { Alert, Button, Spin } from "antd";
import { useSearchParams } from "react-router-dom";
import authService, { type SsoSwitchAppCode } from "@/services/authService";

/**
 * Fallback when the hub session cookie is not on this host.
 * The working switch is unchanged: sso-switch, then follow redirect_url.
 */
const SsoLeavePage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [error, setError] = useState("");

  useEffect(() => {
    const app = searchParams.get("app");
    if (app !== "portal" && app !== "supplier") {
      setError("Không xác định được phần mềm cần chuyển.");
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await authService.ssoSwitch(app as SsoSwitchAppCode);
        if (!cancelled) window.location.assign(res.redirect_url);
      } catch (err: unknown) {
        if (cancelled) return;
        const body = err as {
          response?: { data?: { message?: string; error?: string } };
          message?: string;
        };
        setError(
          body.response?.data?.message ||
            body.response?.data?.error ||
            body.message ||
            "Không thể chuyển hệ thống. Vui lòng thử lại.",
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  return (
    <div className="sso-auth-page">
      <div className="sso-auth-error">
        {error ? (
          <>
            <Alert type="error" showIcon message={error} />
            <Button
              type="primary"
              style={{ marginTop: 16 }}
              onClick={() => window.location.assign("/")}
            >
              Về B-Office
            </Button>
          </>
        ) : (
          <Spin tip="Đang chuyển hệ thống..." />
        )}
      </div>
    </div>
  );
};

export default SsoLeavePage;
