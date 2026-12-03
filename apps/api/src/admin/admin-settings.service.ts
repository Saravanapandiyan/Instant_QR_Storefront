import { Injectable, BadRequestException } from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';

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
  /** Home-screen icons of the installed apps; null means the built-in InstaDine icon */
  appIcons: { owner: AppIconSet | null; customer: AppIconSet | null };
}

/** The sizes phones and computers ask for, all made from one uploaded picture */
export interface AppIconSet {
  icon192: string;
  icon512: string;
  /** Android crops this one to a circle or rounded shape: the picture sits inside the safe middle */
  maskable512: string;
  /** iPhone and iPad home screen */
  apple180: string;
  background: string;
  updatedAt: string;
}

export type AppIconTarget = 'owner' | 'customer';
const APP_ICON_TARGETS: AppIconTarget[] = ['owner', 'customer'];

export const DEFAULT_BRANDING: SiteBrandingConfig = {
  siteTitle: 'InstaDine',
  siteTagline: 'Turn every table into a storefront.',
  supportEmail: 'support@instadine.com',
  defaultCurrency: 'INR',
  lightLogoUrl: null,
  darkLogoUrl: null,
  faviconUrl: null,
  poweredByText: 'Powered by InstaDine',
  poweredByLink: '/register',
  showPoweredByBadge: true,
  customFooterNote: 'Multi-restaurant touchless QR storefront platform.',
  appIcons: { owner: null, customer: null },
};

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

export const DEFAULT_STRIPE_CONFIG: StripeConfig = {
  mode: 'test',
  testPublishableKey: '',
  testSecretKey: '',
  testWebhookSecret: '',
  livePublishableKey: '',
  liveSecretKey: '',
  liveWebhookSecret: '',
  defaultCurrency: 'INR',
  platformFeePercentage: 0,
  isActive: false,
};

export interface CreditConfig {
  enableGraceCredits: boolean;
}

export const DEFAULT_CREDIT_CONFIG: CreditConfig = {
  enableGraceCredits: true,
};

@Injectable()
export class AdminSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
  ) {}

  // 0. Super Admin: Upload branding logo or favicon
  async uploadLogo(file: Express.Multer.File): Promise<{ url: string }> {
    if (!file) {
      throw new BadRequestException('No image file provided for upload');
    }
    const relativeKey = await this.storageService.uploadFile(file, 'branding');
    const url = relativeKey.startsWith('/') ? relativeKey : `/uploads/${relativeKey}`;
    return { url };
  }

  // 0b. Super Admin: home-screen icon for the restaurant app or the customer storefront
  async uploadAppIcon(target: string, file: Express.Multer.File, background: string | undefined, userId: string) {
    const app = this.appIconTarget(target);
    if (!file?.buffer?.length) throw new BadRequestException('Choose a picture to upload.');
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'].includes(file.mimetype)) {
      throw new BadRequestException('Use a PNG, JPG, WebP or SVG picture.');
    }
    if (file.size > 5 * 1024 * 1024) throw new BadRequestException('The picture must be smaller than 5 MB.');
    const bg = /^#[0-9a-f]{6}$/i.test(String(background || '')) ? String(background).toLowerCase() : '#ffffff';

    let meta: sharp.Metadata;
    try {
      meta = await sharp(file.buffer).metadata();
    } catch {
      throw new BadRequestException('This picture could not be read. Try a PNG file.');
    }
    const isSvg = file.mimetype === 'image/svg+xml';
    const w = meta.width || 0;
    const h = meta.height || 0;
    if (!isSvg && (w < 512 || h < 512)) {
      throw new BadRequestException(`The picture is ${w}×${h}. Use one of at least 512×512 pixels.`);
    }
    if (w && h && Math.abs(w / h - 1) > 0.1) {
      throw new BadRequestException('Use a square picture (the same width and height).');
    }

    // Solid background: see-through icons show as a dark or odd tile on many phones and docks
    const render = async (size: number, share: number) => {
      const inner = Math.round(size * share);
      const picture = await sharp(file.buffer, isSvg ? { density: 512 } : {})
        .resize(inner, inner, { fit: 'contain', background: bg })
        .flatten({ background: bg })
        .png()
        .toBuffer();
      const pad = Math.floor((size - inner) / 2);
      return sharp(picture)
        .extend({ top: pad, left: pad, bottom: size - inner - pad, right: size - inner - pad, background: bg })
        .png()
        .toBuffer();
    };

    const stamp = `${app}-${Date.now()}`;
    const save = async (name: string, data: Buffer) =>
      `/uploads/${await this.storageService.writeAtomic(`branding/app-icons/${stamp}-${name}.png`, data)}`;
    const set: AppIconSet = {
      icon192: await save('192', await render(192, 1)),
      icon512: await save('512', await render(512, 1)),
      maskable512: await save('maskable-512', await render(512, 0.72)),
      apple180: await save('apple-180', await render(180, 1)),
      background: bg,
      updatedAt: new Date().toISOString(),
    };

    const current = await this.getPublicBranding();
    const old = current.appIcons?.[app];
    await this.saveAppIcons({ ...(current.appIcons || DEFAULT_BRANDING.appIcons), [app]: set }, userId);
    if (old) await this.deleteIconFiles(old);
    return set;
  }

  async resetAppIcon(target: string, userId: string) {
    const app = this.appIconTarget(target);
    const current = await this.getPublicBranding();
    const old = current.appIcons?.[app];
    await this.saveAppIcons({ ...(current.appIcons || DEFAULT_BRANDING.appIcons), [app]: null }, userId);
    if (old) await this.deleteIconFiles(old);
    return { reset: true };
  }

  private appIconTarget(target: string): AppIconTarget {
    if (!APP_ICON_TARGETS.includes(target as AppIconTarget)) {
      throw new BadRequestException('Choose the restaurant app or the customer storefront.');
    }
    return target as AppIconTarget;
  }

  private async saveAppIcons(appIcons: SiteBrandingConfig['appIcons'], userId: string) {
    const { enableGraceCredits: _ignored, ...current } = await this.getPublicBranding();
    const value = { ...current, appIcons };
    await this.prisma.platformSetting.upsert({
      where: { key: 'SITE_BRANDING' },
      create: { key: 'SITE_BRANDING', value: value as any, description: 'Global site title, brand logos, and footer configuration', isSecret: false, updatedBy: userId },
      update: { value: value as any, updatedBy: userId },
    });
  }

  private async deleteIconFiles(set: AppIconSet) {
    for (const url of [set.icon192, set.icon512, set.maskable512, set.apple180]) {
      await this.storageService.deleteFile(url).catch(() => false);
    }
  }

  // 1. Public branding configuration (consumed by customer storefront & owner portal)
  async getPublicBranding(): Promise<SiteBrandingConfig & { enableGraceCredits: boolean }> {
    try {
      const [setting, creditConfig] = await Promise.all([
        this.prisma.platformSetting.findUnique({
          where: { key: 'SITE_BRANDING' },
        }),
        this.getCreditConfig(),
      ]);

      const branding =
        !setting || !setting.value
          ? DEFAULT_BRANDING
          : {
              ...DEFAULT_BRANDING,
              ...(setting.value as Record<string, any>),
              appIcons: { ...DEFAULT_BRANDING.appIcons, ...((setting.value as any)?.appIcons || {}) },
            };

      return {
        ...branding,
        enableGraceCredits: creditConfig.enableGraceCredits,
      };
    } catch {
      return {
        ...DEFAULT_BRANDING,
        enableGraceCredits: DEFAULT_CREDIT_CONFIG.enableGraceCredits,
      };
    }
  }

  // 1b. Get global credit & grace buffer configuration
  async getCreditConfig(): Promise<CreditConfig> {
    try {
      const setting = await this.prisma.platformSetting.findUnique({
        where: { key: 'CREDIT_CONFIG' },
      });
      if (!setting || !setting.value) {
        return DEFAULT_CREDIT_CONFIG;
      }
      return {
        ...DEFAULT_CREDIT_CONFIG,
        ...(setting.value as Record<string, any>),
      };
    } catch {
      return DEFAULT_CREDIT_CONFIG;
    }
  }

  // 1c. Admin: Update global credit & grace buffer configuration
  async updateCreditConfig(dto: Partial<CreditConfig>, userId: string): Promise<CreditConfig> {
    const current = await this.getCreditConfig();
    const updated: CreditConfig = {
      enableGraceCredits:
        typeof dto.enableGraceCredits === 'boolean'
          ? dto.enableGraceCredits
          : current.enableGraceCredits,
    };

    await this.prisma.platformSetting.upsert({
      where: { key: 'CREDIT_CONFIG' },
      create: {
        key: 'CREDIT_CONFIG',
        value: updated as any,
        description: 'Global credit ledger and emergency grace buffer configuration',
        isSecret: false,
        updatedBy: userId,
      },
      update: {
        value: updated as any,
        updatedBy: userId,
      },
    });

    return updated;
  }

  // 2. Admin: Get full branding settings
  async getBranding(): Promise<SiteBrandingConfig> {
    return this.getPublicBranding();
  }

  // 3. Admin: Update branding settings
  async updateBranding(dto: Partial<SiteBrandingConfig>, userId: string): Promise<SiteBrandingConfig> {
    const current = await this.getPublicBranding();
    // App icons change only through their own upload and reset (a form saved later must not undo them)
    const { appIcons: _icons, ...changes } = (dto || {}) as Partial<SiteBrandingConfig>;
    const updated = {
      ...current,
      ...changes,
      appIcons: current.appIcons,
    };

    await this.prisma.platformSetting.upsert({
      where: { key: 'SITE_BRANDING' },
      create: {
        key: 'SITE_BRANDING',
        value: updated as any,
        description: 'Global site title, brand logos, and footer configuration',
        isSecret: false,
        updatedBy: userId,
      },
      update: {
        value: updated as any,
        updatedBy: userId,
      },
    });

    return updated;
  }

  // 4. Admin: Get Stripe configuration with masked secret keys
  async getStripeConfig(): Promise<any> {
    try {
      const setting = await this.prisma.platformSetting.findUnique({
        where: { key: 'STRIPE_CONFIG' },
      });

      const raw: StripeConfig = setting?.value
        ? { ...DEFAULT_STRIPE_CONFIG, ...(setting.value as any) }
        : DEFAULT_STRIPE_CONFIG;

      // Mask secret keys for safe UI presentation
      return {
        ...raw,
        testSecretKey: raw.testSecretKey ? this.maskKey(raw.testSecretKey) : '',
        testWebhookSecret: raw.testWebhookSecret ? this.maskKey(raw.testWebhookSecret) : '',
        liveSecretKey: raw.liveSecretKey ? this.maskKey(raw.liveSecretKey) : '',
        liveWebhookSecret: raw.liveWebhookSecret ? this.maskKey(raw.liveWebhookSecret) : '',
        hasTestSecretKey: Boolean(raw.testSecretKey),
        hasLiveSecretKey: Boolean(raw.liveSecretKey),
      };
    } catch {
      return DEFAULT_STRIPE_CONFIG;
    }
  }

  // 5. Admin: Update Stripe configuration
  async updateStripeConfig(dto: Partial<StripeConfig>, userId: string) {
    const existing = await this.prisma.platformSetting.findUnique({
      where: { key: 'STRIPE_CONFIG' },
    });

    const currentRaw: StripeConfig = existing?.value
      ? { ...DEFAULT_STRIPE_CONFIG, ...(existing.value as any) }
      : DEFAULT_STRIPE_CONFIG;

    const updatedRaw: StripeConfig = {
      ...currentRaw,
      ...dto,
      // If client sent empty/masked secret key, keep existing secret
      testSecretKey:
        dto.testSecretKey && !dto.testSecretKey.includes('•••')
          ? dto.testSecretKey.trim()
          : currentRaw.testSecretKey,
      testWebhookSecret:
        dto.testWebhookSecret && !dto.testWebhookSecret.includes('•••')
          ? dto.testWebhookSecret.trim()
          : currentRaw.testWebhookSecret,
      liveSecretKey:
        dto.liveSecretKey && !dto.liveSecretKey.includes('•••')
          ? dto.liveSecretKey.trim()
          : currentRaw.liveSecretKey,
      liveWebhookSecret:
        dto.liveWebhookSecret && !dto.liveWebhookSecret.includes('•••')
          ? dto.liveWebhookSecret.trim()
          : currentRaw.liveWebhookSecret,
    };

    await this.prisma.platformSetting.upsert({
      where: { key: 'STRIPE_CONFIG' },
      create: {
        key: 'STRIPE_CONFIG',
        value: updatedRaw as any,
        description: 'Global Stripe payment gateway credentials and mode',
        isSecret: true,
        updatedBy: userId,
      },
      update: {
        value: updatedRaw as any,
        updatedBy: userId,
      },
    });

    return this.getStripeConfig();
  }

  // 6. Admin: Test Stripe connection
  async testStripeConnection() {
    const setting = await this.prisma.platformSetting.findUnique({
      where: { key: 'STRIPE_CONFIG' },
    });

    const config: StripeConfig = setting?.value
      ? { ...DEFAULT_STRIPE_CONFIG, ...(setting.value as any) }
      : DEFAULT_STRIPE_CONFIG;

    const activeSecretKey =
      config.mode === 'live' ? config.liveSecretKey : config.testSecretKey;

    if (!activeSecretKey) {
      return {
        success: false,
        mode: config.mode,
        message: `No ${config.mode.toUpperCase()} Stripe Secret Key configured. Please enter a valid Secret Key.`,
      };
    }

    try {
      // Test by making a simple balance or account retrieve call
      const Stripe = require('stripe');
      const stripeClient = new Stripe(activeSecretKey, { apiVersion: '2023-10-16' });
      const balance = await stripeClient.balance.retrieve();

      return {
        success: true,
        mode: config.mode,
        message: `Successfully connected to Stripe API in ${config.mode.toUpperCase()} mode!`,
        currency: balance.available?.[0]?.currency?.toUpperCase() || config.defaultCurrency,
      };
    } catch (err: any) {
      return {
        success: false,
        mode: config.mode,
        message: err.message || 'Failed to authenticate with Stripe. Check your Secret Key.',
      };
    }
  }

  private maskKey(key: string): string {
    if (!key || key.length < 8) return '••••••••';
    const prefix = key.slice(0, 7);
    const suffix = key.slice(-4);
    return `${prefix}••••••••${suffix}`;
  }
}
