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
exports.AiImageJobService = void 0;
const common_1 = require("@nestjs/common");
const restaurant_access_service_1 = require("../../common/access/restaurant-access.service");
const crypto_1 = require("crypto");
const prisma_service_1 = require("../../prisma/prisma.service");
const ai_image_config_service_1 = require("./ai-image-config.service");
const db_util_1 = require("./db.util");
const image_credits_service_1 = require("./image-credits.service");
const router_service_1 = require("./router.service");
const task_types_1 = require("./task.types");
const dish_visuals_service_1 = require("./dish-visuals.service");
const worker_service_1 = require("./worker.service");
const UNAVAILABLE = 'AI image generation is not available right now';
function dishKey(name, category) {
    return `${name.trim()}|${category || ''}`.toLowerCase();
}
function canEditSharedMenu(permissions, assignedBranches) {
    const list = Array.isArray(assignedBranches) ? assignedBranches : [];
    const everyOutlet = list.length === 0 || list.includes('ALL');
    return everyOutlet && (0, restaurant_access_service_1.hasMenuPage)(permissions);
}
let AiImageJobService = class AiImageJobService {
    prisma;
    configService;
    credits;
    router;
    worker;
    visuals;
    constructor(prisma, configService, credits, router, worker, visuals) {
        this.prisma = prisma;
        this.configService = configService;
        this.credits = credits;
        this.router = router;
        this.worker = worker;
        this.visuals = visuals;
    }
    async assertMenuAccess(userId, restaurantId) {
        const restaurant = await this.prisma.restaurant.findUnique({
            where: { id: restaurantId },
            include: { staffMembers: { where: { userId, isActive: true } } },
        });
        if (!restaurant || restaurant.isDeleted) {
            throw new common_1.NotFoundException('Restaurant not found.');
        }
        if (restaurant.ownerId === userId)
            return restaurant;
        const staff = restaurant.staffMembers[0];
        if (staff && canEditSharedMenu(staff.permissions, staff.assignedBranches))
            return restaurant;
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (user && !user.isDeleted && (user.role === 'SUPER_ADMIN' || user.isPlatformAdmin))
            return restaurant;
        throw new common_1.ForbiddenException('You do not have permission to edit this menu.');
    }
    async accessibleRestaurantIds(userId) {
        const [owned, staff] = await Promise.all([
            this.prisma.restaurant.findMany({ where: { ownerId: userId }, select: { id: true } }),
            this.prisma.staffMember.findMany({ where: { userId, isActive: true } }),
        ]);
        const editable = staff.filter((s) => canEditSharedMenu(s.permissions, s.assignedBranches));
        return [...new Set([...owned.map((r) => r.id), ...editable.map((s) => s.restaurantId)])];
    }
    usedThisMonth(db, ownerId) {
        return db.aiImageTask.count({
            where: {
                ownerId,
                leaderId: null,
                createdAt: { gte: (0, router_service_1.utcMonthStart)(new Date()) },
                status: { notIn: ['FAILED', 'CANCELLED', 'SKIPPED'] },
            },
        });
    }
    async primaryProvider(config) {
        if (!config.enabled)
            return null;
        const snapshot = await this.router.snapshot(config);
        return config.priority.find((id) => snapshot.get(id)?.usable) ?? null;
    }
    async getOptions(userId, restaurantId) {
        const config = await this.configService.get();
        const restaurant = restaurantId ? await this.assertMenuAccess(userId, restaurantId) : null;
        const used = await this.usedThisMonth(this.prisma, restaurant?.ownerId || userId);
        return {
            enabled: Boolean(await this.primaryProvider(config)),
            maxPerRequest: config.maxPerRequest,
            monthlyLimit: config.monthlyPerOwner,
            remainingThisMonth: config.monthlyPerOwner === 0 ? null : Math.max(0, config.monthlyPerOwner - used),
            creditsPerImage: config.creditsPerImage,
            creditBalance: restaurant ? restaurant.creditBalance : 100,
        };
    }
    async describeDishes(restaurantId, productIds) {
        if (!this.visuals || productIds.length === 0)
            return new Map();
        const products = await this.prisma.product.findMany({
            where: { id: { in: productIds }, restaurantId, isDeleted: false },
            include: { category: { select: { name: true, translations: true } } },
        });
        const unique = new Map();
        for (const p of products)
            unique.set(dishKey(p.name, p.category?.name), p);
        return this.visuals.describe([...unique].map(([key, p]) => ({
            key,
            name: p.name,
            englishName: (0, task_types_1.englishOf)(p.translations).name,
            category: (0, task_types_1.englishOf)(p.category?.translations).name || p.category?.name,
            description: (0, task_types_1.englishOf)(p.translations).description || p.description || undefined,
        })));
    }
    async queue(userId, restaurantId, productIds, idempotencyKey) {
        const restaurant = await this.assertMenuAccess(userId, restaurantId);
        const config = await this.configService.get();
        const provider = await this.primaryProvider(config);
        const ownerId = restaurant.ownerId;
        if (idempotencyKey) {
            const existing = await this.prisma.aiImageJob.findUnique({
                where: { restaurantId_idempotencyKey: { restaurantId, idempotencyKey } },
            });
            if (existing)
                return existing.queueResult;
        }
        const visuals = provider ? await this.describeDishes(restaurantId, [...new Set(productIds)]) : new Map();
        const result = await this.prisma.$transaction(async (tx) => {
            await (0, db_util_1.advisoryLock)(tx, `ai-queue:${ownerId}`);
            if (idempotencyKey) {
                const existing = await tx.aiImageJob.findUnique({
                    where: { restaurantId_idempotencyKey: { restaurantId, idempotencyKey } },
                });
                if (existing)
                    return existing.queueResult;
            }
            return this.createJob(tx, config, provider, ownerId, restaurantId, [...new Set(productIds)], idempotencyKey, visuals);
        }, db_util_1.TX_OPTIONS);
        if (result.jobId)
            this.worker.kick();
        return result;
    }
    async createJob(tx, config, provider, ownerId, restaurantId, productIds, idempotencyKey, visuals = new Map()) {
        const products = await tx.product.findMany({
            where: { id: { in: productIds }, restaurantId, isDeleted: false },
            include: { category: { select: { name: true, translations: true } } },
        });
        const skipped = [];
        const skip = (list, reason) => skipped.push(...list.map((p) => ({ productId: p.id, name: p.name, reason })));
        if (!provider) {
            skip(products, UNAVAILABLE);
            return this.queueResult(null, 0, skipped);
        }
        const busy = new Set((await tx.aiImageTask.findMany({
            where: { activeKey: { in: products.map((p) => p.id) } },
            select: { activeKey: true },
        })).map((t) => t.activeKey));
        const groups = new Map();
        for (const product of products) {
            if (busy.has(product.id)) {
                skip([product], 'An AI photo is already pending');
                continue;
            }
            const key = dishKey(product.name, product.category?.name);
            groups.set(key, [...(groups.get(key) || []), product]);
        }
        let list = [...groups.values()];
        const limitTo = (max, reason) => {
            list.slice(max).forEach((group) => skip(group, reason));
            list = list.slice(0, max);
        };
        limitTo(config.maxPerRequest, `Limit of ${config.maxPerRequest} images per request`);
        if (config.monthlyPerOwner > 0) {
            const used = await this.usedThisMonth(tx, ownerId);
            limitTo(Math.max(0, config.monthlyPerOwner - used), 'Monthly image limit reached');
        }
        if (config.creditsPerImage > 0) {
            const restaurant = await tx.restaurant.findUnique({
                where: { id: restaurantId },
                select: { creditBalance: true },
            });
            const balance = Math.max(0, restaurant?.creditBalance ?? 0);
            limitTo(Math.floor(balance / config.creditsPerImage), 'Not enough credits');
        }
        if (list.length === 0)
            return this.queueResult(null, 0, skipped);
        const jobId = (0, crypto_1.randomUUID)();
        await tx.aiImageJob.create({
            data: { id: jobId, ownerId, restaurantId, idempotencyKey, creditsPerImage: config.creditsPerImage },
        });
        const deadlineAt = new Date(Date.now() + config.maxProcessingHours * 3600_000);
        let queued = 0;
        for (const group of list) {
            const leaderId = (0, crypto_1.randomUUID)();
            if (!(await this.credits.reserve(tx, restaurantId, leaderId, config.creditsPerImage))) {
                skip(group, 'Not enough credits');
                continue;
            }
            for (const [index, product] of group.entries()) {
                const isLeader = index === 0;
                await tx.aiImageTask.create({
                    data: {
                        id: isLeader ? leaderId : (0, crypto_1.randomUUID)(),
                        jobId,
                        ownerId,
                        restaurantId,
                        productId: product.id,
                        name: product.name,
                        previousImageUrl: product.imageUrl,
                        prompt: (0, task_types_1.buildDishPrompt)(group[0].name, group[0].category?.name, group[0].description || undefined, {
                            name: (0, task_types_1.englishOf)(group[0].translations).name,
                            description: (0, task_types_1.englishOf)(group[0].translations).description,
                            category: (0, task_types_1.englishOf)(group[0].category?.translations).name,
                        }, visuals.get(dishKey(group[0].name, group[0].category?.name))),
                        leaderId: isLeader ? null : leaderId,
                        status: isLeader ? 'QUEUED' : 'PENDING',
                        selectedProvider: provider,
                        activeKey: product.id,
                        deadlineAt,
                        creditsReserved: isLeader ? config.creditsPerImage : 0,
                        creditState: isLeader && config.creditsPerImage > 0 ? 'RESERVED' : 'NONE',
                    },
                });
                queued++;
            }
        }
        if (queued === 0) {
            await tx.aiImageJob.delete({ where: { id: jobId } });
            return this.queueResult(null, 0, skipped);
        }
        const result = this.queueResult(jobId, queued, skipped);
        await tx.aiImageJob.update({
            where: { id: jobId },
            data: { total: queued, queueResult: result },
        });
        return result;
    }
    queueResult(jobId, queued, skipped) {
        const reasons = [...new Set(skipped.map((s) => s.reason))].join('; ');
        const parts = [];
        if (queued > 0) {
            parts.push(`${queued} AI photo${queued === 1 ? '' : 's'} queued. They appear automatically; this can take up to 24 hours.`);
        }
        if (skipped.length > 0)
            parts.push(`${skipped.length} not queued: ${reasons}.`);
        return { jobId, queued, skipped, message: parts.join(' ') };
    }
    async list(userId, restaurantId) {
        let ids;
        if (restaurantId) {
            await this.assertMenuAccess(userId, restaurantId);
            ids = [restaurantId];
        }
        else {
            ids = await this.accessibleRestaurantIds(userId);
        }
        const jobs = await this.prisma.aiImageJob.findMany({
            where: {
                restaurantId: { in: ids },
                createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
            },
            include: { tasks: { select: { productId: true, status: true, previousImageUrl: true } } },
            orderBy: { createdAt: 'desc' },
            take: 50,
        });
        const restaurants = await this.prisma.restaurant.findMany({
            where: { id: { in: ids } },
            select: { id: true, name: true },
        });
        const names = new Map(restaurants.map((r) => [r.id, r.name]));
        const summaries = jobs.map((job) => {
            const active = job.tasks.filter((t) => task_types_1.ACTIVE_TASKS.includes(t.status));
            return {
                id: job.id,
                restaurantId: job.restaurantId,
                restaurantName: names.get(job.restaurantId) || '',
                status: job.status,
                total: job.total,
                pending: active.length,
                done: job.completed,
                failed: job.failed,
                skipped: job.skipped,
                error: job.failed > 0 ? 'Some photos could not be generated.' : null,
                unread: !task_types_1.ACTIVE_JOBS.includes(job.status) && !job.seenAt,
                createdAt: job.createdAt,
                completedAt: job.completedAt,
                pendingProductIds: active.map((t) => t.productId),
            };
        });
        const pendingProductIds = summaries.flatMap((s) => s.pendingProductIds);
        const lost = new Map();
        for (const job of [...jobs].reverse()) {
            for (const task of job.tasks) {
                if (task.status === 'FAILED' || task.status === 'CANCELLED') {
                    lost.set(task.productId, task.previousImageUrl);
                }
            }
        }
        pendingProductIds.forEach((id) => lost.delete(id));
        const products = await this.prisma.product.findMany({
            where: { id: { in: [...lost.keys()] }, isDeleted: false },
            select: { id: true, imageUrl: true },
        });
        return {
            jobs: summaries,
            pendingProductIds,
            retryableProductIds: products
                .filter((p) => (p.imageUrl || null) === (lost.get(p.id) || null))
                .map((p) => p.id),
            unread: summaries.filter((s) => s.unread).length,
        };
    }
    async markSeen(userId) {
        const ids = await this.accessibleRestaurantIds(userId);
        await this.prisma.aiImageJob.updateMany({
            where: { restaurantId: { in: ids }, seenAt: null, status: { notIn: task_types_1.ACTIVE_JOBS } },
            data: { seenAt: new Date() },
        });
        return { success: true };
    }
    async retry(userId, restaurantId) {
        const { retryableProductIds } = await this.list(userId, restaurantId);
        return this.queue(userId, restaurantId, retryableProductIds);
    }
    async cancel(userId, jobId) {
        const job = await this.prisma.aiImageJob.findUnique({ where: { id: jobId } });
        if (!job)
            throw new common_1.NotFoundException('Request not found.');
        await this.assertMenuAccess(userId, job.restaurantId);
        const leaders = await this.prisma.aiImageTask.findMany({
            where: { jobId, leaderId: null, status: { in: task_types_1.ACTIVE_TASKS } },
        });
        let cancelled = 0;
        for (const task of leaders) {
            if (await this.worker.finalize(task.id, 'CANCELLED', 'cancelled', 'Cancelled by the owner')) {
                cancelled++;
            }
        }
        return { success: true, cancelled };
    }
};
exports.AiImageJobService = AiImageJobService;
exports.AiImageJobService = AiImageJobService = __decorate([
    (0, common_1.Injectable)(),
    __param(5, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        ai_image_config_service_1.AiImageConfigService,
        image_credits_service_1.ImageCreditsService,
        router_service_1.ImageRouterService,
        worker_service_1.AiImageWorkerService,
        dish_visuals_service_1.DishVisualsService])
], AiImageJobService);
//# sourceMappingURL=ai-image-job.service.js.map