import { API_BASE } from '../lib/apiBase';

export interface CreateOrderItemInput {
  productId: string;
  quantity: number;
  notes?: string;
}

export interface CreateOrderInput {
  branchSlug: string;
  customerName: string;
  customerPhone: string;
  tableNumber?: string | null;
  orderType: 'DINE_IN' | 'TAKEAWAY';
  orderNotes?: string;
  paymentMethod: 'CASH' | 'UPI' | 'STRIPE';
  turnstileToken?: string;
  language?: string;
  customerLat?: number;
  customerLng?: number;
  /** One id per checkout attempt: sending it again returns the order already placed instead of a second one */
  clientRequestId?: string;
  items: CreateOrderItemInput[];
}

export interface PlacedOrder {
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
  paymentMethod: 'CASH' | 'UPI' | 'STRIPE';
  paymentStatus: 'PENDING' | 'PAID' | 'FAILED';
  subtotal: number;
  tax: number;
  totalAmount: number;
  prepTimeMinutes?: number | null;
  prepStartedAt?: string | null;
  estimatedReadyAt?: string | null;
  cancelReason?: string | null;
  createdAt: string;
  items: {
    id: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    notes?: string | null;
  }[];
  branch: {
    id: string;
    name: string;
    slug: string;
    currency: string;
    address?: string;
    phone?: string;
  };
  restaurant: {
    id: string;
    name: string;
    slug: string;
    logoUrl?: string;
    defaultCurrency: string;
    themeConfig?: {
      receiptWidth?: '80mm' | '58mm';
      [key: string]: any;
    } | null;
  };
}

/** An HTTP error from the API, with its status (network failures stay TypeErrors) */
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

function errorMessage(data: any, fallback: string): string {
  const m = data?.message;
  if (Array.isArray(m)) return m.join(' ');
  return typeof m === 'string' && m ? m : fallback;
}

export async function placeCashOrder(
  input: CreateOrderInput,
  storefrontToken?: string | null,
): Promise<{ message: string; order: PlacedOrder }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (storefrontToken) {
    headers['X-Storefront-Token'] = storefrontToken;
  }
  // A request that hangs counts as a network error; the customer can retry with the same clientRequestId
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/orders`, {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  const data = await readJson(res);
  if (!res.ok) {
    throw new ApiError(errorMessage(data, 'Failed to place order. Please try again.'), res.status);
  }

  return data;
}

/** A slow or stuck network must not leave the order screen loading forever */
const ORDER_FETCH_TIMEOUT_MS = 15000;

export async function fetchOrderDetails(orderId: string): Promise<PlacedOrder> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), ORDER_FETCH_TIMEOUT_MS) : null;
  let res: Response;
  let data: any;
  try {
    res = await fetch(`${API_BASE}/orders/${encodeURIComponent(orderId)}`, controller ? { signal: controller.signal } : undefined);
    data = await readJson(res);
  } catch (err: any) {
    if (err?.name === 'AbortError') throw new ApiError('The connection is slow. Please try again.', 0);
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
  // Timed out while reading the answer (readJson then gives an empty object)
  if (controller?.signal.aborted) throw new ApiError('The connection is slow. Please try again.', 0);
  if (!res.ok) {
    throw new ApiError(errorMessage(data, 'Failed to fetch order status.'), res.status);
  }
  return data;
}
