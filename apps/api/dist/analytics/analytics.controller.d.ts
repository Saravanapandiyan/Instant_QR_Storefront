import { AnalyticsService } from './analytics.service';
export declare class AnalyticsController {
    private readonly analyticsService;
    constructor(analyticsService: AnalyticsService);
    getRestaurantAnalytics(restaurantId: string, user: any, branchId?: string, period?: 'today' | '7d' | '30d' | 'all' | 'custom', startDate?: string, endDate?: string): Promise<{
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
    listOrders(restaurantId: string, user: any, branchId?: string, period?: 'today' | '7d' | '30d' | 'all' | 'custom', startDate?: string, endDate?: string, page?: string, pageSize?: string): Promise<{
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
}
