import { PrismaService } from '../prisma/prisma.service';
import { RestaurantAccessService, RestaurantAccess } from '../common/access/restaurant-access.service';
export interface AnalyticsQueryDto {
    branchId?: string;
    period?: 'today' | '7d' | '30d' | 'all' | 'custom';
    startDate?: string;
    endDate?: string;
}
export declare function canSeeAnalytics(access: RestaurantAccess): boolean;
export declare class AnalyticsService {
    private readonly prisma;
    private readonly access;
    constructor(prisma: PrismaService, access: RestaurantAccessService);
    private resolveScope;
    getRestaurantAnalytics(restaurantId: string, userId: string, query: AnalyticsQueryDto): Promise<{
        restaurantId: string;
        restaurantName: string;
        currency: string;
        period: NonNullable<"all" | "7d" | "today" | "30d" | "custom" | undefined>;
        timeZone: string;
        range: {
            from: Date | null;
            to: Date | null;
        };
        summary: {
            totalGrossRevenue: number;
            totalTax: number;
            totalOrders: number;
            completedOrders: number;
            dineInOrders: number;
            takeawayOrders: number;
            cashOrdersCount: number;
            cashCollected: number;
            onlineOrdersCount: number;
            onlineCollected: number;
            averageOrderValue: number;
            averagePrepTimeMinutes: number;
            pendingOrders: number;
            cancelledOrders: number;
        };
        hourlyPeak: {
            hour: number;
            label: string;
            orderCount: number;
            revenue: number;
        }[];
        topDishes: {
            name: string;
            quantity: number;
            revenue: number;
        }[];
        timeline: {
            revenue: number;
            date: string;
            count: number;
        }[];
        recentOrders: {
            id: string;
            orderNumber: number;
            customerName: string;
            customerPhone: string;
            orderType: import("@prisma/client").$Enums.OrderType;
            tableNumber: string | null;
            status: import("@prisma/client").$Enums.OrderStatus;
            paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
            paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
            totalAmount: number;
            createdAt: Date;
            branchName: string;
        }[];
    }>;
    listOrders(restaurantId: string, userId: string, query: AnalyticsQueryDto & {
        page?: number;
        pageSize?: number;
    }): Promise<{
        total: number;
        page: number;
        pageSize: number;
        orders: {
            id: string;
            orderNumber: number;
            customerName: string;
            customerPhone: string;
            orderType: import("@prisma/client").$Enums.OrderType;
            tableNumber: string | null;
            status: import("@prisma/client").$Enums.OrderStatus;
            paymentMethod: import("@prisma/client").$Enums.PaymentMethod;
            paymentStatus: import("@prisma/client").$Enums.PaymentStatus;
            totalAmount: number;
            createdAt: Date;
            branchName: string;
        }[];
    }>;
    private localBuckets;
}
