import type { StorefrontBranch, StorefrontMenuData } from '../types/storefront.ts';

import { API_BASE } from '../lib/apiBase';
const CACHE_KEY_PREFIX = 'instadine_cached_menu_';

export interface ResolvedQrPayload {
  branchSlug: string;
  tableNumber: string | null;
  storefrontToken: string;
}

export async function resolveQrToken(token: string): Promise<ResolvedQrPayload> {
  const res = await fetch(`${API_BASE}/branches/resolve-qr?token=${encodeURIComponent(token)}`);
  if (!res.ok) {
    if (res.status === 404 || res.status === 400) {
      throw new Error('This QR code is invalid or expired.');
    }
    throw new Error('Failed to resolve QR code.');
  }
  return res.json();
}

export async function fetchBranchBySlug(slug: string): Promise<StorefrontBranch & { restaurant: any }> {
  const res = await fetch(`${API_BASE}/branches/slug/${encodeURIComponent(slug)}`);
  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(`Branch with link "/r/${slug}" was not found.`);
    }
    throw new Error('Failed to load restaurant branch information.');
  }
  return res.json();
}

export async function fetchBranchMenu(branchId: string): Promise<StorefrontMenuData> {
  const res = await fetch(`${API_BASE}/branch-products/branch/${encodeURIComponent(branchId)}/menu`);
  if (!res.ok) {
    throw new Error('Failed to load branch menu catalogue.');
  }
  return res.json();
}

/** How many restaurants' menus are kept for offline use */
const MAX_CACHED_MENUS = 3;

/** fetch() rejects with a TypeError when the network is down; HTTP errors (404, 500) are not network errors */
export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return err instanceof TypeError;
}

function saveMenuSnapshot(slug: string, menuData: StorefrontMenuData) {
  try {
    localStorage.setItem(`${CACHE_KEY_PREFIX}${slug}`, JSON.stringify({ ...menuData, cachedAt: Date.now() }));
    // Keep only the most recently used few
    const entries: { key: string; at: number }[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(CACHE_KEY_PREFIX)) continue;
      let at = 0;
      try {
        at = Number(JSON.parse(localStorage.getItem(key) || '{}')?.cachedAt) || 0;
      } catch {
        // unreadable entry: oldest
      }
      entries.push({ key, at });
    }
    entries
      .sort((a, b) => b.at - a.at)
      .slice(MAX_CACHED_MENUS)
      .forEach((e) => localStorage.removeItem(e.key));
  } catch {
    // quota exceeded or disabled
  }
}

function readMenuSnapshot(slug: string): StorefrontMenuData | null {
  try {
    const cached = localStorage.getItem(`${CACHE_KEY_PREFIX}${slug}`);
    if (!cached) return null;
    const parsed = JSON.parse(cached) as StorefrontMenuData & { cachedAt?: number };
    delete parsed.cachedAt;
    (parsed as any).isOfflineCached = true;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Loads a branch's live menu.
 * The saved snapshot is only used when `allowOfflineCache` is set (nothing is on screen yet) and
 * the request failed because the device is offline: a closed or missing branch (404) or a server
 * error is reported, never hidden behind an old menu.
 */
export async function fetchStorefrontBySlug(
  slug: string,
  options: { allowOfflineCache?: boolean } = {},
): Promise<StorefrontMenuData> {
  try {
    // 1. Resolve branch by public slug
    const branchData = await fetchBranchBySlug(slug);

    // 2. Fetch full branch menu & stock matrix
    const menuData = await fetchBranchMenu(branchData.id);

    // Ensure restaurant themeConfig and branch geofence fields from branch lookup are preserved
    if (branchData) {
      menuData.branch = {
        ...menuData.branch,
        latitude: branchData.latitude ?? menuData.branch?.latitude ?? null,
        longitude: branchData.longitude ?? menuData.branch?.longitude ?? null,
        orderRadiusMeters: branchData.orderRadiusMeters ?? menuData.branch?.orderRadiusMeters ?? 100,
        geofenceEnabled: branchData.geofenceEnabled ?? menuData.branch?.geofenceEnabled ?? true,
      };
    }
    if (branchData.restaurant && !menuData.restaurant.themeConfig) {
      menuData.restaurant.themeConfig = branchData.restaurant.themeConfig;
    }

    if (branchData.storefrontToken) {
      menuData.storefrontToken = branchData.storefrontToken;
    }

    // Snapshot for opening the menu with a poor connection
    saveMenuSnapshot(slug, menuData);

    return menuData;
  } catch (err) {
    if (options.allowOfflineCache && isNetworkError(err)) {
      const cached = readMenuSnapshot(slug);
      if (cached) return cached;
    }
    throw err;
  }
}

export interface PlatformBranding {
  siteTitle: string;
  siteTagline: string;
  supportEmail: string;
  lightLogoUrl: string | null;
  darkLogoUrl: string | null;
  faviconUrl: string | null;
  poweredByText: string;
  poweredByLink: string;
  showPoweredByBadge: boolean;
  customFooterNote: string;
}

export async function fetchPlatformBranding(): Promise<PlatformBranding> {
  try {
    const res = await fetch(`${API_BASE}/platform/branding`);
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // fallback
  }
  return {
    siteTitle: 'InstaDine',
    siteTagline: 'Turn every table into a storefront.',
    supportEmail: 'support@instadine.com',
    lightLogoUrl: null,
    darkLogoUrl: null,
    faviconUrl: null,
    poweredByText: 'Powered by InstaDine',
    poweredByLink: '/register',
    showPoweredByBadge: true,
    customFooterNote: 'Multi-restaurant touchless QR storefront platform.',
  };
}


