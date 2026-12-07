import { ASSET_ORIGIN } from './apiBase';

export function getAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://')) {
    // Uploads saved with a development address are served by the API we talk to now
    return url.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/, ASSET_ORIGIN);
  }
  if (url.startsWith('data:') || url.startsWith('blob:')) return url;
  const clean = url.replace(/^\/?(uploads\/)?/, '');
  return `${ASSET_ORIGIN}/uploads/${clean}`;
}
