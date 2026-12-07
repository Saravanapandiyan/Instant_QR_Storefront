/**
 * Customer Storefront URL helper for Admin Portal
 * Resolves the public customer-facing storefront URL
 */

export function getCustomerBaseUrl(): string {
  // 1. Explicitly configured at build time (VITE_CUSTOMER_APP_URL) always wins
  const envUrl = import.meta.env.VITE_CUSTOMER_APP_URL;
  if (envUrl && typeof envUrl === 'string' && envUrl.trim() !== '') {
    return envUrl.trim().replace(/\/+$/, '');
  }

  // 2. In browser runtime, dynamically adapt to whatever domain/origin the app is running on:
  if (typeof window !== 'undefined' && window.location?.origin) {
    // In standalone local Vite development (where admin runs on port 5175), customer runs on 5174
    if (window.location.port === '5175') {
      return `${window.location.protocol}//${window.location.hostname}:5174`;
    }
    // In all live servers, Docker, custom domains, direct IPs, and reverse proxies (e.g. Caddy/Nginx),
    // the customer storefront is served directly on the same origin (root /)
    return window.location.origin.replace(/\/+$/, '');
  }

  // 3. Fallback for non-browser contexts (local Vite development)
  return 'http://localhost:5174';
}

export function getCustomerStorefrontUrl(
  branchOrTenantSlug: string,
  tableNumber?: string | number
): string {
  const baseUrl = getCustomerBaseUrl();
  const cleanSlug = (branchOrTenantSlug || '').replace(/^\/+/, '');
  const url = `${baseUrl}/r/${cleanSlug}`;
  if (tableNumber !== undefined && tableNumber !== null && String(tableNumber).trim() !== '') {
    return `${url}?table=${encodeURIComponent(String(tableNumber).trim())}`;
  }
  return url;
}

/**
 * Resolves the restaurant-owner console base URL (no trailing slash).
 * The owner app is served under the `/owner/` base path.
 *
 * 1. VITE_OWNER_APP_URL, if set at build time.
 * 2. Local Vite dev (admin on its own port 5175): owner dev server on :5173/owner.
 * 3. Otherwise same origin + '/owner' (production reverse proxy).
 */
export function getOwnerAppUrl(): string {
  const envUrl = import.meta.env.VITE_OWNER_APP_URL;
  if (envUrl && typeof envUrl === 'string' && envUrl.trim() !== '') {
    return envUrl.trim().replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    if (window.location.port === '5175') {
      return `${window.location.protocol}//${window.location.hostname}:5173/owner`;
    }
    return `${window.location.origin.replace(/\/+$/, '')}/owner`;
  }

  return 'http://localhost:5173/owner';
}
