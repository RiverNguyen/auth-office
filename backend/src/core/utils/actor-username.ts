/**
 * Actor identity helpers — JWT.sub is Supplier/B-Office username.
 */
import type { JwtUser } from '../decorators/current-user.decorator';

/** Canonical actor key for business tables (UserRole.username / Supplier username). */
export function actorUsername(user: Pick<JwtUser, 'sub' | 'username'>): string {
  const name = String(user.sub || user.username || '').trim();
  if (!name) {
    throw new Error('Missing actor username in JWT');
  }
  return name;
}
