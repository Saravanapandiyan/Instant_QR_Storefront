"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var ImageSearchService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ImageSearchService = void 0;
exports.cleanDishName = cleanDishName;
exports.photoId = photoId;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../prisma/prisma.service");
const gemini_client_1 = require("../gemini.client");
const dish_image_util_1 = require("../../common/storage/dish-image.util");
const CANDIDATES = 5;
const SEARCH_CONCURRENCY = 5;
const VERIFY_CHUNK = 20;
const SEARCH_TIMEOUT_MS = 5000;
const CACHE_DAYS = 30;
const HOUR_MS = 60 * 60 * 1000;
function cleanDishName(name) {
    return name
        .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
        .replace(/\b\d+\s*(pcs?|pieces?|nos?|ml|gms?|kg|ltr)\b/gi, ' ')
        .replace(/\b(half|full) plate\b/gi, ' ')
        .replace(/[{}_|/\\-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}
function photoId(url) {
    try {
        return new URL(url).pathname;
    }
    catch {
        return url.split('?')[0];
    }
}
async function mapLimit(items, limit, fn) {
    const results = new Array(items.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const index = next++;
            results[index] = await fn(items[index]);
        }
    }));
    return results;
}
let ImageSearchService = ImageSearchService_1 = class ImageSearchService {
    prisma;
    logger = new common_1.Logger(ImageSearchService_1.name);
    blockedUntil = { unsplash: 0, pexels: 0 };
    constructor(prisma) {
        this.prisma = prisma;
    }
    async findForDish(dish, refresh = false) {
        const [result] = await this.findForDishes([dish], refresh);
        return result;
    }
    async findForDishes(dishes, refresh = false) {
        const unique = new Map();
        const keys = dishes.map((dish) => {
            const key = this.cacheKey(dish);
            if (!unique.has(key))
                unique.set(key, dish);
            return key;
        });
        const found = await mapLimit([...unique], SEARCH_CONCURRENCY, ([key, dish]) => this.search(key, dish, refresh));
        const toVerify = found.filter((f) => !f.fromCache && f.candidates.length > 0);
        for (let i = 0; i < toVerify.length; i += VERIFY_CHUNK) {
            await this.verify(toVerify.slice(i, i + VERIFY_CHUNK));
        }
        await Promise.all(found.map((f) => this.saveCache(f)));
        const byKey = new Map(found.map((f) => [f.key, this.toResult(f)]));
        this.keepPhotosDistinct(found, byKey);
        return keys.map((key) => byKey.get(key));
    }
    keepPhotosDistinct(found, results) {
        const used = new Set();
        for (const f of found) {
            const result = results.get(f.key);
            if (result.imageStatus !== 'matched' && result.imageStatus !== 'unverified')
                continue;
            const photo = photoId(result.imageUrl);
            if (!used.has(photo)) {
                used.add(photo);
                continue;
            }
            results.set(f.key, { ...result, imageStatus: 'unmatched', imageUrl: '', imageCredit: undefined });
        }
    }
    async trackDownload(credit) {
        const key = this.env('UNSPLASH_ACCESS_KEY');
        const location = credit?.downloadLocation;
        if (!key || !location || !location.startsWith('https://api.unsplash.com/'))
            return;
        try {
            await fetch(location, {
                headers: { Authorization: `Client-ID ${key}` },
                signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
            });
        }
        catch (err) {
            this.logger.warn(`Unsplash download tracking failed: ${err.message}`);
        }
    }
    env(name) {
        return process.env[name]?.replace(/["']/g, '').trim() || '';
    }
    searchTerm(dish) {
        return cleanDishName(dish.searchName || '') || cleanDishName(dish.name) || dish.name.trim();
    }
    cacheKey(dish) {
        return `${this.searchTerm(dish)}|${dish.category || ''}`.toLowerCase().slice(0, 190);
    }
    async search(key, dish, refresh) {
        const base = { key, dish, bestIndex: null, verified: false, skipped: false, fromCache: false };
        if (!refresh) {
            const cached = await this.prisma.imageSearchCache.findUnique({ where: { key } });
            if (cached && cached.expiresAt > new Date()) {
                return {
                    ...base,
                    candidates: cached.candidates,
                    bestIndex: cached.bestIndex,
                    verified: true,
                    fromCache: true,
                };
            }
        }
        const term = this.searchTerm(dish);
        let answered = false;
        for (const provider of ['unsplash', 'pexels']) {
            const candidates = provider === 'unsplash' ? await this.searchUnsplash(term) : await this.searchPexels(term);
            if (candidates === null)
                continue;
            answered = true;
            if (candidates.length > 0)
                return { ...base, candidates };
        }
        return { ...base, candidates: [], skipped: !answered, verified: answered };
    }
    noteRateLimit(provider, res) {
        const remaining = res.headers.get('x-ratelimit-remaining');
        if (res.status === 429 || res.status === 403 || remaining === '0') {
            this.blockedUntil[provider] = Date.now() + HOUR_MS;
            this.logger.warn(`${provider} search limit reached; pausing searches for an hour.`);
        }
    }
    async searchUnsplash(term) {
        const key = this.env('UNSPLASH_ACCESS_KEY');
        if (!key || Date.now() < this.blockedUntil.unsplash)
            return null;
        try {
            const res = await fetch(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(`${term} food`)}&per_page=${CANDIDATES}&orientation=landscape`, {
                headers: { Authorization: `Client-ID ${key}` },
                signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
            });
            this.noteRateLimit('unsplash', res);
            if (!res.ok)
                return null;
            const data = await res.json();
            return (data?.results || [])
                .filter((p) => p?.urls?.raw)
                .map((p) => {
                const raw = `${p.urls.raw}${p.urls.raw.includes('?') ? '&' : '?'}fm=jpg&fit=crop&q=80`;
                return {
                    url: `${raw}&w=${dish_image_util_1.DISH_IMAGE_WIDTH}&h=${dish_image_util_1.DISH_IMAGE_HEIGHT}`,
                    thumbUrl: `${raw}&w=200&h=133`,
                    description: String(p.alt_description || p.description || ''),
                    credit: {
                        source: 'unsplash',
                        name: String(p.user?.name || 'Unsplash'),
                        link: `${p.user?.links?.html || 'https://unsplash.com'}?utm_source=instadine&utm_medium=referral`,
                        downloadLocation: p.links?.download_location,
                    },
                };
            });
        }
        catch {
            return null;
        }
    }
    async searchPexels(term) {
        const key = this.env('PEXELS_API_KEY');
        if (!key || Date.now() < this.blockedUntil.pexels)
            return null;
        try {
            const res = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(`${term} food`)}&per_page=${CANDIDATES}&orientation=landscape`, { headers: { Authorization: key }, signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) });
            this.noteRateLimit('pexels', res);
            if (!res.ok)
                return null;
            const data = await res.json();
            return (data?.photos || [])
                .filter((p) => p?.src?.original)
                .map((p) => {
                const original = `${p.src.original}?auto=compress&cs=tinysrgb&fit=crop`;
                return {
                    url: `${original}&w=${dish_image_util_1.DISH_IMAGE_WIDTH}&h=${dish_image_util_1.DISH_IMAGE_HEIGHT}`,
                    thumbUrl: `${original}&w=200&h=133`,
                    description: String(p.alt || ''),
                    credit: {
                        source: 'pexels',
                        name: String(p.photographer || 'Pexels'),
                        link: String(p.url || 'https://www.pexels.com'),
                    },
                };
            });
        }
        catch {
            return null;
        }
    }
    async verify(group) {
        try {
            const parts = [
                {
                    text: `You check restaurant menu photos. For each dish, pick the candidate photo that clearly shows that exact dish. A different dish, a mixed platter where the dish is not the subject, raw ingredients or people do not count. A photo whose main subject is only an ingredient (raw onions, a heap of rice, a bag of flour) is wrong even when the dish is named after it; the cooked, plated dish must be visible. A photo of a merely similar dish does not count: a variant such as "Gobi Rice", "Paneer Rice" or "Schezwan Rice" needs its defining ingredient or sauce to be visible, and plain fried rice is not accepted for it. If none clearly shows it, answer null. Return only JSON: {"matches":[{"dish":0,"candidate":1}]} with one entry per dish.`,
                },
            ];
            await Promise.all(group.map(async (found) => {
                const thumbs = await Promise.all(found.candidates.map((c) => this.thumbnail(c.thumbUrl)));
                found.thumbs = thumbs;
            }));
            group.forEach((found, dishIndex) => {
                const { name, searchName, category } = found.dish;
                parts.push({
                    text: `Dish ${dishIndex}: ${name}${searchName ? ` (${searchName})` : ''}${category ? `, category ${category}` : ''}`,
                });
                found.thumbs.forEach((data, candidateIndex) => {
                    if (!data)
                        return;
                    parts.push({ text: `Dish ${dishIndex}, candidate ${candidateIndex}:` });
                    parts.push({ inlineData: { mimeType: 'image/jpeg', data } });
                });
            });
            const data = await (0, gemini_client_1.callGemini)({
                contents: [{ parts }],
                generationConfig: { temperature: 0, responseMimeType: 'application/json' },
            }, 60000);
            const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
            const matches = JSON.parse(text).matches;
            for (const match of matches) {
                const found = group[Number(match?.dish)];
                if (!found || !found.thumbs.some(Boolean))
                    continue;
                const candidate = match.candidate;
                const valid = Number.isInteger(candidate) &&
                    Boolean(found.thumbs[candidate]);
                found.bestIndex = valid ? candidate : null;
                found.verified = true;
            }
        }
        catch (err) {
            this.logger.warn(`Photo verification failed: ${err.message}`);
        }
    }
    async thumbnail(url) {
        try {
            const res = await fetch(url, { signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) });
            if (!res.ok)
                return null;
            return Buffer.from(await res.arrayBuffer()).toString('base64');
        }
        catch {
            return null;
        }
    }
    async saveCache(found) {
        if (found.fromCache || !found.verified || found.skipped)
            return;
        const data = {
            candidates: found.candidates,
            bestIndex: found.bestIndex,
            expiresAt: new Date(Date.now() + CACHE_DAYS * 24 * HOUR_MS),
        };
        try {
            await this.prisma.imageSearchCache.upsert({
                where: { key: found.key },
                create: { key: found.key, ...data },
                update: data,
            });
        }
        catch (err) {
            this.logger.warn(`Could not cache photo search: ${err.message}`);
        }
    }
    toResult(found) {
        let imageStatus;
        let best;
        if (found.skipped) {
            imageStatus = 'skipped';
        }
        else if (found.candidates.length === 0) {
            imageStatus = 'unmatched';
        }
        else if (!found.verified) {
            imageStatus = 'unverified';
            best = found.candidates[0];
        }
        else if (found.bestIndex === null) {
            imageStatus = 'unmatched';
        }
        else {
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
};
exports.ImageSearchService = ImageSearchService;
exports.ImageSearchService = ImageSearchService = ImageSearchService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], ImageSearchService);
//# sourceMappingURL=image-search.service.js.map