export type PermissionOverride = { effect: string; code: string };

/** Quyền vai trò + quyền riêng: grant thêm vào, deny gỡ ra (deny thắng nếu trùng). */
export function mergePermissionOverrides(
  permissions: string[],
  overrides: PermissionOverride[],
): string[] {
  const result = new Set(permissions);
  for (const o of overrides) if (o.effect === 'grant') result.add(o.code);
  for (const o of overrides) if (o.effect === 'deny') result.delete(o.code);
  return [...result];
}
