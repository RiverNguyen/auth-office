export function isValidInternalEmailRecipient(user: {
  email?: string | null;
  Role?: { code?: string | null } | null;
}) {
  const email = String(user.email ?? '').trim().toLowerCase();
  if (!email || !email.includes('@')) return false;
  if (email.endsWith('@bravo.local')) return false;
  if (user.Role?.code === 'ROLE_ADMIN') return false;
  return true;
}

export function normalizeRecipientEmail(email?: string | null) {
  return String(email ?? '').trim().toLowerCase();
}
