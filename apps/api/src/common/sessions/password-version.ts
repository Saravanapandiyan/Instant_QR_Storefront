import { createHmac } from 'crypto';
import { jwtSecret } from '../config/secrets';

/**
 * A short fingerprint of the password hash, put in sign-in tokens as "pv".
 * Changing the password changes it, so tokens issued before the change stop working.
 * It reveals nothing about the password (keyed with the server secret, cut short).
 */
export function passwordVersion(passwordHash: string | null | undefined): string {
  return createHmac('sha256', jwtSecret()).update(passwordHash || '').digest('base64url').slice(0, 16);
}

/** True when the token has no "pv" (issued before this check existed) or it matches the current password */
export function tokenMatchesPassword(pv: unknown, passwordHash: string | null | undefined): boolean {
  if (pv === undefined || pv === null) return true;
  return typeof pv === 'string' && pv === passwordVersion(passwordHash);
}
