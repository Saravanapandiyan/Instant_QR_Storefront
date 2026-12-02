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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiImageAdminService = exports.SAMPLE_DISHES = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../prisma/prisma.service");
const storage_service_1 = require("../../common/storage/storage.service");
const dish_image_util_1 = require("../../common/storage/dish-image.util");
const ai_image_config_service_1 = require("./ai-image-config.service");
const registry_1 = require("./providers/registry");
const provider_types_1 = require("./providers/provider.types");
const router_service_1 = require("./router.service");
const task_types_1 = require("./task.types");
const dish_visuals_service_1 = require("./dish-visuals.service");
exports.SAMPLE_DISHES = [
    { name: 'Aattukal Soup', category: 'Soups', description: 'South Indian goat trotter soup with pepper' },
    { name: 'Pongal', category: 'Breakfast', description: 'South Indian rice and lentil porridge with ghee and pepper' },
    { name: 'Poori', category: 'Breakfast', description: 'Puffed deep-fried wheat bread with potato masala' },
    { name: 'Dosa', category: 'Breakfast', description: 'Crisp South Indian crepe with chutney and sambar' },
    { name: 'Biryani', category: 'Rice', description: 'Fragrant Indian spiced rice with meat, served with raita' },
];
let AiImageAdminService = class AiImageAdminService {
    prisma;
    storage;
    configService;
    router;
    registry;
    visuals;
    constructor(prisma, storage, configService, router, registry, visuals) {
        this.prisma = prisma;
        this.storage = storage;
        this.configService = configService;
        this.router = router;
        this.registry = registry;
        this.visuals = visuals;
    }
    async overview() {
        const config = await this.configService.get();
        const snapshot = await this.router.snapshot(config);
        const view = this.configService.toPublic(config);
        const usage = await this.usage();
        const providers = view.providers.map((provider) => {
            const { state, usable } = snapshot.get(provider.id);
            return {
                ...provider,
                usable,
                validated: state.validatedVersion === state.credentialVersion,
                validatedAt: state.validatedAt,
                health: {
                    breaker: state.breaker,
                    errorKind: state.errorKind,
                    reason: state.reason,
                    openUntil: state.openUntil,
                },
                usage: usage.providers.find((u) => u.id === provider.id),
            };
        });
        const jobs = await this.prisma.aiImageJob.findMany({
            orderBy: { createdAt: 'desc' },
            take: 20,
            include: { tasks: { select: { status: true, provider: true, error: true } } },
        });
        const restaurants = await this.prisma.restaurant.findMany({
            where: { id: { in: jobs.map((j) => j.restaurantId) } },
            select: { id: true, name: true },
        });
        const names = new Map(restaurants.map((r) => [r.id, r.name]));
        return {
            config: { ...view, providers },
            available: config.enabled && providers.some((p) => p.usable),
            totals: usage.totals,
            recentJobs: jobs.map((j) => ({
                id: j.id,
                restaurantName: names.get(j.restaurantId) || 'Deleted restaurant',
                status: j.status,
                total: j.total,
                completed: j.completed,
                failed: j.failed,
                pending: j.tasks.filter((t) => task_types_1.ACTIVE_TASKS.includes(t.status)).length,
                byProvider: this.registry
                    .all()
                    .map((p) => ({
                    id: p.id,
                    images: j.tasks.filter((t) => t.status === 'COMPLETED' && t.provider === p.id).length,
                }))
                    .filter((p) => p.images > 0),
                error: j.tasks.find((t) => t.error)?.error || null,
                createdAt: j.createdAt,
            })),
        };
    }
    async update(dto, userId) {
        await this.configService.update(dto, userId);
        return this.overview();
    }
    async usage(since = (0, router_service_1.utcMonthStart)(new Date())) {
        const attempts = await this.prisma.aiImageAttempt.findMany({
            where: { startedAt: { gte: since } },
            select: {
                provider: true, mode: true, outcome: true, isRetry: true, isFallback: true,
                durationMs: true, costUsd: true, costConfirmed: true,
            },
        });
        const config = await this.configService.get();
        const generated = attempts.filter((a) => a.outcome === 'SUCCESS' && a.mode !== 'test');
        const totalImages = generated.length;
        const providers = this.registry.all().map(({ id }) => {
            const mine = attempts.filter((a) => a.provider === id);
            const success = mine.filter((a) => a.outcome === 'SUCCESS' && a.mode !== 'test');
            const timed = success.filter((a) => a.durationMs !== null);
            const cost = mine.reduce((sum, a) => sum + a.costUsd, 0);
            const settings = config.providers[id];
            return {
                id,
                requests: mine.length,
                successful: success.length,
                failed: mine.filter((a) => a.outcome === 'FAILED').length,
                unknown: mine.filter((a) => a.outcome === 'UNKNOWN').length,
                retries: mine.filter((a) => a.isRetry).length,
                fallbacks: success.filter((a) => a.isFallback).length,
                averageMs: timed.length
                    ? Math.round(timed.reduce((sum, a) => sum + a.durationMs, 0) / timed.length)
                    : null,
                costUsd: cost,
                costPerImageUsd: success.length ? cost / success.length : null,
                costIsEstimate: !mine.some((a) => a.costConfirmed),
                share: totalImages ? success.length / totalImages : 0,
                remainingThisMonth: settings.monthlyLimit ? Math.max(0, settings.monthlyLimit - mine.length) : null,
                remainingBudgetUsd: settings.monthlyCostLimitUsd
                    ? Math.max(0, settings.monthlyCostLimitUsd - cost)
                    : null,
            };
        });
        return {
            since,
            providers,
            totals: {
                successful: totalImages,
                failed: attempts.filter((a) => a.outcome === 'FAILED' && a.mode !== 'test').length,
                requests: attempts.length,
                retries: attempts.filter((a) => a.isRetry).length,
                fallbacks: generated.filter((a) => a.isFallback).length,
                costUsd: attempts.reduce((sum, a) => sum + a.costUsd, 0),
            },
        };
    }
    async target(id) {
        const provider = this.registry.get(id);
        if (!provider)
            throw new common_1.NotFoundException('Unknown provider.');
        const config = await this.configService.get();
        const settings = config.providers[id];
        const state = await this.prisma.aiImageProviderState.upsert({
            where: { provider: id },
            create: { provider: id },
            update: {},
        });
        return { provider, settings, state, config };
    }
    async test(id) {
        const { provider, settings, state, config } = await this.target(id);
        if (!this.configService.hasCredentials(provider, settings)) {
            return { success: false, message: `Save the ${provider.label} credentials first.` };
        }
        const generates = provider.mode(settings) === 'sync' && id !== 'gemini';
        const attempt = await this.prisma.aiImageAttempt.create({
            data: {
                provider: id,
                model: settings.model,
                mode: 'test',
                costUsd: generates ? provider.estimateCostUsd({ ...settings, options: { ...settings.options, steps: 1 } }, 'sync') : 0,
                credentialVersion: state.credentialVersion,
            },
        });
        const started = Date.now();
        try {
            await provider.validate(this.configService.context(provider, settings));
        }
        catch (err) {
            const error = err instanceof provider_types_1.ProviderError ? err : new provider_types_1.ProviderError(String(err.message), 'temporary');
            await this.prisma.aiImageAttempt.update({
                where: { id: attempt.id },
                data: {
                    outcome: 'FAILED', errorKind: error.kind, error: error.message,
                    durationMs: Date.now() - started, finishedAt: new Date(),
                    ...(error.billable === 'no' ? { costUsd: 0 } : {}),
                },
            });
            if (error.kind === 'auth' || error.kind === 'config') {
                await this.prisma.aiImageProviderState.update({ where: { provider: id }, data: { validatedVersion: null } });
            }
            await this.router.recordFailure(config, id, state.credentialVersion, error);
            return { success: false, message: error.message, errorKind: error.kind };
        }
        await this.prisma.aiImageAttempt.update({
            where: { id: attempt.id },
            data: { outcome: 'SUCCESS', durationMs: Date.now() - started, finishedAt: new Date() },
        });
        await this.router.recordSuccess(id, state.credentialVersion);
        await this.prisma.aiImageProviderState.update({
            where: { provider: id },
            data: { validatedVersion: state.credentialVersion, validatedAt: new Date() },
        });
        return { success: true, message: 'Connection works. The provider can be enabled.' };
    }
    async reset(id) {
        const { state } = await this.target(id);
        await this.router.recordSuccess(id, state.credentialVersion);
        return { success: true };
    }
    async samples(id) {
        const { provider, settings, state } = await this.target(id);
        if (state.validatedVersion !== state.credentialVersion) {
            throw new common_1.BadRequestException('Run "Test connection" successfully first.');
        }
        const context = this.configService.context(provider, settings);
        const visuals = this.visuals
            ? await this.visuals.describe(exports.SAMPLE_DISHES.map((d) => ({ key: d.name, name: d.name, category: d.category, description: d.description })))
            : new Map();
        const results = [];
        for (const dish of exports.SAMPLE_DISHES) {
            const prompt = (0, task_types_1.buildDishPrompt)(dish.name, dish.category, dish.description, {}, visuals.get(dish.name));
            const cost = provider.estimateCostUsd(settings, 'sync');
            const attempt = await this.prisma.aiImageAttempt.create({
                data: {
                    provider: id, model: settings.model, mode: 'sample', costUsd: cost,
                    credentialVersion: state.credentialVersion,
                },
            });
            const started = Date.now();
            try {
                const image = await provider.generate({ key: dish.name, prompt }, context);
                const resized = await (0, dish_image_util_1.validateGeneratedImage)(image.data);
                const file = `ai-samples/${id}-${dish.name.toLowerCase().replace(/\W+/g, '-')}.webp`;
                await this.storage.writeAtomic(file, resized);
                const durationMs = Date.now() - started;
                await this.prisma.aiImageAttempt.update({
                    where: { id: attempt.id },
                    data: { outcome: 'SUCCESS', durationMs, finishedAt: new Date() },
                });
                results.push({ dish: dish.name, prompt, imageUrl: `${file}?t=${Date.now()}`, durationMs, estimatedCostUsd: cost, error: null });
            }
            catch (err) {
                const error = err instanceof provider_types_1.ProviderError ? err : new provider_types_1.ProviderError(String(err.message), 'invalid_image', { billable: 'yes' });
                const durationMs = Date.now() - started;
                await this.prisma.aiImageAttempt.update({
                    where: { id: attempt.id },
                    data: {
                        outcome: error.billable === 'unknown' ? 'UNKNOWN' : 'FAILED', errorKind: error.kind,
                        error: error.message, durationMs, finishedAt: new Date(),
                        ...(error.billable === 'no' ? { costUsd: 0 } : {}),
                    },
                });
                results.push({ dish: dish.name, prompt, imageUrl: null, durationMs, estimatedCostUsd: 0, error: error.message });
                if (error.providerWide)
                    break;
            }
        }
        return { provider: id, model: settings.model, results };
    }
};
exports.AiImageAdminService = AiImageAdminService;
exports.AiImageAdminService = AiImageAdminService = __decorate([
    (0, common_1.Injectable)(),
    __param(5, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        storage_service_1.StorageService,
        ai_image_config_service_1.AiImageConfigService,
        router_service_1.ImageRouterService,
        registry_1.ProviderRegistry,
        dish_visuals_service_1.DishVisualsService])
], AiImageAdminService);
//# sourceMappingURL=admin.service.js.map