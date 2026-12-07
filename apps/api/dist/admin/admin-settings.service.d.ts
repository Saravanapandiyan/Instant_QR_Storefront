import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
export declare function isSafeLink(value: string): boolean;
export interface SiteBrandingConfig {
    siteTitle: string;
    siteTagline: string;
    supportEmail: string;
    defaultCurrency: string;
    lightLogoUrl: string | null;
    darkLogoUrl: string | null;
    faviconUrl: string | null;
    poweredByText: string;
    poweredByLink: string;
    showPoweredByBadge: boolean;
    customFooterNote: string;
    appIcons: {
        owner: AppIconSet | null;
        customer: AppIconSet | null;
    };
}
export interface AppIconSet {
    icon192: string;
    icon512: string;
    maskable512: string;
    apple180: string;
    background: string;
    updatedAt: string;
}
export type AppIconTarget = 'owner' | 'customer';
export declare const DEFAULT_BRANDING: SiteBrandingConfig;
export interface StripeConfig {
    mode: 'test' | 'live';
    testPublishableKey: string;
    testSecretKey: string;
    testWebhookSecret: string;
    livePublishableKey: string;
    liveSecretKey: string;
    liveWebhookSecret: string;
    defaultCurrency: string;
    platformFeePercentage: number;
    isActive: boolean;
}
export declare const DEFAULT_STRIPE_CONFIG: StripeConfig;
export interface CreditConfig {
    enableGraceCredits: boolean;
}
export declare const DEFAULT_CREDIT_CONFIG: CreditConfig;
export declare class AdminSettingsService {
    private readonly prisma;
    private readonly storageService;
    constructor(prisma: PrismaService, storageService: StorageService);
    uploadLogo(file: Express.Multer.File): Promise<{
        url: string;
    }>;
    uploadAppIcon(target: string, file: Express.Multer.File, background: string | undefined, userId: string): Promise<AppIconSet>;
    resetAppIcon(target: string, userId: string): Promise<{
        reset: boolean;
    }>;
    private appIconTarget;
    private saveAppIcons;
    private deleteIconFiles;
    getPublicBranding(): Promise<SiteBrandingConfig & {
        enableGraceCredits: boolean;
    }>;
    getCreditConfig(): Promise<CreditConfig>;
    updateCreditConfig(dto: Partial<CreditConfig>, userId: string): Promise<CreditConfig>;
    getBranding(): Promise<SiteBrandingConfig>;
    updateBranding(dto: Record<string, any>, userId: string): Promise<SiteBrandingConfig>;
    getStripeConfig(): Promise<any>;
    private pickStripeConfig;
    updateStripeConfig(dto: Record<string, any>, userId: string): Promise<any>;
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
    private maskKey;
}
