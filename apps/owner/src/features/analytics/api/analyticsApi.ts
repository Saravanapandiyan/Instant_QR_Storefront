import { apiClient } from '../../../lib/api-client';

export interface AnalyticsSummary {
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
}

export interface HourlyPeakData {
  hour: number;
  label: string;
  orderCount: number;
  revenue: number;
}

export interface TopDishData {
  name: string;
  quantity: number;
  revenue: number;
}

export interface TimelineData {
  date: string;
  count: number;
  revenue: number;
}

export interface RecentOrderSummary {
  id: string;
  orderNumber: number;
  customerName?: string | null;
  customerPhone?: string | null;
  orderType: string;
  tableNumber?: string | null;
  status: string;
  totalAmount: number;
  createdAt: string;
  branchName?: string;
}

export interface AnalyticsResponse {
  restaurantId: string;
  restaurantName: string;
  currency: string;
  period: string;
  summary: AnalyticsSummary;
  hourlyPeak: HourlyPeakData[];
  topDishes: TopDishData[];
  timeline: TimelineData[];
  recentOrders: RecentOrderSummary[];
}

export interface OrderListPage {
  total: number;
  page: number;
  pageSize: number;
  orders: (RecentOrderSummary & { paymentMethod?: string; paymentStatus?: string })[];
}

type PeriodParams = { branchId?: string; period?: string; startDate?: string; endDate?: string };

export const analyticsApi = {
  /** Every order in the period, one page at a time (newest first) */
  getOrders: async (
    restaurantId: string,
    params: PeriodParams & { page: number; pageSize: number },
  ): Promise<OrderListPage> => {
    return apiClient.get<OrderListPage>(`/analytics/restaurant/${restaurantId}/orders`, { params });
  },

  /** All orders in the period, for the report export. Stops at `max` rows. */
  getAllOrders: async (restaurantId: string, params: PeriodParams, max = 50000) => {
    const pageSize = 500;
    const all: OrderListPage['orders'] = [];
    let total = 0;
    for (let page = 1; ; page++) {
      const res = await analyticsApi.getOrders(restaurantId, { ...params, page, pageSize });
      total = res.total;
      all.push(...res.orders);
      if (res.orders.length < pageSize || all.length >= total || all.length >= max) break;
    }
    return { orders: all.slice(0, max), total };
  },

  getAnalytics: async (
    restaurantId: string,
    params?: { branchId?: string; period?: string; startDate?: string; endDate?: string },
  ): Promise<AnalyticsResponse> => {
    return apiClient.get<AnalyticsResponse>(`/analytics/restaurant/${restaurantId}`, {
      params,
    });
  },
};
