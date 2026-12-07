"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminSettingsService = exports.DEFAULT_CREDIT_CONFIG = exports.DEFAULT_STRIPE_CONFIG = exports.DEFAULT_BRANDING = void 0;
exports.isSafeLink = isSafeLink;
const common_1 = require("@nestjs/common");
const sharp_1 = __importDefault(require("sharp"));
const prisma_service_1 = require("../prisma/prisma.service");
const storage_service_1 = require("../common/storage/storage.service");
const stripe_secrets_util_1 = require("./stripe-secrets.util");
const BRANDING_TEXT_FIELDS = [
    'siteTitle',
    'siteTagline',
    'supportEmail',
    'defaultCurrency',
    'poweredByText',
    'customFooterNote',
];
const BRANDING_URL_FIELDS = ['lightLogoUrl', 'darkLogoUrl', 'faviconUrl'];
const BRANDING_LINK_FIELDS = ['poweredByLink'];
function isSafeLink(value) {
    if (value === '')
        return true;
    if (value.startsWith('/'))
        return !value.startsWith('//') && !value.startsWith('/\\');
    try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:';
    }
    catch {
        return false;
    }
}
const APP_ICON_TARGETS = ['owner', 'customer'];
exports.DEFAULT_BRANDING = {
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
exports.DEFAULT_STRIPE_CONFIG = {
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
exports.DEFAULT_CREDIT_CONFIG = {
    enableGraceCredits: true,
};
let AdminSettingsService = class AdminSettingsService {
    prisma;
    storageService;
    constructor(prisma, storageService) {
        this.prisma = prisma;
        this.storageService = storageService;
    }
    async uploadLogo(file) {
        if (!file) {
            throw new common_1.BadRequestException('No image file provided for upload');
        }
        const relativeKey = await this.storageService.uploadFile(file, 'branding');
        const url = relativeKey.startsWith('/') ? relativeKey : `/uploads/${relativeKey}`;
        return { url };
    }
    async uploadAppIcon(target, file, background, userId) {
        const app = this.appIconTarget(target);
        if (!file?.buffer?.length)
            throw new common_1.BadRequestException('Choose a picture to upload.');
        if (file.buffer.length > 5 * 1024 * 1024)
            throw new common_1.BadRequestException('The picture must be smaller than 5 MB.');
        const bg = /^#[0-9a-f]{6}$/i.test(String(background || '')) ? String(background).toLowerCase() : '#ffffff';
        let meta;
        try {
            meta = await (0, sharp_1.default)(file.buffer).metadata();
        }
        catch {
            throw new common_1.BadRequestException('This picture could not be read. Try a PNG file.');
        }
        if (!['png', 'jpeg', 'webp', 'svg'].includes(String(meta.format))) {
            throw new common_1.BadRequestException('Use a PNG, JPG, WebP or SVG picture.');
        }
        const isSvg = meta.format === 'svg';
        const w = meta.width || 0;
        const h = meta.height || 0;
        if (!isSvg && (w < 512 || h < 512)) {
            throw new common_1.BadRequestException(`The picture is ${w}×${h}. Use one of at least 512×512 pixels.`);
        }
        if (w && h && Math.abs(w / h - 1) > 0.1) {
            throw new common_1.BadRequestException('Use a square picture (the same width and height).');
        }
        const render = async (size, share) => {
            const inner = Math.round(size * share);
            const picture = await (0, sharp_1.default)(file.buffer, isSvg ? { density: 512 } : {})
                .resize(inner, inner, { fit: 'contain', background: bg })
                .flatten({ background: bg })
                .png()
                .toBuffer();
            const pad = Math.floor((size - inner) / 2);
            return (0, sharp_1.default)(picture)
                .extend({ top: pad, left: pad, bottom: size - inner - pad, right: size - inner - pad, background: bg })
                .png()
                .toBuffer();
        };
        const stamp = `${app}-${Date.now()}`;
        const save = async (name, data) => `/uploads/${await this.storageService.writeAtomic(`branding/app-icons/${stamp}-${name}.png`, data)}`;
        const set = {
            icon192: await save('192', await render(192, 1)),
            icon512: await save('512', await render(512, 1)),
            maskable512: await save('maskable-512', await render(512, 0.72)),
            apple180: await save('apple-180', await render(180, 1)),
            background: bg,
            updatedAt: new Date().toISOString(),
        };
        const current = await this.getPublicBranding();
        const old = current.appIcons?.[app];
        await this.saveAppIcons({ ...(current.appIcons || exports.DEFAULT_BRANDING.appIcons), [app]: set }, userId);
        if (old)
            await this.deleteIconFiles(old);
        return set;
    }
    async resetAppIcon(target, userId) {
        const app = this.appIconTarget(target);
        const current = await this.getPublicBranding();
        const old = current.appIcons?.[app];
        await this.saveAppIcons({ ...(current.appIcons || exports.DEFAULT_BRANDING.appIcons), [app]: null }, userId);
        if (old)
            await this.deleteIconFiles(old);
        return { reset: true };
    }
    appIconTarget(target) {
        if (!APP_ICON_TARGETS.includes(target)) {
            throw new common_1.BadRequestException('Choose the restaurant app or the customer storefront.');
        }
        return target;
    }
    async saveAppIcons(appIcons, userId) {
        const { enableGraceCredits: _ignored, ...current } = await this.getPublicBranding();
        const value = { ...current, appIcons };
        await this.prisma.platformSetting.upsert({
            where: { key: 'SITE_BRANDING' },
            create: { key: 'SITE_BRANDING', value: value, description: 'Global site title, brand logos, and footer configuration', isSecret: false, updatedBy: userId },
            update: { value: value, updatedBy: userId },
        });
    }
    async deleteIconFiles(set) {
        for (const url of [set.icon192, set.icon512, set.maskable512, set.apple180]) {
            await this.storageService.deleteFile(url).catch(() => false);
        }
    }
    async getPublicBranding() {
        try {
            const [setting, creditConfig] = await Promise.all([
                this.prisma.platformSetting.findUnique({
                    where: { key: 'SITE_BRANDING' },
                }),
                this.getCreditConfig(),
            ]);
            const branding = !setting || !setting.value
                ? exports.DEFAULT_BRANDING
                : {
                    ...exports.DEFAULT_BRANDING,
                    ...setting.value,
                    appIcons: { ...exports.DEFAULT_BRANDING.appIcons, ...(setting.value?.appIcons || {}) },
                };
            return {
                ...branding,
                enableGraceCredits: creditConfig.enableGraceCredits,
            };
        }
        catch {
            return {
                ...exports.DEFAULT_BRANDING,
                enableGraceCredits: exports.DEFAULT_CREDIT_CONFIG.enableGraceCredits,
            };
        }
    }
    async getCreditConfig() {
        try {
            const setting = await this.prisma.platformSetting.findUnique({
                where: { key: 'CREDIT_CONFIG' },
            });
            if (!setting || !setting.value) {
                return exports.DEFAULT_CREDIT_CONFIG;
            }
            return {
                ...exports.DEFAULT_CREDIT_CONFIG,
                ...setting.value,
            };
        }
        catch {
            return exports.DEFAULT_CREDIT_CONFIG;
        }
    }
    async updateCreditConfig(dto, userId) {
        const current = await this.getCreditConfig();
        const updated = {
            enableGraceCredits: typeof dto.enableGraceCredits === 'boolean'
                ? dto.enableGraceCredits
                : current.enableGraceCredits,
        };
        await this.prisma.platformSetting.upsert({
            where: { key: 'CREDIT_CONFIG' },
            create: {
                key: 'CREDIT_CONFIG',
                value: updated,
                description: 'Global credit ledger and emergency grace buffer configuration',
                isSecret: false,
                updatedBy: userId,
            },
            update: {
                value: updated,
                updatedBy: userId,
            },
        });
        return updated;
    }
    async getBranding() {
        return this.getPublicBranding();
    }
    async updateBranding(dto, userId) {
        const { enableGraceCredits: _grace, ...current } = await this.getPublicBranding();
        const input = dto && typeof dto === 'object' ? dto : {};
        const changes = {};
        for (const key of BRANDING_TEXT_FIELDS) {
            if (input[key] === undefined)
                continue;
            if (typeof input[key] !== 'string')
                throw new common_1.BadRequestException(`${key} must be text.`);
            const value = input[key].trim();
            if (value.length > 500)
                throw new common_1.BadRequestException(`${key} is too long.`);
            changes[key] = value;
        }
        if (changes.defaultCurrency !== undefined && !/^[A-Z]{3}$/.test(changes.defaultCurrency.toUpperCase())) {
            throw new common_1.BadRequestException('Use a 3-letter currency code, like INR.');
        }
        if (changes.defaultCurrency)
            changes.defaultCurrency = changes.defaultCurrency.toUpperCase();
        for (const key of [...BRANDING_URL_FIELDS, ...BRANDING_LINK_FIELDS]) {
            if (input[key] === undefined)
                continue;
            if (input[key] !== null && typeof input[key] !== 'string')
                throw new common_1.BadRequestException(`${key} must be a link.`);
            const value = String(input[key] ?? '').trim();
            if (value.length > 2048 || !isSafeLink(value)) {
                throw new common_1.BadRequestException('Links must start with / or http(s)://');
            }
            changes[key] = BRANDING_URL_FIELDS.includes(key) ? value || null : value;
        }
        if (input.showPoweredByBadge !== undefined) {
            if (typeof input.showPoweredByBadge !== 'boolean')
                throw new common_1.BadRequestException('showPoweredByBadge must be true or false.');
            changes.showPoweredByBadge = input.showPoweredByBadge;
        }
        const updated = {
            ...current,
            ...changes,
            appIcons: current.appIcons,
        };
        await this.prisma.platformSetting.upsert({
            where: { key: 'SITE_BRANDING' },
            create: {
                key: 'SITE_BRANDING',
                value: updated,
                description: 'Global site title, brand logos, and footer configuration',
                isSecret: false,
                updatedBy: userId,
            },
            update: {
                value: updated,
                updatedBy: userId,
            },
        });
        return updated;
    }
    async getStripeConfig() {
        try {
            const setting = await this.prisma.platformSetting.findUnique({
                where: { key: 'STRIPE_CONFIG' },
            });
            const raw = this.pickStripeConfig(setting?.value ? (0, stripe_secrets_util_1.openStripeSecrets)({ ...exports.DEFAULT_STRIPE_CONFIG, ...setting.value }) : exports.DEFAULT_STRIPE_CONFIG);
            return {
                ...raw,
                testSecretKey: raw.testSecretKey ? this.maskKey(raw.testSecretKey) : '',
                testWebhookSecret: raw.testWebhookSecret ? this.maskKey(raw.testWebhookSecret) : '',
                liveSecretKey: raw.liveSecretKey ? this.maskKey(raw.liveSecretKey) : '',
                liveWebhookSecret: raw.liveWebhookSecret ? this.maskKey(raw.liveWebhookSecret) : '',
                hasTestSecretKey: Boolean(raw.testSecretKey),
                hasLiveSecretKey: Boolean(raw.liveSecretKey),
            };
        }
        catch {
            return { ...exports.DEFAULT_STRIPE_CONFIG, hasTestSecretKey: false, hasLiveSecretKey: false };
        }
    }
    pickStripeConfig(value) {
        return {
            mode: value.mode === 'live' ? 'live' : 'test',
            testPublishableKey: String(value.testPublishableKey || ''),
            testSecretKey: String(value.testSecretKey || ''),
            testWebhookSecret: String(value.testWebhookSecret || ''),
            livePublishableKey: String(value.livePublishableKey || ''),
            liveSecretKey: String(value.liveSecretKey || ''),
            liveWebhookSecret: String(value.liveWebhookSecret || ''),
            defaultCurrency: String(value.defaultCurrency || exports.DEFAULT_STRIPE_CONFIG.defaultCurrency),
            platformFeePercentage: Number.isFinite(Number(value.platformFeePercentage)) ? Number(value.platformFeePercentage) : 0,
            isActive: Boolean(value.isActive),
        };
    }
    async updateStripeConfig(dto, userId) {
        const input = dto && typeof dto === 'object' ? dto : {};
        const existing = await this.prisma.platformSetting.findUnique({
            where: { key: 'STRIPE_CONFIG' },
        });
        const stored = existing?.value
            ? { ...exports.DEFAULT_STRIPE_CONFIG, ...existing.value }
            : { ...exports.DEFAULT_STRIPE_CONFIG };
        const current = this.pickStripeConfig(stored);
        const next = { ...current };
        if (input.mode !== undefined) {
            if (input.mode !== 'test' && input.mode !== 'live')
                throw new common_1.BadRequestException('Mode must be test or live.');
            next.mode = input.mode;
        }
        if (input.platformFeePercentage !== undefined) {
            const fee = Number(input.platformFeePercentage);
            if (!Number.isFinite(fee) || fee < 0 || fee > 100) {
                throw new common_1.BadRequestException('Platform fee must be between 0 and 100.');
            }
            next.platformFeePercentage = Math.round(fee * 100) / 100;
        }
        if (input.isActive !== undefined) {
            if (typeof input.isActive !== 'boolean')
                throw new common_1.BadRequestException('isActive must be true or false.');
            next.isActive = input.isActive;
        }
        if (input.defaultCurrency !== undefined) {
            const cur = String(input.defaultCurrency || '').trim().toUpperCase();
            if (!/^[A-Z]{3}$/.test(cur))
                throw new common_1.BadRequestException('Use a 3-letter currency code, like INR.');
            next.defaultCurrency = cur;
        }
        for (const key of ['testPublishableKey', 'livePublishableKey']) {
            if (input[key] === undefined)
                continue;
            const value = String(input[key] ?? '').trim();
            if (value.length > 255)
                throw new common_1.BadRequestException('That key is too long.');
            next[key] = value;
        }
        for (const key of stripe_secrets_util_1.STRIPE_SECRET_FIELDS) {
            const sent = input[key];
            if (typeof sent === 'string' && sent.trim() && !sent.includes('•••')) {
                if (sent.trim().length > 500)
                    throw new common_1.BadRequestException('That key is too long.');
                next[key] = (0, stripe_secrets_util_1.sealSecret)(sent.trim());
            }
            else {
                const prev = stored[key];
                next[key] = !prev ? '' : (0, stripe_secrets_util_1.isEncryptedSecret)(prev) ? prev : (0, stripe_secrets_util_1.sealSecret)((0, stripe_secrets_util_1.openSecret)(prev));
            }
        }
        await this.prisma.platformSetting.upsert({
            where: { key: 'STRIPE_CONFIG' },
            create: {
                key: 'STRIPE_CONFIG',
                value: next,
                description: 'Global Stripe payment gateway credentials and mode',
                isSecret: true,
                updatedBy: userId,
            },
            update: {
                value: next,
                updatedBy: userId,
            },
        });
        return this.getStripeConfig();
    }
    async testStripeConnection() {
        const setting = await this.prisma.platformSetting.findUnique({
            where: { key: 'STRIPE_CONFIG' },
        });
        const config = this.pickStripeConfig(setting?.value ? (0, stripe_secrets_util_1.openStripeSecrets)({ ...exports.DEFAULT_STRIPE_CONFIG, ...setting.value }) : exports.DEFAULT_STRIPE_CONFIG);
        const activeSecretKey = config.mode === 'live' ? config.liveSecretKey : config.testSecretKey;
        if (!activeSecretKey) {
            return {
                success: false,
                mode: config.mode,
                message: `No ${config.mode.toUpperCase()} Stripe Secret Key configured. Please enter a valid Secret Key.`,
            };
        }
        try {
            const Stripe = require('stripe');
            const stripeClient = new Stripe(activeSecretKey, { apiVersion: '2023-10-16' });
            const balance = await stripeClient.balance.retrieve();
            return {
                success: true,
                mode: config.mode,
                message: `Successfully connected to Stripe API in ${config.mode.toUpperCase()} mode!`,
                currency: balance.available?.[0]?.currency?.toUpperCase() || config.defaultCurrency,
            };
        }
        catch (err) {
            const auth = err?.type === 'StripeAuthenticationError' || err?.statusCode === 401;
            return {
                success: false,
                mode: config.mode,
                message: auth
                    ? 'Stripe did not accept this Secret Key. Check the key and try again.'
                    : 'Could not reach Stripe. Please try again.',
            };
        }
    }
    maskKey(key) {
        if (!key || key.length < 8)
            return '••••••••';
        const prefix = key.slice(0, 7);
        const suffix = key.slice(-4);
        return `${prefix}••••••••${suffix}`;
    }
};
exports.AdminSettingsService = AdminSettingsService;
exports.AdminSettingsService = AdminSettingsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        storage_service_1.StorageService])
], AdminSettingsService);
//# sourceMappingURL=admin-settings.service.js.map