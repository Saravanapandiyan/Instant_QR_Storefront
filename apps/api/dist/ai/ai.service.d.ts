import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
import { MenuCategoryDto, QuickSetupDto } from './dto/ai.dto';
import { ImageSearchService } from './images/image-search.service';
import { AiImageJobService, QueueResult } from './images/ai-image-job.service';
import 'multer';
export declare function parsePrice(value: unknown): number;
export declare class AiService {
    private readonly prisma;
    private readonly storageService;
    private readonly imageSearch;
    private readonly imageJobs;
    private readonly logger;
    constructor(prisma: PrismaService, storageService: StorageService, imageSearch: ImageSearchService, imageJobs: AiImageJobService);
    private slugify;
    private generateUniqueRestaurantSlug;
    private generateUniqueBranchSlug;
    private englishTranslation;
    private normalizeMenuCategories;
    generateDishDescription(dishName: string, categoryName?: string): Promise<string>;
    findDishImage(dishName: string, category?: string, refresh?: boolean): Promise<import("./images/image-search.service").DishImageResult>;
    uploadDishImage(file?: Express.Multer.File): Promise<string>;
    parseMenuImage(fileBuffer: Buffer, mimeType: string): Promise<{
        success: boolean;
        categories: {
            name: any;
            nameEn: any;
            items: any;
        }[];
    }>;
    bulkImportMenu(userId: string, restaurantId: string, categories: MenuCategoryDto[]): Promise<{
        aiImages: QueueResult | null;
        categoriesCreated: number;
        productsCreated: number;
        duplicatesSkipped: number;
        success: boolean;
        message: string;
    }>;
    private persistImages;
    private queueImages;
    keepDescriptionsInMenuLanguage(categories: any[], language?: string): Promise<void>;
    enrichMenu(categories: any[]): Promise<{
        name: any;
        nameEn: any;
        items: any;
    }[]>;
    executeQuickSetup(ownerId: string, dto: QuickSetupDto): Promise<{
        aiImages: QueueResult | null;
        success: boolean;
        message: string;
        restaurant: {
            id: string;
            name: string;
            slug: string;
            currency: string;
            creditBalance: number;
        };
        branch: {
            id: string;
            name: string;
            slug: string;
            storefrontPath: string;
        };
        counts: {
            categoriesCount: number;
            productsCount: number;
            freeCredits: number;
        };
        staff: {
            name: string | undefined;
            email: string | undefined;
            role: string;
            pinCode: string | null;
        } | null;
    }>;
    private readonly DEFAULT_LANGUAGES;
    getSupportedLanguages(): Promise<{
        code: string;
        name: string;
        nativeName: string;
        flag: string;
    }[]>;
    addCustomLanguage(dto: {
        code: string;
        name: string;
        nativeName: string;
        flag?: string;
        direction?: string;
    }): Promise<{
        name: string;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
        code: string;
        nativeName: string;
        flag: string;
        direction: string;
    }>;
    deleteCustomLanguage(code: string): Promise<import("@prisma/client").Prisma.BatchPayload>;
    translateMenu(restaurantId: string, targetLanguages: string[]): Promise<{
        success: boolean;
        message: string;
        totalUpdated: number;
        languages?: undefined;
    } | {
        success: boolean;
        languages: string[];
        totalUpdated: number;
        message: string;
    }>;
    assertTranslationAccess(userId: string, target: {
        restaurantId?: string;
        productId?: string;
        categoryId?: string;
    }): Promise<void>;
    updateProductTranslation(productId: string, langCode: string, name: string, description?: string): Promise<{
        description: string | null;
        name: string;
        id: string;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        restaurantId: string;
        categoryId: string;
        basePrice: import("@prisma/client/runtime/library").Decimal;
        imageUrl: string | null;
        imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
    }>;
    updateCategoryTranslation(categoryId: string, langCode: string, name: string, description?: string): Promise<{
        description: string | null;
        name: string;
        id: string;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        restaurantId: string;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
        sortOrder: number;
    }>;
}
