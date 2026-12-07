import { AdminSettingsService } from './admin-settings.service';
import { AiImageAdminService } from '../ai/images/admin.service';
export declare class AdminSettingsController {
    private readonly settingsService;
    private readonly aiImages;
    constructor(settingsService: AdminSettingsService, aiImages: AiImageAdminService);
    getAiImageSettings(): Promise<{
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
                optionFields: import("../ai/images/providers/provider.types").OptionField[];
                validationNote: string;
                mode: import("../ai/images/providers/provider.types").GenerationMode;
                estimatedCostUsd: number;
            }[];
            enabled: boolean;
            maxPerRequest: number;
            monthlyPerOwner: number;
            creditsPerImage: number;
            priority: import("../ai/images/providers/provider.types").ProviderId[];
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
    updateAiImageSettings(dto: any, user: any): Promise<{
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
                optionFields: import("../ai/images/providers/provider.types").OptionField[];
                validationNote: string;
                mode: import("../ai/images/providers/provider.types").GenerationMode;
                estimatedCostUsd: number;
            }[];
            enabled: boolean;
            maxPerRequest: number;
            monthlyPerOwner: number;
            creditsPerImage: number;
            priority: import("../ai/images/providers/provider.types").ProviderId[];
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
    getAiImageUsage(): Promise<{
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
    testAiImageProvider(id: string): Promise<{
        success: boolean;
        message: string;
        errorKind?: undefined;
    } | {
        success: boolean;
        message: string;
        errorKind: import("../ai/images/providers/provider.types").ErrorKind;
    }>;
    resetAiImageProvider(id: string): Promise<{
        success: boolean;
    }>;
    sampleAiImageProvider(id: string): Promise<{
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
    getPublicBranding(): Promise<import("./admin-settings.service").SiteBrandingConfig & {
        enableGraceCredits: boolean;
    }>;
    getBranding(): Promise<import("./admin-settings.service").SiteBrandingConfig>;
    updateBranding(dto: Record<string, any>, user: any): Promise<import("./admin-settings.service").SiteBrandingConfig>;
    uploadLogo(file: Express.Multer.File): Promise<{
        url: string;
    }>;
    uploadAppIcon(app: string, file: Express.Multer.File, background: string | undefined, user: any): Promise<import("./admin-settings.service").AppIconSet>;
    resetAppIcon(app: string, user: any): Promise<{
        reset: boolean;
    }>;
    getStripeConfig(): Promise<any>;
    updateStripeConfig(dto: any, user: any): Promise<any>;
    testStripeConnection(): Promise<{
        success: boolean;
        mode: "test" | "live";
        message: string;
        currency?: undefined;
    } | {
        success: boolean;
        mode: "test" | "live";
        message: string;
        currency: any;
    }>;
    getCreditConfig(): Promise<import("./admin-settings.service").CreditConfig>;
    updateCreditConfig(dto: any, user: any): Promise<import("./admin-settings.service").CreditConfig>;
}
