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
exports.OrdersGateway = exports.SOCKET_PATH = void 0;
const websockets_1 = require("@nestjs/websockets");
const socket_io_1 = require("socket.io");
const jwt_1 = require("@nestjs/jwt");
const common_1 = require("@nestjs/common");
const restaurant_access_service_1 = require("../common/access/restaurant-access.service");
const prisma_service_1 = require("../prisma/prisma.service");
const sessions_service_1 = require("../common/sessions/sessions.service");
const password_version_1 = require("../common/sessions/password-version");
exports.SOCKET_PATH = '/api/socket.io';
let OrdersGateway = class OrdersGateway {
    jwt;
    access;
    prisma;
    sessions;
    server;
    constructor(jwt, access, prisma, sessions) {
        this.jwt = jwt;
        this.access = access;
        this.prisma = prisma;
        this.sessions = sessions;
    }
    afterInit(server) {
        this.sessions?.attach(server);
    }
    handleConnection(client) {
        const raw = client.handshake?.auth?.token;
        const token = typeof raw === 'string' && raw.length < 4096 ? raw.replace(/^Bearer\s+/i, '') : '';
        if (!token)
            return;
        let payload = null;
        try {
            payload = this.jwt.verify(token);
        }
        catch {
            return;
        }
        const userId = payload?.sub;
        if (!userId)
            return;
        client.data.ready = this.checkUser(userId, payload?.pv)
            .then((ok) => {
            if (!ok)
                return;
            client.data.userId = userId;
            void client.join(sessions_service_1.SessionsService.userRoom(userId));
        })
            .catch(() => undefined);
    }
    async checkUser(userId, pv) {
        if (!this.prisma)
            return true;
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { isDeleted: true, passwordHash: true },
        });
        return Boolean(user && !user.isDeleted && (0, password_version_1.tokenMatchesPassword)(pv, user.passwordHash));
    }
    async userOf(client) {
        if (client.data?.ready)
            await client.data.ready;
        return client.data?.userId;
    }
    extractId(payload, key) {
        const value = typeof payload === 'string' ? payload : payload && typeof payload[key] === 'string' ? payload[key] : null;
        const id = value?.trim();
        return id && id.length <= 64 ? id : null;
    }
    handleJoinOrder(client, payload) {
        const orderId = this.extractId(payload, 'orderId');
        if (orderId) {
            void client.join(`order:${orderId}`);
        }
    }
    handleLeaveOrder(client, payload) {
        const orderId = this.extractId(payload, 'orderId');
        if (orderId) {
            void client.leave(`order:${orderId}`);
        }
    }
    async handleJoinRestaurant(client, payload) {
        const restaurantId = this.extractId(payload, 'restaurantId');
        const userId = await this.userOf(client);
        if (!restaurantId || !userId)
            return { ok: false };
        try {
            const access = await this.access.get(userId, restaurantId);
            if (access.branches === 'ALL') {
                await client.join(`restaurant:${restaurantId}`);
            }
            else {
                await client.join(access.branches.map((b) => `branch:${b}`));
                await client.join(`restaurant-staff:${restaurantId}`);
            }
            return { ok: true };
        }
        catch {
            return { ok: false };
        }
    }
    async handleLeaveRestaurant(client, payload) {
        const restaurantId = this.extractId(payload, 'restaurantId');
        if (restaurantId) {
            await client.leave(`restaurant:${restaurantId}`);
            await client.leave(`restaurant-staff:${restaurantId}`);
        }
    }
    async handleJoinBranch(client, payload) {
        const branchId = this.extractId(payload, 'branchId');
        const userId = await this.userOf(client);
        if (!branchId || !userId)
            return { ok: false };
        try {
            await this.access.assertBranch(userId, branchId, 'member');
            await client.join(`branch:${branchId}`);
            return { ok: true };
        }
        catch {
            return { ok: false };
        }
    }
    handleLeaveBranch(client, payload) {
        const branchId = this.extractId(payload, 'branchId');
        if (branchId) {
            void client.leave(`branch:${branchId}`);
        }
    }
    emitNotification(restaurantId, notification) {
        const rooms = [`restaurant:${restaurantId}`];
        rooms.push(notification.branchId ? `branch:${notification.branchId}` : `restaurant-staff:${restaurantId}`);
        this.server?.to(rooms).emit('notification:new', { restaurantId, ...notification });
    }
    emitAiImagesUpdated(restaurantId, summary) {
        this.server?.to([`restaurant:${restaurantId}`, `restaurant-staff:${restaurantId}`]).emit('ai-images:updated', { restaurantId, ...summary });
    }
    orderRooms(order, includeOrderRoom) {
        const rooms = [];
        if (includeOrderRoom && order.id)
            rooms.push(`order:${order.id}`);
        if (order.restaurantId)
            rooms.push(`restaurant:${order.restaurantId}`);
        if (order.branchId)
            rooms.push(`branch:${order.branchId}`);
        return rooms;
    }
    emitOrderCreated(order) {
        if (!this.server || !order)
            return;
        const rooms = this.orderRooms(order, false);
        if (rooms.length)
            this.server.to(rooms).emit('order:created', order);
    }
    emitOrderUpdated(order) {
        if (!this.server || !order)
            return;
        const rooms = this.orderRooms(order, true);
        if (rooms.length)
            this.server.to(rooms).emit('order:updated', order);
    }
};
exports.OrdersGateway = OrdersGateway;
__decorate([
    (0, websockets_1.WebSocketServer)(),
    __metadata("design:type", socket_io_1.Server)
], OrdersGateway.prototype, "server", void 0);
__decorate([
    (0, websockets_1.SubscribeMessage)('join:order'),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", void 0)
], OrdersGateway.prototype, "handleJoinOrder", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('leave:order'),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", void 0)
], OrdersGateway.prototype, "handleLeaveOrder", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('join:restaurant'),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], OrdersGateway.prototype, "handleJoinRestaurant", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('leave:restaurant'),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], OrdersGateway.prototype, "handleLeaveRestaurant", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('join:branch'),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], OrdersGateway.prototype, "handleJoinBranch", null);
__decorate([
    (0, websockets_1.SubscribeMessage)('leave:branch'),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", void 0)
], OrdersGateway.prototype, "handleLeaveBranch", null);
exports.OrdersGateway = OrdersGateway = __decorate([
    (0, websockets_1.WebSocketGateway)({
        path: exports.SOCKET_PATH,
        cors: {
            origin: true,
            credentials: true,
        },
        transports: ['websocket', 'polling'],
    }),
    __param(2, (0, common_1.Optional)()),
    __param(3, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [jwt_1.JwtService,
        restaurant_access_service_1.RestaurantAccessService,
        prisma_service_1.PrismaService,
        sessions_service_1.SessionsService])
], OrdersGateway);
//# sourceMappingURL=orders.gateway.js.map