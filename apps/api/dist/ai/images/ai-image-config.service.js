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
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiImageConfigService = exports.GENERAL_LIMITS = exports.MAX_IMAGES_PER_REQUEST = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../prisma/prisma.service");
const secret_util_1 = require("../../common/crypto/secret.util");
const db_util_1 = require("./db.util");
const registry_1 = require("./providers/registry");
exports.MAX_IMAGES_PER_REQUEST = 30;
exports.GENERAL_LIMITS = {
    maxPerRequest: [1, exports.MAX_IMAGES_PER_REQUEST],
    monthlyPerOwner: [0, 100000],
    creditsPerImage: [0, 1000],
    retryBaseSeconds: [1, 600],
    retryMaxSeconds: [1, 3600],
    maxProcessingHours: [1, 72],
    breakerFailures: [1, 100],
    breakerCooldownSeconds: [5, 3600],
    quotaProbeMinutes: [1, 1440],
};
const PROVIDER_LIMITS = {
    concurrency: [1, 20],
    requestsPerMinute: [1, 720],
    dailyLimit: [0, 1000000],
    monthlyLimit: [0, 10000000],
    monthlyCostLimitUsd: [0, 100000],
    maxRetries: [0, 10],
    timeoutSeconds: [5, 300],
};
const KEY = 'AI_IMAGE_CONFIG';
let AiImageConfigService = class AiImageConfigService {
    prisma;
    registry;
    constructor(prisma, registry) {
        this.prisma = prisma;
        this.registry = registry;
    }
    merge(stored) {
        const providers = {};
        for (const provider of this.registry.all()) {
            const defaults = provider.defaults();
            const saved = stored.providers?.[provider.id];
            providers[provider.id] = {
                ...defaults,
                ...saved,
                options: { ...defaults.options, ...saved?.options },
                credentials: { ...saved?.credentials },
            };
        }
        const ids = this.registry.all().map((p) => p.id);
        const priority = (stored.priority || []).filter((id) => ids.includes(id));
        return {
            enabled: false,
            maxPerRequest: 20,
            monthlyPerOwner: 100,
            creditsPerImage: 0,
            fallbackEnabled: true,
            retryBaseSeconds: 5,
            retryMaxSeconds: 300,
            maxProcessingHours: 49,
            breakerFailures: 3,
            breakerCooldownSeconds: 60,
            quotaProbeMinutes: 60,
            ...stored,
            priority: [...priority, ...ids.filter((id) => !priority.includes(id))],
            providers,
        };
    }
    async get(db = this.prisma) {
        const setting = await db.platformSetting.findUnique({ where: { key: KEY } });
        return this.merge(setting?.value || {});
    }
    credentials(provider, settings) {
        const result = {};
        for (const field of provider.credentialFields) {
            const saved = settings.credentials[field.key];
            const value = saved
                ? field.secret
                    ? (0, secret_util_1.decryptSecret)(saved)
                    : saved
                : field.env
                    ? process.env[field.env]
                    : '';
            if (value)
                result[field.key] = value;
        }
        return result;
    }
    hasCredentials(provider, settings) {
        const credentials = this.credentials(provider, settings);
        return provider.credentialFields.every((f) => credentials[f.key]);
    }
    context(provider, settings) {
        return {
            model: settings.model,
            credentials: this.credentials(provider, settings),
            options: settings.options,
            timeoutMs: settings.timeoutSeconds * 1000,
        };
    }
    toPublic(config) {
        const providers = this.registry.all().map((provider) => {
            const settings = config.providers[provider.id];
            const { credentials: _hidden, ...rest } = settings;
            return {
                id: provider.id,
                label: provider.label,
                models: provider.models,
                optionFields: provider.optionFields,
                validationNote: provider.validationNote,
                mode: provider.mode(settings),
                estimatedCostUsd: provider.estimateCostUsd(settings, provider.mode(settings)),
                ...rest,
                credentials: provider.credentialFields.map((field) => {
                    const saved = settings.credentials[field.key];
                    const readable = saved ? (field.secret ? (0, secret_util_1.decryptSecret)(saved) : saved) : null;
                    return {
                        key: field.key,
                        label: field.label,
                        help: field.help,
                        secret: field.secret,
                        source: saved
                            ? readable
                                ? 'admin'
                                : 'unreadable'
                            : field.env && process.env[field.env]
                                ? 'env'
                                : null,
                        hint: readable ? (field.secret ? `••••${readable.slice(-4)}` : readable) : '',
                    };
                }),
            };
        });
        const { providers: _all, ...general } = config;
        return { ...general, providers };
    }
    async update(dto, userId) {
        return this.prisma.$transaction(async (tx) => {
            await (0, db_util_1.advisoryLock)(tx, 'ai-image-config');
            const config = await this.get(tx);
            const number = (value, label, [min, max], integer = true) => {
                const n = value;
                if (typeof n !== 'number' || !Number.isFinite(n) || (integer && !Number.isInteger(n)) || n < min || n > max) {
                    throw new common_1.BadRequestException(`${label} must be ${integer ? 'a whole number' : 'a number'} from ${min} to ${max}.`);
                }
                return n;
            };
            for (const [key, range] of Object.entries(exports.GENERAL_LIMITS)) {
                const value = dto[key];
                if (value !== undefined)
                    config[key] = number(value, key, range);
            }
            if (dto.enabled !== undefined)
                config.enabled = dto.enabled === true;
            if (dto.fallbackEnabled !== undefined)
                config.fallbackEnabled = dto.fallbackEnabled === true;
            if (dto.priority !== undefined) {
                const ids = this.registry.all().map((p) => p.id);
                if (!Array.isArray(dto.priority) || dto.priority.some((id) => !ids.includes(id)) || new Set(dto.priority).size !== ids.length) {
                    throw new common_1.BadRequestException('Priority must list every provider exactly once.');
                }
                config.priority = dto.priority;
            }
            for (const [id, change] of Object.entries(dto.providers || {})) {
                const provider = this.registry.get(id);
                if (!provider)
                    throw new common_1.BadRequestException(`Unknown provider "${id}".`);
                const settings = config.providers[id];
                let credentialsChanged = false;
                for (const [key, range] of Object.entries(PROVIDER_LIMITS)) {
                    const value = change[key];
                    if (value !== undefined) {
                        settings[key] = number(value, `${provider.label} ${key}`, range, key !== 'monthlyCostLimitUsd');
                    }
                }
                if (change.model !== undefined && change.model !== settings.model) {
                    if (!provider.modelPattern.test(change.model)) {
                        throw new common_1.BadRequestException(`"${change.model}" is not a supported ${provider.label} model.`);
                    }
                    settings.model = change.model;
                    credentialsChanged = true;
                }
                for (const [key, value] of Object.entries(change.options || {})) {
                    const field = provider.optionFields.find((f) => f.key === key);
                    if (!field)
                        throw new common_1.BadRequestException(`Unknown option "${key}".`);
                    if (field.type === 'select') {
                        if (!field.choices.includes(String(value))) {
                            throw new common_1.BadRequestException(`${field.label} is not a valid choice.`);
                        }
                        settings.options[key] = String(value);
                    }
                    else {
                        settings.options[key] = number(value, field.label, [field.min, field.max], false);
                    }
                }
                for (const [key, raw] of Object.entries(change.credentials || {})) {
                    const field = provider.credentialFields.find((f) => f.key === key);
                    if (!field)
                        throw new common_1.BadRequestException(`Unknown credential "${key}".`);
                    const value = String(raw || '').trim();
                    if (value && !field.pattern.test(value)) {
                        throw new common_1.BadRequestException(`That does not look like a valid ${provider.label} ${field.label}.`);
                    }
                    if (value)
                        settings.credentials[key] = field.secret ? (0, secret_util_1.encryptSecret)(value) : value;
                    else
                        delete settings.credentials[key];
                    credentialsChanged = true;
                }
                const state = await tx.aiImageProviderState.upsert({
                    where: { provider: id },
                    create: { provider: id },
                    update: {},
                });
                let version = state.credentialVersion;
                if (credentialsChanged) {
                    version += 1;
                    settings.enabled = false;
                    await tx.aiImageProviderState.update({
                        where: { provider: id },
                        data: {
                            credentialVersion: version,
                            breaker: 'CLOSED',
                            failures: 0,
                            openCount: 0,
                            openUntil: null,
                            errorKind: null,
                            reason: null,
                            probeTaskId: null,
                            probeUntil: null,
                        },
                    });
                }
                if (change.enabled !== undefined) {
                    settings.enabled = change.enabled === true;
                    if (settings.enabled && state.validatedVersion !== version) {
                        throw new common_1.BadRequestException(`Run "Test connection" for ${provider.label} successfully before enabling it.`);
                    }
                }
            }
            const value = config;
            await tx.platformSetting.upsert({
                where: { key: KEY },
                create: { key: KEY, description: 'AI dish photo providers and limits', isSecret: true, value, updatedBy: userId },
                update: { value, isSecret: true, updatedBy: userId },
            });
            return config;
        });
    }
};
exports.AiImageConfigService = AiImageConfigService;
exports.AiImageConfigService = AiImageConfigService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        registry_1.ProviderRegistry])
], AiImageConfigService);
//# sourceMappingURL=ai-image-config.service.js.map