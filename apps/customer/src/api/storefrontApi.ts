import type { StorefrontBranch, StorefrontMenuData } from '../types/storefront.ts';

const API_BASE = (import.meta.env as any).VITE_API_BASE_URL || '/api/v1';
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

export async function fetchStorefrontBySlug(slug: string): Promise<StorefrontMenuData> {
  const cacheKey = `${CACHE_KEY_PREFIX}${slug}`;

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

    // Persist snapshot to localStorage for offline / poor network resilience
    try {
      localStorage.setItem(cacheKey, JSON.stringify(menuData));
    } catch {
      // quota exceeded or disabled
    }

    return menuData;
  } catch (err) {
    // Offline / Network Failure Fallback: Load saved menu snapshot
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as StorefrontMenuData;
        (parsed as any).isOfflineCached = true;
        return parsed;
      }
    } catch {
      // ignore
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


