import { Injectable, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { OrderStatus, OrderType, PaymentMethod, PaymentStatus, Prisma } from '@prisma/client';
import { RestaurantAccessService, RestaurantAccess } from '../common/access/restaurant-access.service';
import {
  businessTimeZone,
  endOfLocalDayExclusive,
  isPlainDate,
  localDateString,
  startOfLocalDay,
} from './business-time';

export interface AnalyticsQueryDto {
  branchId?: string;
  period?: 'today' | '7d' | '30d' | 'all' | 'custom';
  startDate?: string;
  endDate?: string;
}

/** Orders that count as sales: accepted and not cancelled */
const NOT_SALES: OrderStatus[] = [OrderStatus.PENDING, OrderStatus.CANCELLED];
const RECENT_ORDERS_LIMIT = 20;
const TOP_DISHES_LIMIT = 10;
const ORDER_LIST_MAX_PAGE_SIZE = 500;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Owner / super admin, or staff with the Analytics page or financial figures on the overview */
export function canSeeAnalytics(access: RestaurantAccess): boolean {
  if (access.isOwner || access.isSuperAdmin) return true;
  const perms = access.permissions || {};
  return perms?.pages?.analytics === true || Boolean(perms?.overview?.viewFinancials);
}

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: RestaurantAccessService,
  ) {}

  /** Who may see what: the order filter (restaurant, allowed outlets, date range) for a request */
  private async resolveScope(restaurantId: string, userId: string, query: AnalyticsQueryDto) {
    const access = await this.access.get(userId, restaurantId);
    if (!canSeeAnalytics(access)) {
      throw new ForbiddenException('You do not have permission to see analytics');
    }
    const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { id: true, name: true, defaultCurrency: true },
    });

    // Outlets: one asked-for outlet (must be one of the staff member's), or all of theirs
    let branchIds: string[] | null = null;
    if (query.branchId && query.branchId !== 'ALL') {
      if (!this.access.allowsBranch(access, query.branchId)) {
        throw new ForbiddenException('You do not have access to this outlet');
      }
      branchIds = [query.branchId];
    } else if (access.branches !== 'ALL') {
      branchIds = access.branches;
    }

    // Date range, in the business time zone
    const tz = businessTimeZone();
    const now = new Date();
    const hasDates = Boolean(query.startDate || query.endDate);
    const period: NonNullable<AnalyticsQueryDto['period']> =
      query.period || (hasDates ? 'custom' : 'today');
    let from: Date | undefined;
    let to: Date | undefined; // exclusive
    if (period === 'today') {
      from = startOfLocalDay(localDateString(now, tz), tz) ?? undefined;
    } else if (period === '7d') {
      from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (period === '30d') {
      from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    } else if (period === 'custom') {
      if (query.startDate) {
        const start = isPlainDate(query.startDate) ? startOfLocalDay(query.startDate, tz) : new Date(query.startDate);
        if (start && !Number.isNaN(start.getTime())) from = start;
      }
      if (query.endDate) {
        const end = isPlainDate(query.endDate)
          ? endOfLocalDayExclusive(query.endDate, tz)
          : new Date(new Date(query.endDate).getTime() + 1);
        if (end && !Number.isNaN(end.getTime())) to = end;
      }
    }

    const scope: Prisma.OrderWhereInput = {
      restaurantId,
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
      ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } } : {}),
    };
    return { restaurant, branchIds, from, to, tz, period, scope };
  }

  async getRestaurantAnalytics(restaurantId: string, userId: string, query: AnalyticsQueryDto) {
    const { restaurant, branchIds, from, to, tz, period, scope } = await this.resolveScope(restaurantId, userId, query);
    const sales: Prisma.OrderWhereInput = { ...scope, status: { notIn: NOT_SALES } };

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
      if (g.status === OrderStatus.COMPLETED) completedOrders += count;
      if (g.orderType === OrderType.DINE_IN) dineInOrders += count;
      else takeawayOrders += count;
      const isCash = g.paymentMethod === PaymentMethod.CASH || (g.paymentMethod as string) === 'CASH_ON_COUNTER';
      const paid = g.paymentStatus === PaymentStatus.PAID;
      if (isCash) {
        cashOrdersCount += count;
        if (paid) cashCollected += amount;
      } else {
        onlineOrdersCount += count;
        if (paid) onlineCollected += amount;
      }
      prepSum += Number(g._sum.prepTimeMinutes ?? 0);
      prepCount += g._count.prepTimeMinutes;
    }

    const hourly = Array.from({ length: 24 }, () => ({ count: 0, revenue: 0 }));
    const daily = new Map<string, { date: string; count: number; revenue: number }>();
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

    const countOf = (s: OrderStatus) => statusCounts.find((c) => c.status === s)?._count._all ?? 0;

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
        pendingOrders: countOf(OrderStatus.PENDING),
        cancelledOrders: countOf(OrderStatus.CANCELLED),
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

  /**
   * Every order in the period (same filter as the analytics), newest first, one page at a time.
   * Used by the report export and the order ledger, which used to see only the latest 20.
   */
  async listOrders(
    restaurantId: string,
    userId: string,
    query: AnalyticsQueryDto & { page?: number; pageSize?: number },
  ) {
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

  /** Sales per local day and hour, grouped in the database (createdAt is stored in UTC) */
  private localBuckets(
    restaurantId: string,
    branchIds: string[] | null,
    from: Date | undefined,
    to: Date | undefined,
    tz: string,
  ) {
    const conditions: Prisma.Sql[] = [
      Prisma.sql`"restaurantId" = ${restaurantId}`,
      Prisma.sql`"status"::text NOT IN ('PENDING', 'CANCELLED')`,
    ];
    if (branchIds) conditions.push(Prisma.sql`"branchId" = ANY(${branchIds}::text[])`);
    if (from) conditions.push(Prisma.sql`"createdAt" >= (${from.toISOString()}::timestamptz AT TIME ZONE 'UTC')`);
    if (to) conditions.push(Prisma.sql`"createdAt" < (${to.toISOString()}::timestamptz AT TIME ZONE 'UTC')`);

    return this.prisma.$queryRaw<{ day: string; hour: number; count: number; revenue: number }[]>`
      SELECT to_char(l.local, 'YYYY-MM-DD') AS "day",
             EXTRACT(HOUR FROM l.local)::int AS "hour",
             COUNT(*)::int AS "count",
             COALESCE(SUM(l."totalAmount"), 0)::float8 AS "revenue"
      FROM (
        SELECT ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz} AS local, "totalAmount"
        FROM "orders"
        WHERE ${Prisma.join(conditions, ' AND ')}
      ) l
      GROUP BY 1, 2`;
  }
}
