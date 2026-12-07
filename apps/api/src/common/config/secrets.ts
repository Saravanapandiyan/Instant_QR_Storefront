/**
 * Secrets the API cannot run safely without.
 * In production a missing value stops the API at start-up instead of silently using a value
 * that is written in the source code (anyone could then sign their own login tokens).
 */

const DEV_JWT_SECRET = 'instant-qr-dev-secret-key-change-in-production-2026';

export const isProduction = () => process.env.NODE_ENV === 'production';

export function jwtSecret(): string {
  const value = process.env.JWT_SECRET?.trim();
  if (value) return value;
  if (isProduction()) throw new Error('JWT_SECRET must be set in production');
  return DEV_JWT_SECRET;
}

/** Call once at start-up so a bad production config fails fast with a clear message */
export function assertProductionSecrets() {
  if (!isProduction()) return;
  const missing = ['JWT_SECRET', 'DATABASE_URL'].filter((k) => !process.env[k]?.trim());
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  if ((process.env.JWT_SECRET || '').length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters in production');
  }
}
