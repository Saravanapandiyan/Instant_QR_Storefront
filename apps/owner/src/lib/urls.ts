/**
 * Customer Storefront URL helper
 * Resolves the public customer-facing storefront URL
 */

export function getCustomerBaseUrl(): string {
  const envUrl = import.meta.env.VITE_CUSTOMER_APP_URL;
  const configured = typeof envUrl === 'string' ? envUrl.trim().replace(/\/+$/, '') : '';

  if (typeof window !== 'undefined' && window.location?.origin) {
    // Standalone local Vite development: owner runs on 5173, customer on 5174
    if (window.location.port === '5173') {
      return `${window.location.protocol}//${window.location.hostname}:5174`;
    }
    // A storefront on its own address (set VITE_CUSTOMER_APP_URL at build time)
    if (configured) return configured;
    // Empty (the production default): the storefront is served at the root of this same site
    return window.location.origin.replace(/\/+$/, '');
  }

  return configured || 'http://localhost:5174';
}

export const CUSTOMER_APP_URL: string = getCustomerBaseUrl();

/**
 * Address of this owner app as a phone should open it.
 * Set VITE_OWNER_APP_URL (for example https://example.com/owner) when the address in the
 * browser is not reachable from other devices.
 */
export function getOwnerAppUrl(): string {
  const envUrl = import.meta.env.VITE_OWNER_APP_URL;
  if (envUrl && typeof envUrl === 'string' && envUrl.trim() !== '') {
    return envUrl.trim().replace(/\/+$/, '');
  }
  const base = (import.meta.env.BASE_URL || '/owner/').replace(/\/+$/, '');
  return `${window.location.origin}${base}`;
}

import { useEffect, useState } from 'react';
import { apiClient } from './api-client';

export function getCustomerStorefrontUrl(
  branchSlug: string,
  tableNumber?: string | number
): string {
  const baseUrl = getCustomerBaseUrl();
  const cleanSlug = (branchSlug || '').replace(/^\/+/, '');
  const url = `${baseUrl}/r/${cleanSlug}`;
  if (tableNumber !== undefined && tableNumber !== null && String(tableNumber).trim() !== '') {
    return `${url}?table=${encodeURIComponent(String(tableNumber).trim())}`;
  }
  return url;
}

export function getEncryptedStorefrontUrl(token: string): string {
  const baseUrl = getCustomerBaseUrl();
  return `${baseUrl}/s/${encodeURIComponent(token)}`;
}

export async function fetchEncryptedQrTokens(
  branchSlug: string,
  tableNumbers?: string[],
): Promise<{ baseToken: string; tableTokens: Record<string, string> }> {
  return apiClient.post<{ baseToken: string; tableTokens: Record<string, string> }>(
    '/branches/qr-tokens',
    { branchSlug, tableNumbers },
  );
}

export function getCustomerDisplayHost(): string {
  return getCustomerBaseUrl().replace(/^https?:\/\//, '');
}

/**
 * Fetches encrypted /s/:token storefront paths for a list of branch slugs.
 */
export function useEncryptedBranchTokens(slugs: string[]) {
  const [tokens, setTokens] = useState<Record<string, string>>({});
  const slugKey = slugs.filter(Boolean).sort().join('|');

  useEffect(() => {
    const uniqueSlugs = Array.from(new Set(slugs.filter(Boolean)));
    if (uniqueSlugs.length === 0) return;

    let cancelled = false;
    Promise.all(
      uniqueSlugs.map(async (slug) => {
        try {
          const res = await fetchEncryptedQrTokens(slug);
          return [slug, res.baseToken] as const;
        } catch {
          return null;
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      const map: Record<string, string> = {};
      for (const entry of entries) {
        if (entry && entry[1]) {
          map[entry[0]] = entry[1];
        }
      }
      setTokens(map);
    });

    return () => {
      cancelled = true;
    };
  }, [slugKey]);

  const getBranchStorefrontHref = (slug: string) => {
    const token = tokens[slug];
    return token ? getEncryptedStorefrontUrl(token) : getCustomerStorefrontUrl(slug);
  };

  const getBranchDisplayPath = (slug: string) => {
    const token = tokens[slug];
    return token ? `/s/${token}` : `/r/${slug}`;
  };

  return { getBranchStorefrontHref, getBranchDisplayPath };
}
