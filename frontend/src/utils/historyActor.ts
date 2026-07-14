/** Actor display name from DocHistory after User → UserOrg identity rebuild. */
export function historyActorFullName(
  history: {
    UserOrg?: { fullName?: string | null; username?: string | null } | null;
    User?: { fullName?: string | null; username?: string | null } | null;
    username?: string | null;
  } | null | undefined,
  fallback = '',
): string {
  const name =
    history?.UserOrg?.fullName?.trim() ||
    history?.User?.fullName?.trim() ||
    history?.UserOrg?.username?.trim() ||
    history?.User?.username?.trim() ||
    history?.username?.trim() ||
    '';
  return name || fallback;
}
