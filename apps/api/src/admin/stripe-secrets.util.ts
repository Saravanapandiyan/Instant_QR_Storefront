import { decryptSecret, encryptSecret } from '../common/crypto/secret.util';

/** Marks a stored value as encrypted; older plain values (sk_..., whsec_...) have no such prefix */
const ENC_PREFIX = 'enc:v1:';

export const STRIPE_SECRET_FIELDS = [
  'testSecretKey',
  'testWebhookSecret',
  'liveSecretKey',
  'liveWebhookSecret',
] as const;
export type StripeSecretField = (typeof STRIPE_SECRET_FIELDS)[number];

export function isEncryptedSecret(stored: unknown): boolean {
  return typeof stored === 'string' && stored.startsWith(ENC_PREFIX);
}

/** Encrypts a secret before it is stored (empty stays empty) */
export function sealSecret(plain: string | null | undefined): string {
  const value = (plain || '').trim();
  if (!value) return '';
  return ENC_PREFIX + encryptSecret(value);
}

/** Reads a stored secret: decrypts encrypted values, returns older plain values as they are */
export function openSecret(stored: unknown): string {
  if (typeof stored !== 'string' || !stored) return '';
  if (!isEncryptedSecret(stored)) return stored;
  return decryptSecret(stored.slice(ENC_PREFIX.length)) || '';
}

/** Copy of a stored Stripe config with every secret readable (for server-side use only) */
export function openStripeSecrets<T extends Record<string, any>>(config: T): T {
  const out: Record<string, any> = { ...config };
  for (const field of STRIPE_SECRET_FIELDS) out[field] = openSecret(config[field]);
  return out as T;
}
