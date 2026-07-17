import type { SupplierDbUser } from '../../modules/sync/supplier-users.repository';

/** Display fields merged from Supplier identity + optional local overrides. */
export type HydratedActor = {
  username: string;
  fullName: string;
  email: string | null;
  displayName: string | null;
  supplierUserId: number | null;
  type: string | null;
  status: string | null;
};

export function actorFromSupplier(
  username: string,
  supplier: SupplierDbUser | null | undefined,
): HydratedActor {
  return {
    username,
    fullName: supplier?.fullName?.trim() || username,
    email: supplier?.email ?? null,
    displayName: supplier?.fullName?.trim() || null,
    supplierUserId: supplier?.id ?? null,
    type: supplier?.type ?? null,
    status: supplier?.status ?? null,
  };
}

/**
 * Attach Supplier display fields onto a row.
 * Keeps a synthetic User/UserRole-shaped object for API clients that still
 * expect nested actor display (formerly UserProfile).
 */
export function attachActorDisplay<T extends Record<string, unknown>>(
  row: T,
  username: string | null | undefined,
  supplierMap: Map<string, SupplierDbUser>,
  asKey: string = 'User',
): T & { [k: string]: unknown } {
  if (!username) {
    return { ...row, [asKey]: null };
  }
  const actor = actorFromSupplier(
    username,
    supplierMap.get(username.toLowerCase()),
  );
  const merged = {
    username: actor.username,
    fullName: actor.fullName,
    email: actor.email,
    displayName: actor.displayName,
  };
  return {
    ...row,
    [asKey]: merged,
  };
}
