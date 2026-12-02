import sharp from 'sharp';
import { lookup } from 'dns/promises';
import { isIP } from 'net';

/** The single size every stored dish photo uses (covers all menu cards and the detail banner). */
export const DISH_IMAGE_WIDTH = 480;
export const DISH_IMAGE_HEIGHT = 320;

const MAX_DOWNLOAD_BYTES = 10 * 1024 * 1024;
const STOCK_HOSTS = ['images.unsplash.com', 'images.pexels.com'];

export async function resizeDishImage(input: Buffer): Promise<Buffer> {
  return sharp(input, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize(DISH_IMAGE_WIDTH, DISH_IMAGE_HEIGHT, { fit: 'cover', position: 'centre' })
    .webp({ quality: 80 })
    .toBuffer();
}

/** Decodes a generated image fully and returns the stored size; throws when it is unusable */
export async function validateGeneratedImage(input: Buffer): Promise<Buffer> {
  if (input.length < 100 || input.length > MAX_DOWNLOAD_BYTES * 2) {
    throw new Error('Image size is out of range');
  }
  const meta = await sharp(input, { limitInputPixels: 50_000_000 }).metadata();
  if (!['jpeg', 'png', 'webp'].includes(meta.format || '')) {
    throw new Error('Unsupported image type');
  }
  if ((meta.width || 0) < 64 || (meta.height || 0) < 64) throw new Error('Image is too small');
  return resizeDishImage(input);
}

/** Stock photos are hotlinked (required by Unsplash guidelines), not downloaded. */
export function isStockPhotoUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && STOCK_HOSTS.includes(parsed.hostname);
  } catch {
    return false;
  }
}

export function isPrivateAddress(address: string): boolean {
  if (isIP(address) === 4) {
    const [a, b] = address.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v6 = address.toLowerCase();
  if (v6.startsWith('::ffff:')) return isPrivateAddress(v6.slice(7));
  return v6 === '::' || v6 === '::1' || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || v6.startsWith('ff');
}

async function assertPublicHttps(url: URL): Promise<void> {
  if (url.protocol !== 'https:') throw new Error('Only https image URLs are allowed');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new Error('Image URL points to a private network');
  }
}

/** Downloads a user-supplied image URL: public https only, image types only, size capped. */
export async function downloadPublicImage(rawUrl: string): Promise<Buffer> {
  let url = new URL(rawUrl);

  for (let redirects = 0; redirects <= 3; redirects++) {
    await assertPublicHttps(url);
    const res = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'image/*' },
    });

    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      url = new URL(location, url);
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`Image download failed with status ${res.status}`);
    if (!(res.headers.get('content-type') || '').startsWith('image/')) {
      throw new Error('URL did not return an image');
    }

    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > MAX_DOWNLOAD_BYTES) throw new Error('Image is larger than 10MB');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  throw new Error('Too many redirects');
}
