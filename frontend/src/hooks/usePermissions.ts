import { useAuthStore } from '@/store/authStore';
import { useCallback, useMemo } from 'react';

export function usePermissions() {
  const user = useAuthStore((s) => s.user);
  const perms = useMemo(() => new Set(user?.permissions ?? []), [user?.permissions]);

  const hasPermission = useCallback((code: string) => perms.has(code), [perms]);

  const hasAnyPermission = useCallback(
    (...codes: string[]) => codes.some((c) => perms.has(c)),
    [perms],
  );

  const hasAllPermissions = useCallback(
    (...codes: string[]) => codes.every((c) => perms.has(c)),
    [perms],
  );

  return { permissions: perms, hasPermission, hasAnyPermission, hasAllPermissions };
}
