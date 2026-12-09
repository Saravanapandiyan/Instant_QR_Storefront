import { apiClient } from '../../../lib/api-client';
import { API_ENDPOINTS } from '../../../constants/api-endpoints';

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  notes?: string | null;
  product?: {
    id: string;
    name: string;
    imageUrl?: string | null;
  };
}

export interface Order {
  id: string;
  orderNumber: number;
  restaurantId: string;
  branchId: string;
  tableNumber?: string | null;
  customerName: string;
  customerPhone: string;
  orderNotes?: string | null;
  orderType: 'DINE_IN' | 'TAKEAWAY';
  status: 'PENDING' | 'CONFIRMED' | 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED';
  paymentMethod: 'CASH' | 'STRIPE' | 'UPI';
  paymentStatus: 'PENDING' | 'PAID' | 'FAILED';
  subtotal: number;
  tax: number;
  totalAmount: number;
  prepTimeMinutes?: number | null;
  prepStartedAt?: string | null;
  estimatedReadyAt?: string | null;
  cancelReason?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
  branch: {
    id: string;
    name: string;
    slug: string;
  };
}

export interface TvBoardOrder {
  id: string;
  orderNumber: number;
  orderType: 'DINE_IN' | 'TAKEAWAY';
  tableNumber?: string | null;
  customerName?: string | null;
  status: 'CONFIRMED' | 'PREPARING' | 'READY';
  prepTimeMinutes?: number | null;
  prepStartedAt?: string | null;
  estimatedReadyAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TvBoardResponse {
  restaurantName: string;
  branchName: string;
  restaurantId?: string;
  branchId?: string;
  orders: TvBoardOrder[];
}

export interface OrdersListResponse {
  counts: {
    all: number;
    pending: number;
    preparing: number;
    ready: number;
    completed: number;
    cancelled: number;
  };
  orders: Order[];
}

export const ordersApi = {
  /** Overview totals from the database: all time and since `todayStart` (cancelled orders left out) */
  getSummary: async (
    restaurantId: string,
    params: { branchId?: string; todayStart: string },
  ): Promise<{ allTime: OrderSummaryTotals; today: OrderSummaryTotals | null }> => {
    return apiClient.get(`/orders/restaurant/${restaurantId}/summary`, { params });
  },

  getOrders: async (
    restaurantId: string,
    params?: {
      status?: string;
      /** Comma list, e.g. 'CONFIRMED,PREPARING,READY' */
      statuses?: string;
      branchId?: string;
      startDate?: string;
      endDate?: string;
      limit?: number;
    },
    options?: { signal?: AbortSignal },
  ): Promise<OrdersListResponse> => {
    return apiClient.get<OrdersListResponse>(
      API_ENDPOINTS.ORDERS.BY_RESTAURANT(restaurantId),
      { params, signal: options?.signal },
    );
  },

  /** One order by id, whatever its status (used when the list on screen is filtered) */
  getOrderById: async (orderId: string): Promise<Order> => {
    const res = await apiClient.get<any>(`${API_ENDPOINTS.ORDERS.BASE}/${orderId}`);
    return (res?.order ?? res) as Order;
  },

  updateOrderStatus: async (
    orderId: string,
    status: string,
    cancelReason?: string,
    prepTimeMinutes?: number,
    paymentStatus?: string,
  ) => {
    return apiClient.patch(API_ENDPOINTS.ORDERS.UPDATE_STATUS(orderId), {
      status,
      cancelReason,
      prepTimeMinutes,
      paymentStatus,
    });
  },

  updatePaymentStatus: async (orderId: string, paymentStatus: 'PAID' | 'PENDING') => {
    return apiClient.patch(API_ENDPOINTS.ORDERS.UPDATE_PAYMENT(orderId), {
      paymentStatus,
    });
  },

  getTvBoardOrders: async (targetId: string): Promise<TvBoardResponse> => {
    return apiClient.get<TvBoardResponse>(API_ENDPOINTS.ORDERS.TV_BOARD(targetId));
  },
};

export interface OrderSummaryTotals {
  count: number;
  volume: number;
  paidVolume: number;
  dineInCount: number;
  cashCount: number;
  cashCollected: number;
  onlineCount: number;
  onlineCollected: number;
}
