/**
 * The one place that knows where the API lives.
 * VITE_API_BASE_URL is either a path on this site (/api/v1, through a reverse proxy or the dev proxy)
 * or a full address (https://api.example.com/api/v1) when the API is on another domain.
 */
const raw = String((import.meta.env as Record<string, string | undefined>).VITE_API_BASE_URL || '/api/v1').trim();

export const API_BASE = raw.replace(/\/+$/, '') || '/api/v1';

/** Origin of the API when it is on another domain ('' when it is served from this site) */
export const API_ORIGIN: string = (() => {
  if (!/^https?:\/\//i.test(API_BASE)) return '';
  try {
    return new URL(API_BASE).origin;
  } catch {
    return '';
  }
})();

/** Uploaded files (/uploads/...) are served by the API, so they come from the same origin */
export const ASSET_ORIGIN = API_ORIGIN;
