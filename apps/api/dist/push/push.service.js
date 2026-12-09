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
var PushService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PushService = void 0;
const common_1 = require("@nestjs/common");
const fs_1 = require("fs");
const app_1 = require("firebase-admin/app");
const messaging_1 = require("firebase-admin/messaging");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../prisma/prisma.service");
const APP_NAME = 'instadine-push';
const MAX_WATCHES_PER_ORDER = 5;
const DEAD_TOKEN_CODES = new Set([
    'messaging/registration-token-not-registered',
    'messaging/invalid-registration-token',
    'messaging/invalid-argument',
]);
let PushService = PushService_1 = class PushService {
    prisma;
    logger = new common_1.Logger(PushService_1.name);
    messaging = null;
    constructor(prisma) {
        this.prisma = prisma;
    }
    onModuleInit() {
        const path = process.env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim();
        if (!path) {
            this.logger.log('Push notifications are off (FIREBASE_SERVICE_ACCOUNT_PATH is not set).');
            return;
        }
        try {
            const account = JSON.parse((0, fs_1.readFileSync)(path, 'utf8'));
            const app = (0, app_1.getApps)().find((a) => a.name === APP_NAME) || (0, app_1.initializeApp)({ credential: (0, app_1.cert)(account) }, APP_NAME);
            this.messaging = (0, messaging_1.getMessaging)(app);
            this.logger.log(`Push notifications are on (Firebase project ${account.project_id}).`);
        }
        catch {
            this.logger.error('Push notifications are off: the Firebase service account file could not be read.');
        }
    }
    get enabled() {
        return Boolean(this.messaging);
    }
    async registerStaffDevice(userId, token, userAgent) {
        const clean = this.cleanToken(token);
        await this.prisma.pushDevice.upsert({
            where: { token: clean },
            create: { userId, token: clean, userAgent: userAgent?.slice(0, 300) },
            update: { userId, userAgent: userAgent?.slice(0, 300), lastSeenAt: new Date() },
        });
        return { enabled: this.enabled };
    }
    async removeStaffDevice(userId, token) {
        await this.prisma.pushDevice.deleteMany({ where: { userId, token: this.cleanToken(token) } });
        return { removed: true };
    }
    async removeDeviceByToken(token) {
        await this.prisma.pushDevice.deleteMany({ where: { token: this.cleanToken(token) } });
        return { removed: true };
    }
    async watchOrder(orderId, token, link) {
        const clean = this.cleanToken(token);
        const order = await this.prisma.order.findUnique({ where: { id: orderId }, select: { id: true, status: true } });
        if (!order)
            throw new common_1.NotFoundException('Order not found.');
        if (order.status === client_1.OrderStatus.COMPLETED || order.status === client_1.OrderStatus.CANCELLED) {
            return { watching: false, message: 'This order is already finished.' };
        }
        const existing = await this.prisma.orderPushWatch.count({ where: { orderId } });
        if (existing >= MAX_WATCHES_PER_ORDER) {
            throw new common_1.BadRequestException('Too many devices are already waiting for this order.');
        }
        const safeLink = this.safeLink(link);
        await this.prisma.orderPushWatch.upsert({
            where: { orderId_token: { orderId, token: clean } },
            create: { orderId, token: clean, link: safeLink },
            update: { link: safeLink },
        });
        return { watching: true, enabled: this.enabled };
    }
    async notifyNewOrder(order) {
        if (!this.messaging)
            return;
        const userIds = await this.recipients(order, (perms) => Boolean(perms?.pages?.orders || perms?.orders?.accept));
        const where = [order.tableNumber, order.restaurant?.name, order.branch?.name].filter(Boolean).join(' · ');
        const count = Array.isArray(order.items) ? order.items.length : 0;
        await this.sendToUsers(userIds, {
            title: `New order #${order.orderNumber}`,
            body: [where, count ? `${count} item${count === 1 ? '' : 's'}` : null, 'Tap to open Live Orders'].filter(Boolean).join(' · '),
            link: '/owner/orders',
            restaurantId: order.restaurantId,
            tag: `order-${order.id}`,
            audience: 'staff',
        });
    }
    async notifyKitchen(order) {
        if (!this.messaging)
            return;
        const userIds = await this.recipients(order, (perms) => Boolean(perms?.pages?.kds) && !perms?.pages?.orders, false);
        await this.sendToUsers(userIds, {
            title: `Cook order #${order.orderNumber}`,
            body: [order.tableNumber, order.branch?.name, 'Tap to open the kitchen screen'].filter(Boolean).join(' · '),
            link: '/owner/kds',
            restaurantId: order.restaurantId,
            tag: `kitchen-${order.id}`,
            audience: 'staff',
        });
    }
    async notifyCustomer(order) {
        if (!this.messaging)
            return;
        const status = order.status;
        if (status !== client_1.OrderStatus.READY && status !== client_1.OrderStatus.CANCELLED) {
            if (status === client_1.OrderStatus.COMPLETED)
                await this.prisma.orderPushWatch.deleteMany({ where: { orderId: order.id } });
            return;
        }
        const watches = await this.prisma.orderPushWatch.findMany({ where: { orderId: order.id } });
        if (!watches.length)
            return;
        const ready = status === client_1.OrderStatus.READY;
        const n = order.orderNumber;
        const restaurantName = order.restaurant?.name?.trim();
        const payload = (link) => ({
            title: restaurantName || (ready ? `Your order #${n} is ready` : `Order #${n} was cancelled`),
            body: ready
                ? `Your order #${n} is ready. ${order.orderType === 'DINE_IN' ? 'It is on its way to your table.' : 'Please collect it at the counter.'}`
                : `Order #${n} was cancelled. ${order.cancelReason || 'Please speak to the restaurant staff.'}`,
            link: link || '/',
            tag: `order-${order.id}`,
            audience: 'customer',
            icon: this.safeIcon(order.restaurant?.logoUrl),
        });
        const dead = [];
        for (const w of watches) {
            dead.push(...(await this.send([w.token], payload(w.link))));
        }
        if (dead.length)
            await this.prisma.orderPushWatch.deleteMany({ where: { orderId: order.id, token: { in: dead } } });
        if (!ready)
            await this.prisma.orderPushWatch.deleteMany({ where: { orderId: order.id } });
    }
    async recipients(order, wants, includeOwner = true) {
        const [restaurant, staff] = await Promise.all([
            this.prisma.restaurant.findUnique({ where: { id: order.restaurantId }, select: { ownerId: true } }),
            this.prisma.staffMember.findMany({
                where: { restaurantId: order.restaurantId, isActive: true },
                select: { userId: true, permissions: true, assignedBranches: true },
            }),
        ]);
        const ids = new Set();
        if (includeOwner && restaurant?.ownerId)
            ids.add(restaurant.ownerId);
        for (const s of staff) {
            const branches = Array.isArray(s.assignedBranches) ? s.assignedBranches : [];
            const atThisOutlet = branches.length === 0 || branches.includes('ALL') || branches.includes(order.branchId);
            if (atThisOutlet && wants(s.permissions))
                ids.add(s.userId);
        }
        return [...ids];
    }
    async notifyUsers(userIds, payload) {
        if (!this.messaging)
            return;
        await this.sendToUsers(userIds, { ...payload, audience: 'staff' });
    }
    async sendToUsers(userIds, payload) {
        if (!userIds.length)
            return;
        const devices = await this.prisma.pushDevice.findMany({ where: { userId: { in: userIds } }, select: { token: true } });
        const dead = await this.send(devices.map((d) => d.token), payload);
        if (dead.length)
            await this.prisma.pushDevice.deleteMany({ where: { token: { in: dead } } });
    }
    async send(tokens, payload) {
        if (!this.messaging || !tokens.length)
            return [];
        const dead = [];
        for (let i = 0; i < tokens.length; i += 500) {
            const batch = tokens.slice(i, i + 500);
            try {
                const res = await this.messaging.sendEachForMulticast({
                    tokens: batch,
                    data: Object.fromEntries(Object.entries(payload).filter(([, v]) => typeof v === 'string' && v !== '')),
                    webpush: { headers: { Urgency: 'high', TTL: '3600' } },
                });
                res.responses.forEach((r, idx) => {
                    if (!r.success && r.error && DEAD_TOKEN_CODES.has(r.error.code))
                        dead.push(batch[idx]);
                });
                if (res.failureCount > dead.length) {
                    this.logger.warn(`Push: ${res.failureCount - dead.length} of ${batch.length} messages could not be delivered.`);
                }
            }
            catch (err) {
                this.logger.warn(`Push: sending failed (${err?.code || 'unknown error'}).`);
            }
        }
        return dead;
    }
    cleanToken(token) {
        const clean = String(token || '').trim();
        if (clean.length < 20 || clean.length > 4096 || /\s/.test(clean)) {
            throw new common_1.BadRequestException('Invalid notification token.');
        }
        return clean;
    }
    safeIcon(url) {
        const clean = String(url || '').trim();
        if (!clean || clean.length > 1000)
            return undefined;
        if (clean.startsWith('/') && !clean.startsWith('//'))
            return clean;
        return /^https:\/\//i.test(clean) ? clean : undefined;
    }
    safeLink(link) {
        if (!link)
            return null;
        const clean = String(link).trim().slice(0, 500);
        return clean.startsWith('/') && !clean.startsWith('//') && !clean.includes('\\') ? clean : null;
    }
};
exports.PushService = PushService;
exports.PushService = PushService = PushService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], PushService);
//# sourceMappingURL=push.service.js.map