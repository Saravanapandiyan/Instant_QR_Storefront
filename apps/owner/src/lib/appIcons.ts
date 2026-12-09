/**
 * The installed restaurant app's home-screen icon, when the platform admin uploaded one.
 * Without one, the built-in manifest (public/manifest.webmanifest) and InstaDine icon are used.
 */
export interface AppIconSet {
  icon192: string;
  icon512: string;
  maskable512: string;
  apple180: string;
  updatedAt: string;
}

const KEY = 'instadine-app-icons';
const BASE = import.meta.env.BASE_URL || '/owner/';
let blobUrl: string | null = null;

function link(rel: string): HTMLLinkElement {
  let el = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.rel = rel;
    document.head.appendChild(el);
  }
  return el;
}

function apply(icons: AppIconSet | null) {
  if (typeof document === 'undefined') return;
  const origin = window.location.origin;
  const v = icons ? `?v=${encodeURIComponent(icons.updatedAt)}` : '?v=2';
  const url = (path: string) => new URL(path, origin).href + v;
  // iPhone and iPad read the home-screen picture from this link
  link('apple-touch-icon').href = icons ? url(icons.apple180) : url(`${BASE}icons/apple-touch-icon.png`);

  if (blobUrl) URL.revokeObjectURL(blobUrl);
  blobUrl = null;
  const manifestLink = link('manifest');
  if (!icons) {
    manifestLink.href = `${BASE}manifest.webmanifest`;
    return;
  }
  const manifest = {
    name: 'InstaDine Owner',
    short_name: 'InstaDine Owner',
    description: 'Manage restaurant concepts, branches, live menu & stock availability',
    start_url: new URL(`${BASE}login?source=pwa`, origin).href,
    scope: new URL(BASE, origin).href,
    // Same app identity as the built-in manifest (which has no id, so its start address is used)
    id: new URL(`${BASE}login?source=pwa`, origin).href,
    related_applications: [{ platform: 'webapp', url: new URL(`${BASE}manifest.webmanifest`, origin).href }],
    display: 'standalone',
    theme_color: '#0F766E',
    background_color: '#ffffff',
    icons: [
      { src: url(icons.icon192), sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: url(icons.icon512), sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: url(icons.maskable512), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: url(icons.apple180), sizes: '180x180', type: 'image/png', purpose: 'any' },
    ],
  };
  blobUrl = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' }));
  manifestLink.href = blobUrl;
}

let current: AppIconSet | null = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
})();
// Last visit's icon applies straight away, before the settings arrive
if (typeof window !== 'undefined' && current) apply(current);

export function setOwnerAppIcons(icons: AppIconSet | null | undefined) {
  const next = icons && icons.icon512 ? icons : null;
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  current = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
  apply(next);
}
