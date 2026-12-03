import { adminApiClient } from '../lib/api-client.ts';

export interface SiteBrandingConfig {
  siteTitle: string;
  siteTagline: string;
  supportEmail: string;
  defaultCurrency?: string;
  lightLogoUrl: string | null;
  darkLogoUrl: string | null;
  faviconUrl: string | null;
  poweredByText: string;
  poweredByLink: string;
  showPoweredByBadge: boolean;
  customFooterNote: string;
  /** Home-screen icons of the installed apps (null = built-in InstaDine icon). Changed only by upload / reset. */
  appIcons?: { owner: AppIconSet | null; customer: AppIconSet | null };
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

export interface StripeAdminConfig {
  mode: 'test' | 'live';
  testPublishableKey: string;
  testSecretKey: string;
  testWebhookSecret?: string;
  livePublishableKey: string;
  liveSecretKey: string;
  liveWebhookSecret?: string;
  defaultCurrency: string;
  platformFeePercentage: number;
  isActive: boolean;
  hasTestSecretKey?: boolean;
  hasLiveSecretKey?: boolean;
}

export interface AiImageProviderUsage {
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
}

export interface AiImageProvider {
  id: string;
  label: string;
  enabled: boolean;
  usable: boolean;
  validated: boolean;
  validatedAt: string | null;
  validationNote: string;
  mode: 'sync' | 'batch';
  estimatedCostUsd: number;
  model: string;
  models: { id: string; label: string }[];
  concurrency: number;
  requestsPerMinute: number;
  dailyLimit: number;
  monthlyLimit: number;
  monthlyCostLimitUsd: number;
  maxRetries: number;
  timeoutSeconds: number;
  options: Record<string, string | number>;
  optionFields: {
    key: string;
    label: string;
    help: string;
    group: 'quality' | 'price';
    type: 'number' | 'select';
    choices?: string[];
  }[];
  credentials: {
    key: string;
    label: string;
    help: string;
    secret: boolean;
    source: 'admin' | 'env' | 'unreadable' | null;
    hint: string;
  }[];
  health: {
    breaker: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
    errorKind: string | null;
    reason: string | null;
    openUntil: string | null;
  };
  usage: AiImageProviderUsage;
}

export interface AiImageSettings {
  config: {
    enabled: boolean;
    maxPerRequest: number;
    monthlyPerOwner: number;
    creditsPerImage: number;
    priority: string[];
    fallbackEnabled: boolean;
    retryBaseSeconds: number;
    retryMaxSeconds: number;
    maxProcessingHours: number;
    breakerFailures: number;
    breakerCooldownSeconds: number;
    quotaProbeMinutes: number;
    providers: AiImageProvider[];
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
    byProvider: { id: string; images: number }[];
    error: string | null;
    createdAt: string;
  }[];
}

export interface AiImageSamples {
  provider: string;
  model: string;
  results: {
    dish: string;
    prompt: string;
    imageUrl: string | null;
    durationMs: number;
    estimatedCostUsd: number;
    error: string | null;
  }[];
}

export interface StripeTestConnectionResponse {
  success: boolean;
  mode: 'test' | 'live';
  message: string;
  currency?: string;
}

export const adminSettingsApi = {
  // Public or cached branding config
  getPublicBranding: () =>
    adminApiClient.get<SiteBrandingConfig>('platform/branding'),

  // Admin full branding settings
  getBranding: () =>
    adminApiClient.get<SiteBrandingConfig>('admin/settings/branding'),

  updateBranding: (data: Partial<SiteBrandingConfig>) =>
    adminApiClient.patch<SiteBrandingConfig>('admin/settings/branding', data),

  uploadLogo: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return adminApiClient.post<{ url: string }>('admin/settings/upload-logo', formData);
  },

  uploadAppIcon: (app: AppIconTarget, file: File, background: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('background', background);
    return adminApiClient.post<AppIconSet>(`admin/settings/app-icon/${app}`, formData);
  },

  resetAppIcon: (app: AppIconTarget) => adminApiClient.delete<{ reset: boolean }>(`admin/settings/app-icon/${app}`),

  // Stripe Gateway Settings
  getStripeConfig: () =>
    adminApiClient.get<StripeAdminConfig>('admin/settings/stripe'),

  updateStripeConfig: (data: Partial<StripeAdminConfig>) =>
    adminApiClient.patch<StripeAdminConfig>('admin/settings/stripe', data),

  testStripeConnection: () =>
    adminApiClient.post<StripeTestConnectionResponse>('admin/settings/stripe/test-connection'),

  // AI Dish Photo Settings
  getAiImageSettings: () =>
    adminApiClient.get<AiImageSettings>('admin/settings/ai-images'),

  updateAiImageSettings: (data: Record<string, unknown>) =>
    adminApiClient.patch<AiImageSettings>('admin/settings/ai-images', data),

  testAiImageProvider: (id: string) =>
    adminApiClient.post<{ success: boolean; message: string }>(
      `admin/settings/ai-images/providers/${id}/test`,
    ),

  resetAiImageProvider: (id: string) =>
    adminApiClient.post<{ success: boolean }>(`admin/settings/ai-images/providers/${id}/reset`),

  sampleAiImageProvider: (id: string) =>
    adminApiClient.post<AiImageSamples>(`admin/settings/ai-images/providers/${id}/samples`),

  // Credit & Grace Buffer Settings
  getCreditConfig: () =>
    adminApiClient.get<{ enableGraceCredits: boolean }>('admin/settings/credits'),

  updateCreditConfig: (data: { enableGraceCredits: boolean }) =>
    adminApiClient.patch<{ enableGraceCredits: boolean }>('admin/settings/credits', data),
};
