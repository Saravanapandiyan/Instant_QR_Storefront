/**
 * Validates user-entered link fields (branding links, logo URLs).
 * Allowed: empty, a same-site relative path starting with a single '/', or an absolute http(s) URL.
 * Rejects javascript:, data:, protocol-relative ('//host') and anything else.
 */
export function isSafeLink(value: string | null | undefined): boolean {
  const v = (value ?? '').trim();
  if (v === '') return true;
  if (v.startsWith('/')) {
    // '//evil.com' and '/\evil.com' are treated as cross-origin by browsers
    return !v.startsWith('//') && !v.startsWith('/\\') && !/\s/.test(v);
  }
  try {
    const url = new URL(v);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export const SAFE_LINK_ERROR =
  'Enter a path starting with "/" (e.g. /register) or a full http:// or https:// URL.';
