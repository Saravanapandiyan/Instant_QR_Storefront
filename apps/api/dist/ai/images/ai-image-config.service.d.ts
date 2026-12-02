import { PrismaService } from '../../prisma/prisma.service';
import { ProviderRegistry } from './providers/registry';
import { Credentials, ImageProvider, ProviderContext, ProviderId, ProviderSettings } from './providers/provider.types';
export interface AiImageConfig {
    enabled: boolean;
    maxPerRequest: number;
    monthlyPerOwner: number;
    creditsPerImage: number;
    priority: ProviderId[];
    fallbackEnabled: boolean;
    retryBaseSeconds: number;
    retryMaxSeconds: number;
    maxProcessingHours: number;
    breakerFailures: number;
    breakerCooldownSeconds: number;
    quotaProbeMinutes: number;
    providers: Record<ProviderId, ProviderSettings>;
}
export declare const MAX_IMAGES_PER_REQUEST = 30;
export declare const GENERAL_LIMITS: {
    readonly maxPerRequest: readonly [1, 30];
    readonly monthlyPerOwner: readonly [0, 100000];
    readonly creditsPerImage: readonly [0, 1000];
    readonly retryBaseSeconds: readonly [1, 600];
    readonly retryMaxSeconds: readonly [1, 3600];
    readonly maxProcessingHours: readonly [1, 72];
    readonly breakerFailures: readonly [1, 100];
    readonly breakerCooldownSeconds: readonly [5, 3600];
    readonly quotaProbeMinutes: readonly [1, 1440];
};
export interface ProviderSettingsUpdate extends Partial<Omit<ProviderSettings, 'credentials' | 'options'>> {
    options?: Record<string, string | number>;
    credentials?: Record<string, string>;
}
export type AiImageConfigUpdate = Partial<Omit<AiImageConfig, 'providers'>> & {
    providers?: Record<ProviderId, ProviderSettingsUpdate>;
};
export declare class AiImageConfigService {
    private readonly prisma;
    private readonly registry;
    constructor(prisma: PrismaService, registry: ProviderRegistry);
    private merge;
    get(db?: Pick<PrismaService, 'platformSetting'>): Promise<AiImageConfig>;
    credentials(provider: ImageProvider, settings: ProviderSettings): Credentials;
    hasCredentials(provider: ImageProvider, settings: ProviderSettings): boolean;
    context(provider: ImageProvider, settings: ProviderSettings): ProviderContext;
    toPublic(config: AiImageConfig): {
        providers: {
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
        priority: ProviderId[];
        fallbackEnabled: boolean;
        retryBaseSeconds: number;
        retryMaxSeconds: number;
        maxProcessingHours: number;
        breakerFailures: number;
        breakerCooldownSeconds: number;
        quotaProbeMinutes: number;
    };
    update(dto: AiImageConfigUpdate, userId: string): Promise<AiImageConfig>;
}
