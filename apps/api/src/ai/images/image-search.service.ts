import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { callGemini } from '../gemini.client';
import { DISH_IMAGE_HEIGHT, DISH_IMAGE_WIDTH } from '../../common/storage/dish-image.util';

export interface PhotoCredit {
  source: 'unsplash' | 'pexels';
  name: string;
  link: string;
  downloadLocation?: string;
}

export interface ImageCandidate {
  url: string;
  thumbUrl: string;
  description: string;
  credit: PhotoCredit;
}

/** matched: verified. unverified: check failed. unmatched: none fits. skipped: search limit reached. */
export type ImageStatus = 'matched' | 'unverified' | 'unmatched' | 'skipped' | 'provided';

export interface DishQuery {
  name: string;
  searchName?: string;
  category?: string;
}

export interface DishImageResult {
  imageStatus: ImageStatus;
  imageUrl: string;
  imageCredit?: PhotoCredit;
  imageCandidates: ImageCandidate[];
}

const CANDIDATES = 5;
const SEARCH_CONCURRENCY = 5;
const VERIFY_CHUNK = 20;
const SEARCH_TIMEOUT_MS = 5000;
const CACHE_DAYS = 30;
const HOUR_MS = 60 * 60 * 1000;

/** Removes serving notes such as "(2 Pcs)" or "(Set)" that spoil photo searches */
export function cleanDishName(name: string): string {
  return name
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\b\d+\s*(pcs?|pieces?|nos?|ml|gms?|kg|ltr)\b/gi, ' ')
    .replace(/\b(half|full) plate\b/gi, ' ')
    .replace(/[{}_|/\\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The photo behind an address, ignoring size and tracking parameters */
export function photoId(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url.split('?')[0];
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await fn(items[index]);
      }
    }),
  );
  return results;
}

interface Found {
  key: string;
  dish: DishQuery;
  candidates: ImageCandidate[];
  bestIndex: number | null;
  verified: boolean;
  skipped: boolean;
  fromCache: boolean;
}

@Injectable()
export class ImageSearchService {
  private readonly logger = new Logger(ImageSearchService.name);
  /** Time until which each provider is considered out of quota */
  private readonly blockedUntil: Record<string, number> = { unsplash: 0, pexels: 0 };

  constructor(private readonly prisma: PrismaService) {}

  async findForDish(dish: DishQuery, refresh = false): Promise<DishImageResult> {
    const [result] = await this.findForDishes([dish], refresh);
    return result;
  }

  async findForDishes(dishes: DishQuery[], refresh = false): Promise<DishImageResult[]> {
    // Identical dishes are searched once
    const unique = new Map<string, DishQuery>();
    const keys = dishes.map((dish) => {
      const key = this.cacheKey(dish);
      if (!unique.has(key)) unique.set(key, dish);
      return key;
    });

    const found = await mapLimit([...unique], SEARCH_CONCURRENCY, ([key, dish]) =>
      this.search(key, dish, refresh),
    );

    const toVerify = found.filter((f) => !f.fromCache && f.candidates.length > 0);
    for (let i = 0; i < toVerify.length; i += VERIFY_CHUNK) {
      await this.verify(toVerify.slice(i, i + VERIFY_CHUNK));
    }
    await Promise.all(found.map((f) => this.saveCache(f)));

    const byKey = new Map(found.map((f) => [f.key, this.toResult(f)]));
    this.keepPhotosDistinct(found, byKey);
    return keys.map((key) => byKey.get(key)!);
  }

  /**
   * Different dishes must not share one picture (for example five rice dishes all showing the same
   * fried rice). The first dish keeps it; the others fall back to their next candidate that no other
   * dish uses, and otherwise are left without a photo so the owner can choose or have one made.
   */
  private keepPhotosDistinct(found: Found[], results: Map<string, DishImageResult>): void {
    const used = new Set<string>();
    for (const f of found) {
      const result = results.get(f.key)!;
      if (result.imageStatus !== 'matched' && result.imageStatus !== 'unverified') continue;
      // The same photo can come back with different tracking parameters, so compare the photo itself
      const photo = photoId(result.imageUrl);
      if (!used.has(photo)) {
        used.add(photo);
        continue;
      }
      results.set(f.key, { ...result, imageStatus: 'unmatched', imageUrl: '', imageCredit: undefined });
    }
  }

  /** Unsplash requires a "download" ping when a photo is actually used */
  async trackDownload(credit?: PhotoCredit | null): Promise<void> {
    const key = this.env('UNSPLASH_ACCESS_KEY');
    const location = credit?.downloadLocation;
    if (!key || !location || !location.startsWith('https://api.unsplash.com/')) return;
    try {
      await fetch(location, {
        headers: { Authorization: `Client-ID ${key}` },
        signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
      });
    } catch (err: any) {
      this.logger.warn(`Unsplash download tracking failed: ${err.message}`);
    }
  }

  private env(name: string): string {
    return process.env[name]?.replace(/["']/g, '').trim() || '';
  }

  private searchTerm(dish: DishQuery): string {
    return cleanDishName(dish.searchName || '') || cleanDishName(dish.name) || dish.name.trim();
  }

  private cacheKey(dish: DishQuery): string {
    return `${this.searchTerm(dish)}|${dish.category || ''}`.toLowerCase().slice(0, 190);
  }

  private async search(key: string, dish: DishQuery, refresh: boolean): Promise<Found> {
    const base = { key, dish, bestIndex: null, verified: false, skipped: false, fromCache: false };

    if (!refresh) {
      const cached = await this.prisma.imageSearchCache.findUnique({ where: { key } });
      if (cached && cached.expiresAt > new Date()) {
        return {
          ...base,
          candidates: cached.candidates as unknown as ImageCandidate[],
          bestIndex: cached.bestIndex,
          verified: true,
          fromCache: true,
        };
      }
    }

    const term = this.searchTerm(dish);
    let answered = false;
    for (const provider of ['unsplash', 'pexels'] as const) {
      const candidates =
        provider === 'unsplash' ? await this.searchUnsplash(term) : await this.searchPexels(term);
      if (candidates === null) continue; // unavailable, out of quota or failed
      answered = true;
      if (candidates.length > 0) return { ...base, candidates };
    }
    return { ...base, candidates: [], skipped: !answered, verified: answered };
  }

  private noteRateLimit(provider: 'unsplash' | 'pexels', res: Response): void {
    const remaining = res.headers.get('x-ratelimit-remaining');
    if (res.status === 429 || res.status === 403 || remaining === '0') {
      this.blockedUntil[provider] = Date.now() + HOUR_MS;
      this.logger.warn(`${provider} search limit reached; pausing searches for an hour.`);
    }
  }

  private async searchUnsplash(term: string): Promise<ImageCandidate[] | null> {
    const key = this.env('UNSPLASH_ACCESS_KEY');
    if (!key || Date.now() < this.blockedUntil.unsplash) return null;
    try {
      const res = await fetch(
        `https://api.unsplash.com/search/photos?query=${encodeURIComponent(`${term} food`)}&per_page=${CANDIDATES}&orientation=landscape`,
        {
          headers: { Authorization: `Client-ID ${key}` },
          signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
        },
      );
      this.noteRateLimit('unsplash', res);
      if (!res.ok) return null;
      const data: any = await res.json();
      return (data?.results || [])
        .filter((p: any) => p?.urls?.raw)
        .map((p: any) => {
          const raw = `${p.urls.raw}${p.urls.raw.includes('?') ? '&' : '?'}fm=jpg&fit=crop&q=80`;
          return {
            url: `${raw}&w=${DISH_IMAGE_WIDTH}&h=${DISH_IMAGE_HEIGHT}`,
            thumbUrl: `${raw}&w=200&h=133`,
            description: String(p.alt_description || p.description || ''),
            credit: {
              source: 'unsplash',
              name: String(p.user?.name || 'Unsplash'),
              link: `${p.user?.links?.html || 'https://unsplash.com'}?utm_source=instadine&utm_medium=referral`,
              downloadLocation: p.links?.download_location,
            },
          } as ImageCandidate;
        });
    } catch {
      return null;
    }
  }

  private async searchPexels(term: string): Promise<ImageCandidate[] | null> {
    const key = this.env('PEXELS_API_KEY');
    if (!key || Date.now() < this.blockedUntil.pexels) return null;
    try {
      const res = await fetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(`${term} food`)}&per_page=${CANDIDATES}&orientation=landscape`,
        { headers: { Authorization: key }, signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) },
      );
      this.noteRateLimit('pexels', res);
      if (!res.ok) return null;
      const data: any = await res.json();
      return (data?.photos || [])
        .filter((p: any) => p?.src?.original)
        .map((p: any) => {
          const original = `${p.src.original}?auto=compress&cs=tinysrgb&fit=crop`;
          return {
            url: `${original}&w=${DISH_IMAGE_WIDTH}&h=${DISH_IMAGE_HEIGHT}`,
            thumbUrl: `${original}&w=200&h=133`,
            description: String(p.alt || ''),
            credit: {
              source: 'pexels',
              name: String(p.photographer || 'Pexels'),
              link: String(p.url || 'https://www.pexels.com'),
            },
          } as ImageCandidate;
        });
    } catch {
      return null;
    }
  }

  /** One vision request judges all candidates of up to 20 dishes. Failures leave them unverified. */
  private async verify(group: Found[]): Promise<void> {
    try {
      const parts: any[] = [
        {
          text: `You check restaurant menu photos. For each dish, pick the candidate photo that clearly shows that exact dish. A different dish, a mixed platter where the dish is not the subject, raw ingredients or people do not count. A photo whose main subject is only an ingredient (raw onions, a heap of rice, a bag of flour) is wrong even when the dish is named after it; the cooked, plated dish must be visible. A photo of a merely similar dish does not count: a variant such as "Gobi Rice", "Paneer Rice" or "Schezwan Rice" needs its defining ingredient or sauce to be visible, and plain fried rice is not accepted for it. If none clearly shows it, answer null. Return only JSON: {"matches":[{"dish":0,"candidate":1}]} with one entry per dish.`,
        },
      ];

      await Promise.all(
        group.map(async (found) => {
          const thumbs = await Promise.all(found.candidates.map((c) => this.thumbnail(c.thumbUrl)));
          (found as any).thumbs = thumbs;
        }),
      );

      group.forEach((found, dishIndex) => {
        const { name, searchName, category } = found.dish;
        parts.push({
          text: `Dish ${dishIndex}: ${name}${searchName ? ` (${searchName})` : ''}${category ? `, category ${category}` : ''}`,
        });
        ((found as any).thumbs as (string | null)[]).forEach((data, candidateIndex) => {
          if (!data) return;
          parts.push({ text: `Dish ${dishIndex}, candidate ${candidateIndex}:` });
          parts.push({ inlineData: { mimeType: 'image/jpeg', data } });
        });
      });

      const data = await callGemini(
        {
          contents: [{ parts }],
          generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        },
        60000,
      );
      const text = (data?.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('');
      const matches: any[] = JSON.parse(text).matches;

      for (const match of matches) {
        const found = group[Number(match?.dish)];
        // Without any loaded thumbnail the model had nothing to judge
        if (!found || !((found as any).thumbs as (string | null)[]).some(Boolean)) continue;
        const candidate = match.candidate;
        const valid =
          Number.isInteger(candidate) &&
          Boolean(((found as any).thumbs as (string | null)[])[candidate]);
        found.bestIndex = valid ? candidate : null;
        found.verified = true;
      }
    } catch (err: any) {
      this.logger.warn(`Photo verification failed: ${err.message}`);
    }
  }

  private async thumbnail(url: string): Promise<string | null> {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) });
      if (!res.ok) return null;
      return Buffer.from(await res.arrayBuffer()).toString('base64');
    } catch {
      return null;
    }
  }

  private async saveCache(found: Found): Promise<void> {
    if (found.fromCache || !found.verified || found.skipped) return;
    const data = {
      candidates: found.candidates as any,
      bestIndex: found.bestIndex,
      expiresAt: new Date(Date.now() + CACHE_DAYS * 24 * HOUR_MS),
    };
    try {
      await this.prisma.imageSearchCache.upsert({
        where: { key: found.key },
        create: { key: found.key, ...data },
        update: data,
      });
    } catch (err: any) {
      this.logger.warn(`Could not cache photo search: ${err.message}`);
    }
  }

  private toResult(found: Found): DishImageResult {
    let imageStatus: ImageStatus;
    let best: ImageCandidate | undefined;
    if (found.skipped) {
      imageStatus = 'skipped';
    } else if (found.candidates.length === 0) {
      imageStatus = 'unmatched';
    } else if (!found.verified) {
      imageStatus = 'unverified';
      best = found.candidates[0];
    } else if (found.bestIndex === null) {
      imageStatus = 'unmatched';
    } else {
      imageStatus = 'matched';
      best = found.candidates[found.bestIndex];
    }
    return {
      imageStatus,
      imageUrl: best?.url || '',
      imageCredit: best?.credit,
      imageCandidates: found.candidates,
    };
  }
}
