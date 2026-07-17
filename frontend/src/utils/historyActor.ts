/** Actor display name from DocHistory after User → UserOrg identity rebuild. */
export function historyActorFullName(
  history: {
    UserOrg?: { fullName?: string | null; username?: string | null } | null;
    UserProfile?: { fullName?: string | null; username?: string | null } | null;
    User?: { fullName?: string | null; username?: string | null } | null;
    username?: string | null;
  } | null | undefined,
  fallback = '',
): string {
  const candidates = [
    history?.User?.fullName,
    history?.UserProfile?.fullName,
    history?.UserOrg?.fullName,
  ]
    .map((v) => String(v ?? '').trim())
    .filter(Boolean);
  const username = String(
    history?.User?.username ??
      history?.UserProfile?.username ??
      history?.UserOrg?.username ??
      history?.username ??
      '',
  ).trim();
  const display = candidates.find(
    (name) => !username || name.toLowerCase() !== username.toLowerCase(),
  );
  if (display) return display;
  return candidates[0] || username || fallback;
}
