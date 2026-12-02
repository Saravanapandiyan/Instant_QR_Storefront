import { AiService } from './ai.service';
import { QuickSetupDto, GenerateDescriptionDto, SearchDishImageDto, TranslateMenuDto, UpdateTranslationDto, BulkImportMenuDto, QueueImagesDto, RetryImagesDto } from './dto/ai.dto';
import { AiImageJobService } from './images/ai-image-job.service';
export declare class AiController {
    private readonly aiService;
    private readonly imageJobs;
    constructor(aiService: AiService, imageJobs: AiImageJobService);
    parseMenu(file?: Express.Multer.File, imageBase64?: string, mimeType?: string): Promise<{
        success: boolean;
        categories: {
            name: any;
            nameEn: any;
            items: any;
        }[];
    }>;
    generateDescription(dto: GenerateDescriptionDto): Promise<{
        success: boolean;
        description: string;
    }>;
    findImage(dto: SearchDishImageDto): Promise<{
        imageStatus: import("./images/image-search.service").ImageStatus;
        imageUrl: string;
        imageCredit?: import("./images/image-search.service").PhotoCredit;
        imageCandidates: import("./images/image-search.service").ImageCandidate[];
        success: boolean;
    }>;
    uploadImage(file?: Express.Multer.File): Promise<{
        success: boolean;
        imageUrl: string;
    }>;
    imageOptions(user: any, restaurantId?: string): Promise<{
        enabled: boolean;
        maxPerRequest: number;
        monthlyLimit: number;
        remainingThisMonth: number | null;
        creditsPerImage: number;
        creditBalance: number;
    }>;
    imageJobList(user: any, restaurantId?: string): Promise<{
        jobs: {
            id: string;
            restaurantId: string;
            restaurantName: string;
            status: string;
            total: number;
            pending: number;
            done: number;
            failed: number;
            skipped: number;
            error: string | null;
            unread: boolean;
            createdAt: Date;
            completedAt: Date | null;
            pendingProductIds: string[];
        }[];
        pendingProductIds: string[];
        retryableProductIds: string[];
        unread: number;
    }>;
    queueImages(user: any, dto: QueueImagesDto): Promise<import("./images/ai-image-job.service").QueueResult>;
    retryImages(user: any, dto: RetryImagesDto): Promise<import("./images/ai-image-job.service").QueueResult>;
    cancelImageJob(user: any, id: string): Promise<{
        success: boolean;
        cancelled: number;
    }>;
    markImageJobsSeen(user: any): Promise<{
        success: boolean;
    }>;
    quickSetup(user: any, dto: QuickSetupDto): Promise<{
        aiImages: import("./images/ai-image-job.service").QueueResult | null;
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
    bulkImport(user: any, dto: BulkImportMenuDto): Promise<{
        aiImages: import("./images/ai-image-job.service").QueueResult | null;
        categoriesCreated: number;
        productsCreated: number;
        duplicatesSkipped: number;
        success: boolean;
        message: string;
    }>;
    getSupportedLanguages(): Promise<{
        code: string;
        name: string;
        nativeName: string;
        flag: string;
    }[]>;
    addLanguage(dto: {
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
    deleteLanguage(code: string): Promise<import("@prisma/client").Prisma.BatchPayload>;
    translateMenu(dto: TranslateMenuDto, user: any): Promise<{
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
    updateProductTranslation(productId: string, dto: UpdateTranslationDto, user: any): Promise<{
        description: string | null;
        name: string;
        id: string;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        restaurantId: string;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
        categoryId: string;
        basePrice: import("@prisma/client/runtime/library").Decimal;
        imageUrl: string | null;
        imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
    }>;
    updateCategoryTranslation(categoryId: string, dto: UpdateTranslationDto, user: any): Promise<{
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
        sortOrder: number;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
    }>;
}
