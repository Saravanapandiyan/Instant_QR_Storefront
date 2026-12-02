import { PrismaService } from '../../prisma/prisma.service';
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
export declare function cleanDishName(name: string): string;
export declare function photoId(url: string): string;
export declare class ImageSearchService {
    private readonly prisma;
    private readonly logger;
    private readonly blockedUntil;
    constructor(prisma: PrismaService);
    findForDish(dish: DishQuery, refresh?: boolean): Promise<DishImageResult>;
    findForDishes(dishes: DishQuery[], refresh?: boolean): Promise<DishImageResult[]>;
    private keepPhotosDistinct;
    trackDownload(credit?: PhotoCredit | null): Promise<void>;
    private env;
    private searchTerm;
    private cacheKey;
    private search;
    private noteRateLimit;
    private searchUnsplash;
    private searchPexels;
    private verify;
    private thumbnail;
    private saveCache;
    private toResult;
}
