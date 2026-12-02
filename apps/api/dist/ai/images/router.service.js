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
var ImageRouterService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ImageRouterService = void 0;
exports.utcDayStart = utcDayStart;
exports.utcMonthStart = utcMonthStart;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../prisma/prisma.service");
const ai_image_config_service_1 = require("./ai-image-config.service");
const registry_1 = require("./providers/registry");
const MAX_COOLDOWN_MS = 60 * 60 * 1000;
function utcDayStart(now) {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}
function utcMonthStart(now) {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
let ImageRouterService = ImageRouterService_1 = class ImageRouterService {
    prisma;
    registry;
    configService;
    logger = new common_1.Logger(ImageRouterService_1.name);
    constructor(prisma, registry, configService) {
        this.prisma = prisma;
        this.registry = registry;
        this.configService = configService;
    }
    async snapshot(config, db = this.prisma, now = new Date()) {
        const result = new Map();
        for (const provider of this.registry.all()) {
            const id = provider.id;
            const settings = config.providers[id];
            const state = await db.aiImageProviderState.upsert({
                where: { provider: id },
                create: { provider: id },
                update: {},
            });
            const inFlight = await db.aiImageTask.count({
                where: { provider: id, status: 'PROCESSING', leaseUntil: { gt: now } },
            });
            const lastMinute = await db.aiImageAttempt.count({
                where: { provider: id, startedAt: { gt: new Date(now.getTime() - 60_000) } },
            });
            const today = await db.aiImageAttempt.count({
                where: { provider: id, startedAt: { gte: utcDayStart(now) } },
            });
            const month = await db.aiImageAttempt.aggregate({
                where: { provider: id, startedAt: { gte: utcMonthStart(now) } },
                _count: true,
                _sum: { costUsd: true },
            });
            result.set(id, {
                provider,
                state,
                usable: settings.enabled &&
                    state.validatedVersion === state.credentialVersion &&
                    this.configService.hasCredentials(provider, settings),
                inFlight,
                lastMinute,
                today,
                month: month._count,
                monthCostUsd: month._sum.costUsd || 0,
            });
        }
        return result;
    }
    choose(config, snapshot, task, now = new Date()) {
        let order = config.priority.filter((id) => snapshot.get(id)?.usable);
        if (!config.fallbackEnabled) {
            order = order.filter((id) => id === (task.selectedProvider || order[0]));
        }
        let blocked = false;
        for (const id of order) {
            if (task.exhaustedProviders.includes(id))
                continue;
            const info = snapshot.get(id);
            const { state } = info;
            const settings = config.providers[id];
            if (state.breaker !== 'CLOSED' && (state.errorKind === 'auth' || state.errorKind === 'config')) {
                continue;
            }
            let probe = false;
            if (state.breaker !== 'CLOSED') {
                const cooling = state.openUntil && state.openUntil > now;
                const probing = state.probeUntil && state.probeUntil > now;
                if (cooling || probing) {
                    blocked = true;
                    continue;
                }
                probe = true;
            }
            const cost = info.provider.estimateCostUsd(settings, info.provider.mode(settings));
            if ((settings.dailyLimit > 0 && info.today >= settings.dailyLimit) ||
                (settings.monthlyLimit > 0 && info.month >= settings.monthlyLimit) ||
                (settings.monthlyCostLimitUsd > 0 && info.monthCostUsd + cost > settings.monthlyCostLimitUsd)) {
                blocked = true;
                continue;
            }
            if (info.lastMinute >= settings.requestsPerMinute ||
                (info.provider.mode(settings) === 'sync' && info.inFlight >= settings.concurrency)) {
                return { type: 'wait' };
            }
            return { type: 'use', provider: id, probe };
        }
        return blocked ? { type: 'wait' } : { type: 'none' };
    }
    async recordSuccess(provider, credentialVersion, taskIds) {
        await this.prisma.aiImageProviderState.updateMany({
            where: {
                provider,
                credentialVersion,
                ...(taskIds ? { OR: [{ breaker: 'CLOSED' }, { probeTaskId: { in: taskIds } }] } : {}),
            },
            data: {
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
    async recordFailure(config, provider, credentialVersion, error, now = new Date()) {
        if (error.kind === 'rejected' || error.kind === 'invalid_image') {
            await this.prisma.aiImageProviderState.updateMany({
                where: { provider, credentialVersion },
                data: { probeTaskId: null, probeUntil: null },
            });
            return;
        }
        const updated = await this.prisma.aiImageProviderState.updateMany({
            where: { provider, credentialVersion },
            data: { failures: { increment: 1 } },
        });
        if (updated.count !== 1)
            return;
        const state = await this.prisma.aiImageProviderState.findUniqueOrThrow({ where: { provider } });
        const wasProbe = state.breaker !== 'CLOSED';
        if (!error.providerWide && !wasProbe && state.failures < config.breakerFailures)
            return;
        let openUntil = null;
        if (error.kind === 'quota') {
            openUntil = new Date(now.getTime() + Math.max(error.details.retryAfterMs || 0, config.quotaProbeMinutes * 60_000));
        }
        else if (error.kind !== 'auth' && error.kind !== 'config') {
            const cooldown = config.breakerCooldownSeconds * 1000 * 2 ** state.openCount;
            openUntil = new Date(now.getTime() + Math.min(cooldown, MAX_COOLDOWN_MS));
        }
        await this.prisma.aiImageProviderState.update({
            where: { provider },
            data: {
                breaker: 'OPEN',
                openCount: wasProbe || state.openCount === 0 ? state.openCount + 1 : state.openCount,
                openUntil,
                errorKind: error.kind,
                reason: error.message,
                probeTaskId: null,
                probeUntil: null,
            },
        });
        this.logger.warn(`${provider} paused (${error.kind}): ${error.message}`);
    }
};
exports.ImageRouterService = ImageRouterService;
exports.ImageRouterService = ImageRouterService = ImageRouterService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        registry_1.ProviderRegistry,
        ai_image_config_service_1.AiImageConfigService])
], ImageRouterService);
//# sourceMappingURL=router.service.js.map