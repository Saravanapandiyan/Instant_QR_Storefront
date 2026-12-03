import { getAssetUrl } from './assets';

/**
 * Makes the installed app open the restaurant the customer was looking at, not the InstaDine home page.
 *
 * 1. While a storefront is open, the page's manifest is swapped for one whose start address is that
 *    restaurant, so "Install" / "Add to Home Screen" saves that restaurant.
 * 2. The restaurant is also remembered, so an app opened at the home page goes back to it.
 *
 * The table is deliberately left out: opening the app days later must not order to an old table.
 */

const LAST_STORE_KEY = 'iqr_last_store';
const DEFAULT_MANIFEST = '/manifest.webmanifest';

export function isStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.matchMedia?.('(display-mode: minimal-ui)').matches ||
    (window.navigator as any).standalone === true ||
    new URLSearchParams(window.location.search).get('source') === 'pwa'
  );
}

export function storePath(branchSlug: string) {
  return `/r/${encodeURIComponent(branchSlug)}`;
}

export function rememberStore(branchSlug: string) {
  try {
    localStorage.setItem(LAST_STORE_KEY, storePath(branchSlug));
  } catch {
    // storage full or blocked
  }
}

/** The restaurant to open when the installed app starts at the home page */
export function lastStorePath(): string | null {
  try {
    const path = localStorage.getItem(LAST_STORE_KEY);
    return path && /^\/r\/[^/?#]+$/.test(path) ? path : null;
  } catch {
    return null;
  }
}

function manifestLink(): HTMLLinkElement {
  let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'manifest';
    document.head.appendChild(link);
  }
  return link;
}

/** Icons the platform admin uploaded for the customer app (null = built-in InstaDine icon) */
export interface AppIconSet {
  icon192: string;
  icon512: string;
  maskable512: string;
  apple180: string;
  updatedAt: string;
}

const ICONS_KEY = 'iqr_app_icons';
let customIcons: AppIconSet | null = (() => {
  try {
    return JSON.parse(localStorage.getItem(ICONS_KEY) || 'null');
  } catch {
    return null;
  }
})();
let storeTarget: string | null = null;
let currentBlobUrl: string | null = null;

const abs = (path: string) => new URL(getAssetUrl(path) || path, window.location.origin).href;

/** Builds the page's manifest: where the installed app opens, and which icon it uses */
function refreshManifest() {
  if (typeof document === 'undefined') return;
  const link = manifestLink();
  const v = customIcons ? `?v=${encodeURIComponent(customIcons.updatedAt)}` : '?v=2';
  const icon = (path: string) => (customIcons ? abs(path) + v : new URL(path + v, window.location.origin).href);

  // iPhone and iPad take the home-screen picture from this link, not from the manifest
  let apple = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
  if (!apple) {
    apple = document.createElement('link');
    apple.rel = 'apple-touch-icon';
    document.head.appendChild(apple);
  }
  apple.href = icon(customIcons ? customIcons.apple180 : '/icons/apple-touch-icon.png');

  if (currentBlobUrl) URL.revokeObjectURL(currentBlobUrl);
  currentBlobUrl = null;
  if (!storeTarget && !customIcons) {
    link.href = DEFAULT_MANIFEST;
    return;
  }
  const origin = window.location.origin;
  const manifest = {
    id: new URL('/', origin).href,
    name: 'InstaDine',
    short_name: 'InstaDine',
    description: 'Browse menus and order straight from your table',
    start_url: new URL(`${storeTarget || '/'}?source=pwa`, origin).href,
    scope: new URL('/', origin).href,
    display: 'standalone',
    orientation: 'portrait',
    theme_color: '#ffffff',
    background_color: '#ffffff',
    launch_handler: { client_mode: ['navigate-existing', 'auto'] },
    icons: customIcons
      ? [
          { src: icon(customIcons.icon192), sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: icon(customIcons.icon512), sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: icon(customIcons.maskable512), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: icon(customIcons.apple180), sizes: '180x180', type: 'image/png', purpose: 'any' },
        ]
      : [
          { src: icon('/icons/pwa-192x192.png'), sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: icon('/icons/pwa-512x512.png'), sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: icon('/icons/maskable-icon-512x512.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: icon('/icons/apple-touch-icon.png'), sizes: '180x180', type: 'image/png', purpose: 'any' },
        ],
  };
  currentBlobUrl = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' }));
  link.href = currentBlobUrl;
}

/** Called once the platform settings arrive: use the admin's icon for installing (or the built-in one) */
export function setAppIcons(icons: AppIconSet | null | undefined) {
  const next = icons && icons.icon512 ? icons : null;
  if (JSON.stringify(next) === JSON.stringify(customIcons)) return;
  customIcons = next;
  try {
    if (next) localStorage.setItem(ICONS_KEY, JSON.stringify(next));
    else localStorage.removeItem(ICONS_KEY);
  } catch {
    // ignore
  }
  refreshManifest();
}

/**
 * Makes installing from this page open this restaurant. Returns a function that undoes it.
 * Name, icons and app id stay the same, so it is still one app; only where it opens changes.
 */
export function setStoreAsInstallTarget(branchSlug: string): () => void {
  const path = storePath(branchSlug);
  storeTarget = path;
  refreshManifest();
  return () => {
    if (storeTarget !== path) return;
    storeTarget = null;
    refreshManifest();
  };
}

// The remembered icon applies straight away, before the settings arrive
if (typeof window !== 'undefined' && customIcons) refreshManifest();

/**
 * Browser-tab icon: the favicon set in the admin panel, otherwise the built-in InstaDine one.
 * Every icon link is replaced, so the browser cannot keep showing an older one.
 */
export function setTabIcon(url: string | null | undefined) {
  if (typeof document === 'undefined' || !url) return;
  const href = getAssetUrl(url);
  if (!href) return;
  const type = /\.svg(\?|$)/i.test(href) ? 'image/svg+xml' : /\.ico(\?|$)/i.test(href) ? 'image/x-icon' : 'image/png';
  document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]').forEach((l) => l.remove());
  const link = document.createElement('link');
  link.rel = 'icon';
  link.type = type;
  link.href = href;
  document.head.appendChild(link);
}
