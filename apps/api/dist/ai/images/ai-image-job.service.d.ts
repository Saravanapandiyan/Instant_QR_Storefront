import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AiImageConfigService } from './ai-image-config.service';
import { ImageCreditsService } from './image-credits.service';
import { ImageRouterService } from './router.service';
import { DishVisualsService } from './dish-visuals.service';
import { AiImageWorkerService } from './worker.service';
export interface QueueResult {
    jobId: string | null;
    queued: number;
    skipped: {
        productId: string;
        name: string;
        reason: string;
    }[];
    message: string;
}
export declare class AiImageJobService {
    private readonly prisma;
    private readonly configService;
    private readonly credits;
    private readonly router;
    private readonly worker;
    private readonly visuals?;
    constructor(prisma: PrismaService, configService: AiImageConfigService, credits: ImageCreditsService, router: ImageRouterService, worker: AiImageWorkerService, visuals?: DishVisualsService | undefined);
    assertMenuAccess(userId: string, restaurantId: string): Promise<{
        staffMembers: {
            id: string;
            isActive: boolean;
            createdAt: Date;
            updatedAt: Date;
            restaurantId: string;
            permissions: Prisma.JsonValue;
            userId: string;
            role: string;
            assignedBranches: Prisma.JsonValue;
            pinCode: string | null;
        }[];
    } & {
        id: string;
        slug: string;
        ownerId: string;
        name: string;
        description: string | null;
        logoUrl: string | null;
        defaultCurrency: string;
        creditBalance: number;
        lastOrderNumber: number;
        themeConfig: Prisma.JsonValue | null;
        paymentConfig: Prisma.JsonValue | null;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
    }>;
    private accessibleRestaurantIds;
    private usedThisMonth;
    private primaryProvider;
    getOptions(userId: string, restaurantId?: string): Promise<{
        enabled: boolean;
        maxPerRequest: number;
        monthlyLimit: number;
        remainingThisMonth: number | null;
        creditsPerImage: number;
        creditBalance: number;
    }>;
    private describeDishes;
    queue(userId: string, restaurantId: string, productIds: string[], idempotencyKey?: string): Promise<QueueResult>;
    private createJob;
    private queueResult;
    list(userId: string, restaurantId?: string): Promise<{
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
    markSeen(userId: string): Promise<{
        success: boolean;
    }>;
    retry(userId: string, restaurantId: string): Promise<QueueResult>;
    cancel(userId: string, jobId: string): Promise<{
        success: boolean;
        cancelled: number;
    }>;
}
