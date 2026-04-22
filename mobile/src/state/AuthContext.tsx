import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as SecureStore from 'expo-secure-store';
import authService, { MobileAuthUser, ROLE_CODE_MAP } from '../services/authService';
import pushNotificationService from '../services/pushNotificationService';

export type PermissionCode = string;

type AuthContextValue = {
  loading: boolean;
  user: MobileAuthUser | null;
  permissions: PermissionCode[];
  hasPermission: (code: PermissionCode) => boolean;
  setUser: (nextUser: MobileAuthUser | null) => void;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  reloadPermissions: () => Promise<void>;
  reloadProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUserState] = useState<MobileAuthUser | null>(null);
  const [permissions, setPermissions] = useState<PermissionCode[]>([]);
  const didInit = useRef(false);

  const setUser = useCallback((nextUser: MobileAuthUser | null) => {
    setUserState(nextUser);
    if (nextUser) {
      void SecureStore.setItemAsync('dms_user', JSON.stringify(nextUser));
      void SecureStore.setItemAsync('dms_branch_id', String(nextUser.branchId));
    } else {
      void SecureStore.deleteItemAsync('dms_user');
      void SecureStore.deleteItemAsync('dms_branch_id');
    }
  }, []);

  const hasPermission = useCallback(
    (code: PermissionCode) => permissions.includes(code),
    [permissions],
  );

  const fetchPermissions = useCallback(async () => {
    try {
      const perms = await authService.getMyPermissions();
      setPermissions(Array.isArray(perms) ? perms : []);
    } catch {
      setPermissions([]);
    }
  }, []);

  const reloadProfile = useCallback(async () => {
    try {
      const backendUser = await authService.getProfile();
      setUserState(prev => {
        if (!prev) return null;
        
        const role = (backendUser.roleCode && ROLE_CODE_MAP[backendUser.roleCode])
          ? ROLE_CODE_MAP[backendUser.roleCode] 
          : prev.role;

        const updated: MobileAuthUser = {
          ...prev,
          fullName: backendUser.fullName || prev.fullName,
          email: backendUser.email || prev.email,
          displayName: backendUser.displayName ?? prev.displayName,
          phone: backendUser.phone ?? prev.phone,
          avatarUrl: backendUser.avatarUrl ?? prev.avatarUrl,
          avatar: backendUser.avatarUrl ?? prev.avatar,
          role,
          roleName: backendUser.roleName || prev.roleName,
          departmentName: backendUser.departmentName || prev.departmentName,
          positionName: backendUser.positionName || prev.positionName,
        };
        
        void SecureStore.setItemAsync('dms_user', JSON.stringify(updated));
        return updated;
      });
    } catch (err) {
      console.error('Failed to reload profile:', err);
    }
  }, []);

  const reloadPermissions = fetchPermissions;

  const login = useCallback(
    async (username: string, password: string) => {
      const res = await authService.login(username, password);
      const { accessToken, user: backendUser } = res;

      const role = ROLE_CODE_MAP[backendUser.roleCode] ?? 'EMPLOYEE';
      const mobileUser: MobileAuthUser = {
        id: String(backendUser.id),
        employeeId: backendUser.username,
        fullName: backendUser.fullName,
        email: backendUser.email,
        displayName: backendUser.displayName || undefined,
        phone: backendUser.phone || undefined,
        avatar: backendUser.avatarUrl || undefined,
        avatarUrl: backendUser.avatarUrl || undefined,
        branchId: backendUser.branchId,
        role,
        roleName: backendUser.roleName,
        departmentName: backendUser.departmentName ?? undefined,
        positionName: backendUser.positionName ?? undefined,
        isActive: true,
      };

      await SecureStore.setItemAsync('dms_token', accessToken);
      await SecureStore.setItemAsync('dms_branch_id', String(mobileUser.branchId));
      await SecureStore.setItemAsync('dms_user', JSON.stringify(mobileUser));

      setUserState(mobileUser);
      setPermissions([]);
      await fetchPermissions();
      void pushNotificationService.syncDeviceToken();
    },
    [fetchPermissions],
  );

  const logout = useCallback(async () => {
    await pushNotificationService.unregisterDeviceToken().catch(() => undefined);
    pushNotificationService.resetSeen();
    await SecureStore.deleteItemAsync('dms_token').catch(() => undefined);
    await SecureStore.deleteItemAsync('dms_branch_id').catch(() => undefined);
    await SecureStore.deleteItemAsync('dms_user').catch(() => undefined);
    setUserState(null);
    setPermissions([]);
  }, []);

  useEffect(() => {
    if (didInit.current) return;
    didInit.current = true;

    (async () => {
      try {
        const rawUser = await SecureStore.getItemAsync('dms_user');
        if (rawUser) {
          const parsed = JSON.parse(rawUser) as MobileAuthUser;
          setUserState(parsed);
          void fetchPermissions();
          void reloadProfile(); // Đảm bảo đồng bộ thông tin mới nhất từ web ngay khi mở app
          void pushNotificationService.syncDeviceToken();
        }
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    })();
  }, [fetchPermissions, reloadProfile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      loading,
      user,
      permissions,
      hasPermission,
      setUser,
      login,
      logout,
      reloadPermissions,
      reloadProfile,
    }),
    [loading, user, permissions, hasPermission, setUser, login, logout, reloadPermissions, reloadProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
