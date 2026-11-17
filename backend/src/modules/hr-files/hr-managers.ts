export const HR_FILES_MANAGE_PERMISSION = 'HR_FILES_MANAGE';
/** HR xem/quản lý cả hồ sơ lẫn ổ chung (File chung). */
const HR_MANAGER_GRANTS = [HR_FILES_MANAGE_PERMISSION, 'FS_VIEW', 'FS_MANAGE'];

/**
 * shortcut: HR_FILES_MANAGERS (env, username cách nhau dấu phẩy) cấp toàn quyền hồ sơ + ổ chung theo người
 * vì không có phân quyền riêng từng người; có thì bỏ. Gắn vào quyền lúc đăng nhập nên cần đăng nhập lại.
 */
export function withHrManagerGrant(
  permissions: string[],
  username: string,
  managersCsv: string | undefined,
): string[] {
  const listed = String(managersCsv ?? '')
    .split(',')
    .map((u) => u.trim().toLowerCase())
    .includes(username.trim().toLowerCase());
  if (!listed) return permissions;
  return [...new Set([...permissions, ...HR_MANAGER_GRANTS])];
}
