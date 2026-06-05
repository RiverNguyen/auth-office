import type { Role } from '@/services/roleService';

export type DocumentSubmitterContext = {
  roleCode: string;
  roleId?: number;
  /** Nhãn hiển thị bước trình ký: Nhân viên / Trưởng phòng / Lãnh đạo */
  label: string;
};

/** Người đang soạn văn bản → nhãn bước 1 (trình ký). */
export function resolveDocumentSubmitter(
  user: { role?: string } | null | undefined,
  roles: Role[],
): DocumentSubmitterContext {
  const managerRole = roles.find((r) => r.code === 'ROLE_MANAGER');
  const employeeRole = roles.find((r) => r.code === 'ROLE_EMPLOYEE');
  const directorRole = roles.find((r) => r.code === 'ROLE_DIRECTOR');

  if (user?.role === 'MANAGER') {
    return {
      roleCode: 'ROLE_MANAGER',
      roleId: managerRole?.id,
      label: 'Trưởng phòng',
    };
  }

  if (user?.role === 'DIRECTOR' || user?.role === 'ADMIN') {
    return {
      roleCode: 'ROLE_DIRECTOR',
      roleId: directorRole?.id,
      label: directorRole?.name ?? 'Lãnh đạo',
    };
  }

  return {
    roleCode: 'ROLE_EMPLOYEE',
    roleId: employeeRole?.id,
    label: employeeRole?.name ?? 'Nhân viên',
  };
}
