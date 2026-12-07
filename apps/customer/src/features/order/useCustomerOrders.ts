import { useState, useEffect, useCallback } from 'react';
import type { PlacedOrder } from '../../api/ordersApi';
import { ApiError, fetchOrderDetails } from '../../api/ordersApi';
import { isOrderTooOld, notifyCustomerOrderReady } from '../../utils/customerAudio';
import { getCustomerSocket } from '../../lib/socket';

const STORAGE_KEY = 'iqr_customer_orders_v1';

export interface StoredCustomerOrder {
  id: string;
  orderNumber: number;
  restaurantId: string;
  restaurantName: string;
  branchId: string;
  branchName: string;
  branchSlug: string;
  customerName: string;
  customerPhone: string;
  tableNumber?: string | null;
  orderType: 'DINE_IN' | 'TAKEAWAY';
  status: 'PENDING' | 'CONFIRMED' | 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED';
  paymentMethod: string;
  paymentStatus: string;
  totalAmount: number;
  itemCount: number;
  itemSummary: string; // e.g. "Dragon chicken x 1"
  createdAt: string;
}

function getStoredOrders(): StoredCustomerOrder[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch (e) {
    console.error('Failed to read stored customer orders', e);
    return [];
  }
}

const MAX_STORED_ORDERS = 30;
const PUSH_WATCH_PREFIX = 'iqr_push_watch_';

/** Forget "push alert is set" flags of orders this device no longer keeps */
function prunePushWatchKeys(orders: StoredCustomerOrder[]) {
  try {
    const keep = new Set(orders.map((o) => `${PUSH_WATCH_PREFIX}${o.id}`));
    const stale: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(PUSH_WATCH_PREFIX) && !keep.has(key)) stale.push(key);
    }
    stale.forEach((key) => localStorage.removeItem(key));
  } catch {
    // storage unavailable
  }
}

function persistOrders(orders: StoredCustomerOrder[]) {
  try {
    const kept = orders.slice(0, MAX_STORED_ORDERS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(kept));
    prunePushWatchKeys(kept);
  } catch (e) {
    console.error('Failed to persist customer orders', e);
  }
}

/** Open = still being handled, and placed within the last 12 hours (older ones are treated as closed) */
function isOpenOrder(o: StoredCustomerOrder, now: number) {
  const openStatus =
    o.status === 'PENDING' || o.status === 'CONFIRMED' || o.status === 'PREPARING' || o.status === 'READY';
  return openStatus && !isOrderTooOld(o.createdAt, now);
}

export function useCustomerOrders(branchSlug?: string) {
  const [orders, setOrders] = useState<StoredCustomerOrder[]>(() => getStoredOrders());
  // Re-checked every minute, so an order crossing the 12-hour mark stops showing as open
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    prunePushWatchKeys(getStoredOrders());
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  // Save a newly placed order
  const savePlacedOrder = useCallback((placed: PlacedOrder) => {
    const itemSummary = placed.items.map((i) => `${i.productName} (${i.quantity})`).join(', ');

    const newStored: StoredCustomerOrder = {
      id: placed.id,
      orderNumber: placed.orderNumber,
      restaurantId: placed.restaurantId,
      restaurantName: placed.restaurant?.name || 'Restaurant',
      branchId: placed.branchId,
      branchName: placed.branch?.name || 'Branch',
      branchSlug: placed.branch?.slug || '',
      customerName: placed.customerName,
      customerPhone: placed.customerPhone,
      tableNumber: placed.tableNumber,
      orderType: placed.orderType,
      status: placed.status,
      paymentMethod: placed.paymentMethod,
      paymentStatus: placed.paymentStatus,
      totalAmount: Number(placed.totalAmount),
      itemCount: placed.items.reduce((sum, item) => sum + item.quantity, 0),
      itemSummary,
      createdAt: placed.createdAt,
    };

    setOrders((prev) => {
      const filtered = prev.filter((o) => o.id !== placed.id);
      const updated = [newStored, ...filtered];
      persistOrders(updated);
      return updated;
    });
  }, []);

  // Update status for a specific order in localStorage
  const updateOrderStatus = useCallback(
    (orderId: string, status: PlacedOrder['status'], paymentStatus?: string) => {
      setOrders((prev) => {
        let hasChanges = false;
        const updated = prev.map((o) => {
          if (o.id === orderId) {
            if (o.status !== status || (paymentStatus && o.paymentStatus !== paymentStatus)) {
              hasChanges = true;
              return {
                ...o,
                status,
                paymentStatus: paymentStatus || o.paymentStatus,
              };
            }
          }
          return o;
        });

        if (hasChanges) {
          persistOrders(updated);
          return updated;
        }
        return prev;
      });
    },
    [],
  );

  // The order no longer exists on the server (404): stop tracking it
  const forgetOrder = useCallback((orderId: string) => {
    setOrders((prev) => {
      if (!prev.some((o) => o.id === orderId)) return prev;
      const updated = prev.filter((o) => o.id !== orderId);
      persistOrders(updated);
      return updated;
    });
  }, []);

  // Orders of this branch only (exact slug; entries saved before slugs were stored still show)
  const branchOrders = branchSlug
    ? orders.filter((o) => !o.branchSlug || o.branchSlug === branchSlug)
    : orders;

  // Every order still open (pending, confirmed, preparing or ready). Ready ones first, so the one to
  // collect is shown first; otherwise newest first (the stored list is newest first).
  const isOpen = (o: StoredCustomerOrder) => isOpenOrder(o, now);
  const activeOrders = [...branchOrders.filter(isOpen)].sort(
    (a, b) => Number(b.status === 'READY') - Number(a.status === 'READY'),
  );
  const readyOrders = activeOrders.filter((o) => o.status === 'READY');
  const activeOrder = activeOrders[0] || null;
  // Watch all of them (not only the newest), so each one tells the customer when it is ready
  const watchedIds = activeOrders.map((o) => o.id).sort().join(',');

  useEffect(() => {
    if (!watchedIds) return;
    let isMounted = true;
    const ids = watchedIds.split(',');

    const handleFreshOrder = (fresh: PlacedOrder) => {
      if (!isMounted || !fresh || !ids.includes(fresh.id)) return;
      updateOrderStatus(fresh.id, fresh.status, fresh.paymentStatus);
      if (fresh.status === 'READY') {
        // Each order rings once (remembered per order)
        notifyCustomerOrderReady({
          orderId: fresh.id,
          orderNumber: fresh.orderNumber,
          orderType: fresh.orderType,
          tableNumber: fresh.tableNumber,
          restaurantName: fresh.restaurant?.name,
          createdAt: fresh.createdAt,
        });
      }
    };

    const checkAll = () => {
      for (const id of ids) {
        fetchOrderDetails(id)
          .then(handleFreshOrder)
          .catch((err) => {
            if (isMounted && err instanceof ApiError && err.status === 404) forgetOrder(id);
          });
      }
    };

    const socket = getCustomerSocket();
    const joinRooms = () => ids.forEach((orderId) => socket.emit('join:order', { orderId }));
    const handleReconnect = () => {
      joinRooms();
      checkAll();
    };
    // A push about one of these orders arrived while the page is open: refresh at once
    const onWorkerMessage = (event: MessageEvent) => {
      if (event.data?.type === 'instadine-push' && event.data?.data?.audience === 'customer') checkAll();
    };
    const workers = typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null;

    joinRooms();
    checkAll();
    socket.on('order:updated', handleFreshOrder);
    socket.on('connect', handleReconnect);
    workers?.addEventListener('message', onWorkerMessage);

    return () => {
      isMounted = false;
      socket.off('order:updated', handleFreshOrder);
      socket.off('connect', handleReconnect);
      workers?.removeEventListener('message', onWorkerMessage);
      ids.forEach((orderId) => socket.emit('leave:order', { orderId }));
    };
  }, [watchedIds, updateOrderStatus, forgetOrder]);

  return {
    orders: branchOrders,
    allOrders: orders,
    activeOrder,
    activeOrders,
    readyOrders,
    savePlacedOrder,
    updateOrderStatus,
    forgetOrder,
  };
}

