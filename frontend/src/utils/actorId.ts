/** Compare ids that may be username strings or legacy numeric ids. */
export function sameActorId(
  a: string | number | null | undefined,
  b: string | number | null | undefined,
): boolean {
  if (a == null || b == null || a === "" || b === "") return false;
  return String(a) === String(b);
}

export function userMatchesActorId(
  user: { id?: string | number; username?: string },
  id: string | number | null | undefined,
): boolean {
  if (id == null || id === "") return false;
  const key = String(id);
  return String(user.id ?? "") === key || String(user.username ?? "") === key;
}

