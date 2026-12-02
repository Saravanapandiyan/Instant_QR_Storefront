import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { AiImageConfigService, AiImageConfigUpdate } from './ai-image-config.service';
import { ProviderRegistry } from './providers/registry';
import { ImageRouterService } from './router.service';
import { DishVisualsService } from './dish-visuals.service';
export declare const SAMPLE_DISHES: {
    name: string;
    category: string;
    description: string;
}[];
export declare class AiImageAdminService {
    private readonly prisma;
    private readonly storage;
    private readonly configService;
    private readonly router;
    private readonly registry;
    private readonly visuals?;
    constructor(prisma: PrismaService, storage: StorageService, configService: AiImageConfigService, router: ImageRouterService, registry: ProviderRegistry, visuals?: DishVisualsService | undefined);
    overview(): Promise<{
        config: {
            providers: {
                usable: boolean;
                validated: boolean;
                validatedAt: Date | null;
                health: {
                    breaker: string;
                    errorKind: string | null;
                    reason: string | null;
                    openUntil: Date | null;
                };
                usage: {
                    id: string;
                    requests: number;
                    successful: number;
                    failed: number;
                    unknown: number;
                    retries: number;
                    fallbacks: number;
                    averageMs: number | null;
                    costUsd: number;
                    costPerImageUsd: number | null;
                    costIsEstimate: boolean;
                    share: number;
                    remainingThisMonth: number | null;
                    remainingBudgetUsd: number | null;
                };
                credentials: {
                    key: string;
                    label: string;
                    help: string;
                    secret: boolean;
                    source: string | null;
                    hint: string;
                }[];
                enabled: boolean;
                model: string;
                concurrency: number;
                requestsPerMinute: number;
                dailyLimit: number;
                monthlyLimit: number;
                monthlyCostLimitUsd: number;
                maxRetries: number;
                timeoutSeconds: number;
                options: Record<string, string | number>;
                id: string;
                label: string;
                models: {
                    id: string;
                    label: string;
                }[];
                optionFields: import("./providers/provider.types").OptionField[];
                validationNote: string;
                mode: import("./providers/provider.types").GenerationMode;
                estimatedCostUsd: number;
            }[];
            enabled: boolean;
            maxPerRequest: number;
            monthlyPerOwner: number;
            creditsPerImage: number;
            priority: import("./providers/provider.types").ProviderId[];
            fallbackEnabled: boolean;
            retryBaseSeconds: number;
            retryMaxSeconds: number;
            maxProcessingHours: number;
            breakerFailures: number;
            breakerCooldownSeconds: number;
            quotaProbeMinutes: number;
        };
        available: boolean;
        totals: {
            successful: number;
            failed: number;
            requests: number;
            retries: number;
            fallbacks: number;
            costUsd: number;
        };
        recentJobs: {
            id: string;
            restaurantName: string;
            status: string;
            total: number;
            completed: number;
            failed: number;
            pending: number;
            byProvider: {
                id: string;
                images: number;
            }[];
            error: string | null;
            createdAt: Date;
        }[];
    }>;
    update(dto: AiImageConfigUpdate, userId: string): Promise<{
        config: {
            providers: {
                usable: boolean;
                validated: boolean;
                validatedAt: Date | null;
                health: {
                    breaker: string;
                    errorKind: string | null;
                    reason: string | null;
                    openUntil: Date | null;
                };
                usage: {
                    id: string;
                    requests: number;
                    successful: number;
                    failed: number;
                    unknown: number;
                    retries: number;
                    fallbacks: number;
                    averageMs: number | null;
                    costUsd: number;
                    costPerImageUsd: number | null;
                    costIsEstimate: boolean;
                    share: number;
                    remainingThisMonth: number | null;
                    remainingBudgetUsd: number | null;
                };
                credentials: {
                    key: string;
                    label: string;
                    help: string;
                    secret: boolean;
                    source: string | null;
                    hint: string;
                }[];
                enabled: boolean;
                model: string;
                concurrency: number;
                requestsPerMinute: number;
                dailyLimit: number;
                monthlyLimit: number;
                monthlyCostLimitUsd: number;
                maxRetries: number;
                timeoutSeconds: number;
                options: Record<string, string | number>;
                id: string;
                label: string;
                models: {
                    id: string;
                    label: string;
                }[];
                optionFields: import("./providers/provider.types").OptionField[];
                validationNote: string;
                mode: import("./providers/provider.types").GenerationMode;
                estimatedCostUsd: number;
            }[];
            enabled: boolean;
            maxPerRequest: number;
            monthlyPerOwner: number;
            creditsPerImage: number;
            priority: import("./providers/provider.types").ProviderId[];
            fallbackEnabled: boolean;
            retryBaseSeconds: number;
            retryMaxSeconds: number;
            maxProcessingHours: number;
            breakerFailures: number;
            breakerCooldownSeconds: number;
            quotaProbeMinutes: number;
        };
        available: boolean;
        totals: {
            successful: number;
            failed: number;
            requests: number;
            retries: number;
            fallbacks: number;
            costUsd: number;
        };
        recentJobs: {
            id: string;
            restaurantName: string;
            status: string;
            total: number;
            completed: number;
            failed: number;
            pending: number;
            byProvider: {
                id: string;
                images: number;
            }[];
            error: string | null;
            createdAt: Date;
        }[];
    }>;
    usage(since?: Date): Promise<{
        since: Date;
        providers: {
            id: string;
            requests: number;
            successful: number;
            failed: number;
            unknown: number;
            retries: number;
            fallbacks: number;
            averageMs: number | null;
            costUsd: number;
            costPerImageUsd: number | null;
            costIsEstimate: boolean;
            share: number;
            remainingThisMonth: number | null;
            remainingBudgetUsd: number | null;
        }[];
        totals: {
            successful: number;
            failed: number;
            requests: number;
            retries: number;
            fallbacks: number;
            costUsd: number;
        };
    }>;
    private target;
    test(id: string): Promise<{
        success: boolean;
        message: string;
        errorKind?: undefined;
    } | {
        success: boolean;
        message: string;
        errorKind: import("./providers/provider.types").ErrorKind;
    }>;
    reset(id: string): Promise<{
        success: boolean;
    }>;
    samples(id: string): Promise<{
        provider: string;
        model: string;
        results: ({
            dish: string;
            prompt: string;
            imageUrl: string;
            durationMs: number;
            estimatedCostUsd: number;
            error: null;
        } | {
            dish: string;
            prompt: string;
            imageUrl: null;
            durationMs: number;
            estimatedCostUsd: number;
            error: string;
        })[];
    }>;
}
