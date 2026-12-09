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
exports.AnalyticsService = void 0;
exports.canSeeAnalytics = canSeeAnalytics;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const client_1 = require("@prisma/client");
const restaurant_access_service_1 = require("../common/access/restaurant-access.service");
const business_time_1 = require("./business-time");
const NOT_SALES = [client_1.OrderStatus.PENDING, client_1.OrderStatus.CANCELLED];
const RECENT_ORDERS_LIMIT = 20;
const TOP_DISHES_LIMIT = 10;
const ORDER_LIST_MAX_PAGE_SIZE = 500;
const round2 = (n) => Math.round(n * 100) / 100;
function canSeeAnalytics(access) {
    if (access.isOwner || access.isSuperAdmin)
        return true;
    const perms = access.permissions || {};
    return perms?.pages?.analytics === true || Boolean(perms?.overview?.viewFinancials);
}
let AnalyticsService = class AnalyticsService {
    prisma;
    access;
    constructor(prisma, access) {
        this.prisma = prisma;
        this.access = access;
    }
    async resolveScope(restaurantId, userId, query) {
        const access = await this.access.get(userId, restaurantId);
        if (!canSeeAnalytics(access)) {
            throw new common_1.ForbiddenException('You do not have permission to see analytics');
        }
        const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
            where: { id: restaurantId },
            select: { id: true, name: true, defaultCurrency: true },
        });
        let branchIds = null;
        if (query.branchId && query.branchId !== 'ALL') {
            if (!this.access.allowsBranch(access, query.branchId)) {
                throw new common_1.ForbiddenException('You do not have access to this outlet');
            }
            branchIds = [query.branchId];
        }
        else if (access.branches !== 'ALL') {
            branchIds = access.branches;
        }
        const tz = (0, business_time_1.businessTimeZone)();
        const now = new Date();
        const hasDates = Boolean(query.startDate || query.endDate);
        const period = query.period || (hasDates ? 'custom' : 'today');
        let from;
        let to;
        if (period === 'today') {
            from = (0, business_time_1.startOfLocalDay)((0, business_time_1.localDateString)(now, tz), tz) ?? undefined;
        }
        else if (period === '7d') {
            from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        }
        else if (period === '30d') {
            from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        }
        else if (period === 'custom') {
            if (query.startDate) {
                const start = (0, business_time_1.isPlainDate)(query.startDate) ? (0, business_time_1.startOfLocalDay)(query.startDate, tz) : new Date(query.startDate);
                if (start && !Number.isNaN(start.getTime()))
                    from = start;
            }
            if (query.endDate) {
                const end = (0, business_time_1.isPlainDate)(query.endDate)
                    ? (0, business_time_1.endOfLocalDayExclusive)(query.endDate, tz)
                    : new Date(new Date(query.endDate).getTime() + 1);
                if (end && !Number.isNaN(end.getTime()))
                    to = end;
            }
        }
        const scope = {
            restaurantId,
            ...(branchIds ? { branchId: { in: branchIds } } : {}),
            ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } } : {}),
        };
        return { restaurant, branchIds, from, to, tz, period, scope };
    }
    async getRestaurantAnalytics(restaurantId, userId, query) {
        const { restaurant, branchIds, from, to, tz, period, scope } = await this.resolveScope(restaurantId, userId, query);
        const sales = { ...scope, status: { notIn: NOT_SALES } };
        const [groups, statusCounts, dishes, buckets, recent] = await Promise.all([
            this.prisma.order.groupBy({
                by: ['status', 'orderType', 'paymentMethod', 'paymentStatus'],
                where: sales,
                _count: { _all: true, prepTimeMinutes: true },
                _sum: { totalAmount: true, tax: true, prepTimeMinutes: true },
            }),
            this.prisma.order.groupBy({
                by: ['status'],
                where: { ...scope, status: { in: NOT_SALES } },
                _count: { _all: true },
            }),
            this.prisma.orderItem.groupBy({
                by: ['productName'],
                where: { order: sales },
                _sum: { quantity: true, totalPrice: true },
                orderBy: { _sum: { quantity: 'desc' } },
                take: TOP_DISHES_LIMIT,
            }),
            this.localBuckets(restaurantId, branchIds, from, to, tz),
            this.prisma.order.findMany({
                where: scope,
                orderBy: { createdAt: 'desc' },
                take: RECENT_ORDERS_LIMIT,
                select: {
                    id: true,
                    orderNumber: true,
                    customerName: true,
                    customerPhone: true,
                    orderType: true,
                    tableNumber: true,
                    status: true,
                    paymentMethod: true,
                    paymentStatus: true,
                    totalAmount: true,
                    createdAt: true,
                    branch: { select: { name: true } },
                },
            }),
        ]);
        let totalGrossRevenue = 0;
        let totalTax = 0;
        let totalOrders = 0;
        let completedOrders = 0;
        let dineInOrders = 0;
        let takeawayOrders = 0;
        let cashOrdersCount = 0;
        let cashCollected = 0;
        let onlineOrdersCount = 0;
        let onlineCollected = 0;
        let prepSum = 0;
        let prepCount = 0;
        for (const g of groups) {
            const count = g._count._all;
            const amount = Number(g._sum.totalAmount ?? 0);
            totalOrders += count;
            totalGrossRevenue += amount;
            totalTax += Number(g._sum.tax ?? 0);
            if (g.status === client_1.OrderStatus.COMPLETED)
                completedOrders += count;
            if (g.orderType === client_1.OrderType.DINE_IN)
                dineInOrders += count;
            else
                takeawayOrders += count;
            const isCash = g.paymentMethod === client_1.PaymentMethod.CASH || g.paymentMethod === 'CASH_ON_COUNTER';
            const paid = g.paymentStatus === client_1.PaymentStatus.PAID;
            if (isCash) {
                cashOrdersCount += count;
                if (paid)
                    cashCollected += amount;
            }
            else {
                onlineOrdersCount += count;
                if (paid)
                    onlineCollected += amount;
            }
            prepSum += Number(g._sum.prepTimeMinutes ?? 0);
            prepCount += g._count.prepTimeMinutes;
        }
        const hourly = Array.from({ length: 24 }, () => ({ count: 0, revenue: 0 }));
        const daily = new Map();
        for (const b of buckets) {
            const h = Number(b.hour);
            if (hourly[h]) {
                hourly[h].count += Number(b.count);
                hourly[h].revenue += Number(b.revenue);
            }
            const day = daily.get(b.day) || { date: b.day, count: 0, revenue: 0 };
            day.count += Number(b.count);
            day.revenue += Number(b.revenue);
            daily.set(b.day, day);
        }
        const hourlyPeak = hourly.map((data, h) => {
            const suffix = h >= 12 ? 'PM' : 'AM';
            const displayHour = h === 0 ? 12 : h > 12 ? h - 12 : h;
            return { hour: h, label: `${displayHour} ${suffix}`, orderCount: data.count, revenue: round2(data.revenue) };
        });
        const countOf = (s) => statusCounts.find((c) => c.status === s)?._count._all ?? 0;
        return {
            restaurantId,
            restaurantName: restaurant.name,
            currency: restaurant.defaultCurrency || 'INR',
            period,
            timeZone: tz,
            range: { from: from ?? null, to: to ?? null },
            summary: {
                totalGrossRevenue: round2(totalGrossRevenue),
                totalTax: round2(totalTax),
                totalOrders,
                completedOrders,
                dineInOrders,
                takeawayOrders,
                cashOrdersCount,
                cashCollected: round2(cashCollected),
                onlineOrdersCount,
                onlineCollected: round2(onlineCollected),
                averageOrderValue: totalOrders > 0 ? round2(totalGrossRevenue / totalOrders) : 0,
                averagePrepTimeMinutes: prepCount > 0 ? Math.round((prepSum / prepCount) * 10) / 10 : 15,
                pendingOrders: countOf(client_1.OrderStatus.PENDING),
                cancelledOrders: countOf(client_1.OrderStatus.CANCELLED),
            },
            hourlyPeak,
            topDishes: dishes.map((d) => ({
                name: d.productName || 'Dish',
                quantity: d._sum.quantity ?? 0,
                revenue: round2(Number(d._sum.totalPrice ?? 0)),
            })),
            timeline: [...daily.values()]
                .sort((a, b) => a.date.localeCompare(b.date))
                .map((d) => ({ ...d, revenue: round2(d.revenue) })),
            recentOrders: recent.map((o) => ({
                id: o.id,
                orderNumber: o.orderNumber,
                customerName: o.customerName,
                customerPhone: o.customerPhone,
                orderType: o.orderType,
                tableNumber: o.tableNumber,
                status: o.status,
                paymentMethod: o.paymentMethod,
                paymentStatus: o.paymentStatus,
                totalAmount: Number(o.totalAmount),
                createdAt: o.createdAt,
                branchName: o.branch?.name,
            })),
        };
    }
    async listOrders(restaurantId, userId, query) {
        const { scope } = await this.resolveScope(restaurantId, userId, query);
        const pageSize = Math.min(Math.max(Math.floor(Number(query.pageSize) || 50), 1), ORDER_LIST_MAX_PAGE_SIZE);
        const page = Math.max(Math.floor(Number(query.page) || 1), 1);
        const [total, rows] = await Promise.all([
            this.prisma.order.count({ where: scope }),
            this.prisma.order.findMany({
                where: scope,
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                skip: (page - 1) * pageSize,
                take: pageSize,
                select: {
                    id: true,
                    orderNumber: true,
                    customerName: true,
                    customerPhone: true,
                    orderType: true,
                    tableNumber: true,
                    status: true,
                    paymentMethod: true,
                    paymentStatus: true,
                    totalAmount: true,
                    createdAt: true,
                    branch: { select: { name: true } },
                },
            }),
        ]);
        return {
            total,
            page,
            pageSize,
            orders: rows.map((o) => ({
                id: o.id,
                orderNumber: o.orderNumber,
                customerName: o.customerName,
                customerPhone: o.customerPhone,
                orderType: o.orderType,
                tableNumber: o.tableNumber,
                status: o.status,
                paymentMethod: o.paymentMethod,
                paymentStatus: o.paymentStatus,
                totalAmount: Number(o.totalAmount),
                createdAt: o.createdAt,
                branchName: o.branch?.name,
            })),
        };
    }
    localBuckets(restaurantId, branchIds, from, to, tz) {
        const conditions = [
            client_1.Prisma.sql `"restaurantId" = ${restaurantId}`,
            client_1.Prisma.sql `"status"::text NOT IN ('PENDING', 'CANCELLED')`,
        ];
        if (branchIds)
            conditions.push(client_1.Prisma.sql `"branchId" = ANY(${branchIds}::text[])`);
        if (from)
            conditions.push(client_1.Prisma.sql `"createdAt" >= (${from.toISOString()}::timestamptz AT TIME ZONE 'UTC')`);
        if (to)
            conditions.push(client_1.Prisma.sql `"createdAt" < (${to.toISOString()}::timestamptz AT TIME ZONE 'UTC')`);
        return this.prisma.$queryRaw `
      SELECT to_char(l.local, 'YYYY-MM-DD') AS "day",
             EXTRACT(HOUR FROM l.local)::int AS "hour",
             COUNT(*)::int AS "count",
             COALESCE(SUM(l."totalAmount"), 0)::float8 AS "revenue"
      FROM (
        SELECT ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz} AS local, "totalAmount"
        FROM "orders"
        WHERE ${client_1.Prisma.join(conditions, ' AND ')}
      ) l
      GROUP BY 1, 2`;
    }
};
exports.AnalyticsService = AnalyticsService;
exports.AnalyticsService = AnalyticsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        restaurant_access_service_1.RestaurantAccessService])
], AnalyticsService);
//# sourceMappingURL=analytics.service.js.map