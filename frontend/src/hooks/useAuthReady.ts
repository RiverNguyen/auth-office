import { useEffect, useState } from "react";
import { useAuthStore } from "@/store/authStore";
import apiClient from "@/services/apiClient";
import {
  getSupplierAccessToken,
  isSupplierAccessTokenFresh,
} from "@/utils/authTokenStorage";
import { mapBackendAuthUser } from "@/utils/supplierSessionUser";

/**
 * Khôi phục phiên từ access_token Auth.
 * Không đọc JWT eoffice_access_token.
 */
export function useAuthReady(): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const finish = async () => {
      if (!isSupplierAccessTokenFresh()) {
        try {
          await apiClient.post("/api/v1/auth/refresh");
        } catch {
          /* không còn refresh thì phiên trống */
        }
      }

      const access = getSupplierAccessToken();
      if (!access) {
        const { isAuthenticated, logout } = useAuthStore.getState();
        if (isAuthenticated) logout();
        if (!cancelled) setReady(true);
        return;
      }

      try {
        const res = await apiClient.get("/api/v1/auth/session");
        const data = res.data?.data ?? res.data;
        if (data && typeof data === "object") {
          const mapped = mapBackendAuthUser(data);
          const prev = useAuthStore.getState().user;
          if (!mapped.avatar && prev?.avatar && prev.username === mapped.username) {
            mapped.avatar = prev.avatar;
          }
          useAuthStore.getState().login(mapped, access);
        }
      } catch {
        useAuthStore.getState().logout();
      }

      if (!cancelled) setReady(true);
    };

    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      void finish();
    };

    if (useAuthStore.persist.hasHydrated()) start();
    const unsub = useAuthStore.persist.onFinishHydration(start);
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  return ready;
}
