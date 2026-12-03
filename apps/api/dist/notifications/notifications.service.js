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
var NotificationsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationsService = exports.LOW_CREDITS = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../prisma/prisma.service");
const orders_gateway_1 = require("../orders/orders.gateway");
const push_service_1 = require("../push/push.service");
const WAITING_AFTER_MS = 3 * 60 * 1000;
const WAITING_UP_TO_MS = 2 * 60 * 60 * 1000;
const SWEEP_MS = 60 * 1000;
exports.LOW_CREDITS = 20;
let NotificationsService = NotificationsService_1 = class NotificationsService {
    prisma;
    gateway;
    push;
    logger = new common_1.Logger(NotificationsService_1.name);
    timer = null;
    constructor(prisma, gateway, push) {
        this.prisma = prisma;
        this.gateway = gateway;
        this.push = push;
    }
    onModuleInit() {
        if (process.env.NODE_ENV === 'test')
            return;
        this.timer = setInterval(() => void this.remindWaitingOrders().catch(() => undefined), SWEEP_MS);
        this.timer.unref?.();
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
    }
    async create(input) {
        const notification = await this.prisma.notification.create({
            data: {
                restaurantId: input.restaurantId,
                branchId: input.branchId || null,
                type: input.type,
                audience: input.audience,
                title: input.title.slice(0, 200),
                body: input.body.slice(0, 500),
                link: input.link,
            },
        });
        this.gateway.emitNotification(input.restaurantId, {
            id: notification.id,
            type: notification.type,
            audience: notification.audience,
            branchId: notification.branchId,
        });
        if (input.push && this.push?.enabled) {
            const userIds = await this.recipients(input.restaurantId, input.audience, input.branchId);
            await this.push
                .notifyUsers(userIds, { title: input.title, body: input.body, link: `/owner${input.link}`, tag: `${input.type}-${notification.id}` })
                .catch(() => undefined);
        }
        return notification;
    }
    async creditsChanged(restaurantId, before, after) {
        if (before > 0 && after <= 0) {
            await this.create({
                restaurantId,
                type: 'CREDITS_EXHAUSTED',
                audience: 'billing',
                title: 'Credits used up',
                body: 'New orders now use backup orders. Top up to keep taking orders.',
                link: '/billing',
                push: true,
            });
        }
        else if (before >= exports.LOW_CREDITS && after < exports.LOW_CREDITS) {
            await this.create({
                restaurantId,
                type: 'CREDITS_LOW',
                audience: 'billing',
                title: 'Credits running low',
                body: `${after} credits left. Top up so orders are not interrupted.`,
                link: '/billing',
                push: true,
            });
        }
    }
    async aiPhotosFinished(restaurantId, done, failed) {
        if (done > 0) {
            await this.create({
                restaurantId,
                type: 'AI_PHOTOS_DONE',
                audience: 'menu',
                title: `${done} AI dish ${done === 1 ? 'photo' : 'photos'} ready`,
                body: failed > 0 ? `Added to your menu. ${failed} could not be made.` : 'Added to your menu.',
                link: '/menu',
                push: true,
            });
        }
        else if (failed > 0) {
            await this.create({
                restaurantId,
                type: 'AI_PHOTOS_FAILED',
                audience: 'menu',
                title: `${failed} AI dish ${failed === 1 ? 'photo' : 'photos'} could not be made`,
                body: 'Any credits were returned. You can try again from the Menu page.',
                link: '/menu',
            });
        }
    }
    async remindWaitingOrders() {
        const now = Date.now();
        const waiting = await this.prisma.order.findMany({
            where: {
                status: client_1.OrderStatus.PENDING,
                waitingNotifiedAt: null,
                createdAt: { lt: new Date(now - WAITING_AFTER_MS), gt: new Date(now - WAITING_UP_TO_MS) },
            },
            select: { id: true, orderNumber: true, restaurantId: true, branchId: true, tableNumber: true, customerName: true },
            take: 50,
        });
        for (const order of waiting) {
            const claimed = await this.prisma.order.updateMany({
                where: { id: order.id, waitingNotifiedAt: null },
                data: { waitingNotifiedAt: new Date() },
            });
            if (claimed.count !== 1)
                continue;
            const where = [order.tableNumber, order.customerName].filter(Boolean).join(' · ');
            await this.create({
                restaurantId: order.restaurantId,
                branchId: order.branchId,
                type: 'ORDER_WAITING',
                audience: 'orders',
                title: `Order #${order.orderNumber} is still waiting`,
                body: `${where ? `${where} · ` : ''}Not accepted for over 3 minutes.`,
                link: '/orders',
                push: true,
            });
        }
    }
    async list(userId, restaurantId, limit = 30) {
        const access = await this.access(userId, restaurantId);
        const [items, seen] = await Promise.all([
            this.prisma.notification.findMany({
                where: { restaurantId, audience: { in: access.audiences }, ...this.branchFilter(access.branches) },
                orderBy: { createdAt: 'desc' },
                take: Math.min(Math.max(limit, 1), 50),
            }),
            this.prisma.notificationSeen.findUnique({ where: { userId_restaurantId: { userId, restaurantId } } }),
        ]);
        const seenAt = seen?.seenAt?.getTime() ?? 0;
        return {
            items: items.map((n) => ({ ...n, unread: n.createdAt.getTime() > seenAt })),
            unread: items.filter((n) => n.createdAt.getTime() > seenAt).length,
        };
    }
    async markSeen(userId, restaurantId) {
        await this.access(userId, restaurantId);
        await this.prisma.notificationSeen.upsert({
            where: { userId_restaurantId: { userId, restaurantId } },
            create: { userId, restaurantId, seenAt: new Date() },
            update: { seenAt: new Date() },
        });
        return { unread: 0 };
    }
    async access(userId, restaurantId) {
        const restaurant = await this.prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
        if (!restaurant)
            throw new common_1.ForbiddenException('Restaurant not found.');
        if (restaurant.ownerId === userId) {
            return { audiences: ['orders', 'billing', 'menu'], branches: null };
        }
        const staff = await this.prisma.staffMember.findUnique({
            where: { restaurantId_userId: { restaurantId, userId } },
            select: { isActive: true, permissions: true, assignedBranches: true },
        });
        if (!staff?.isActive)
            throw new common_1.ForbiddenException('You do not have access to this restaurant.');
        const audiences = this.audiencesFor(staff.permissions);
        const branches = Array.isArray(staff.assignedBranches) ? staff.assignedBranches : [];
        return { audiences, branches: branches.length === 0 || branches.includes('ALL') ? null : branches };
    }
    audiencesFor(perms) {
        const list = [];
        if (perms?.pages?.orders || perms?.orders?.accept)
            list.push('orders');
        if (perms?.pages?.billing)
            list.push('billing');
        if (perms?.pages?.menu || perms?.menu?.edit)
            list.push('menu');
        return list;
    }
    branchFilter(branches) {
        return branches ? { OR: [{ branchId: null }, { branchId: { in: branches } }] } : {};
    }
    async recipients(restaurantId, audience, branchId) {
        const [restaurant, staff] = await Promise.all([
            this.prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } }),
            this.prisma.staffMember.findMany({
                where: { restaurantId, isActive: true },
                select: { userId: true, permissions: true, assignedBranches: true },
            }),
        ]);
        const ids = new Set();
        if (restaurant?.ownerId)
            ids.add(restaurant.ownerId);
        for (const s of staff) {
            if (!this.audiencesFor(s.permissions).includes(audience))
                continue;
            const branches = Array.isArray(s.assignedBranches) ? s.assignedBranches : [];
            if (branchId && branches.length && !branches.includes('ALL') && !branches.includes(branchId))
                continue;
            ids.add(s.userId);
        }
        return [...ids];
    }
};
exports.NotificationsService = NotificationsService;
exports.NotificationsService = NotificationsService = NotificationsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        orders_gateway_1.OrdersGateway,
        push_service_1.PushService])
], NotificationsService);
//# sourceMappingURL=notifications.service.js.map