import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { ordersApi, type Order } from '../api/ordersApi';
import { useRestaurants } from '../../restaurants/hooks/useRestaurants';
import { useActiveStore } from '../../../store/useActiveStore';
import { NewOrderAlertModal } from './NewOrderAlertModal';
import { PrepTimeModal } from './PrepTimeModal';
import { startContinuousAlarm, stopContinuousAlarm, isSoundMuted } from '../../../lib/audioAlert';
import { toast } from '../../../components/ui';
import { getOwnerSocket, joinRoom } from '../../../lib/socket';

const SILENCED_KEY = 'instadine_silenced_orders';

const getSilencedOrderIds = (): Set<string> => {
  try {
    const raw = sessionStorage.getItem(SILENCED_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
};

const markOrderSilenced = (id: string) => {
  try {
    const s = getSilencedOrderIds();
    s.add(id);
    sessionStorage.setItem(SILENCED_KEY, JSON.stringify(Array.from(s)));
  } catch {
    // Ignore storage errors
  }
};

/** Orders this terminal accepted/cancelled itself (so their disappearing is not "another terminal") */
const handledHere = new Set<string>();
const ORDER_HANDLED_EVENT = 'instadine:order_handled_here';

/**
 * Call when this device accepted / cancelled an order (e.g. from the Orders page).
 * The pop-up alert for it closes quietly and it is never alerted again in this session.
 */
export function acknowledgeOrderLocally(orderId: string) {
  if (!orderId) return;
  handledHere.add(orderId);
  markOrderSilenced(orderId);
  window.dispatchEvent(new CustomEvent(ORDER_HANDLED_EVENT, { detail: orderId }));
}

const isRecentOrder = (createdAt: string): boolean => {
  if (!createdAt) return true;
  try {
    const orderTime = new Date(createdAt).getTime();
    const twentyFourHoursAgo = Date.now() - 24 * 60 * 60 * 1000;
    return orderTime > twentyFourHoursAgo;
  } catch {
    return true;
  }
};

export const GlobalOrderAlertManager: React.FC = () => {
  const { restaurants = [] } = useRestaurants();
  const activeRestaurantId = useActiveStore((state) => state.activeRestaurantId);

  const restaurantId = useMemo(() => {
    if (activeRestaurantId && restaurants.some((r) => r.id === activeRestaurantId)) {
      return activeRestaurantId;
    }
    return restaurants[0]?.id || activeRestaurantId || '';
  }, [activeRestaurantId, restaurants]);

  const [incomingOrder, setIncomingOrder] = useState<Order | null>(null);
  const incomingOrderRef = useRef<Order | null>(null);
  const [preppingOrder, setPreppingOrder] = useState<Order | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Set of order IDs already acknowledged or alerted in this component session
  const acknowledgedOrderIdsRef = useRef<Set<string>>(new Set());

  // Each check gets a number; an answer for an older check (e.g. the previous restaurant) is ignored
  const requestIdRef = useRef(0);

  // Check for pending orders
  const checkPendingOrders = useCallback(async () => {
    if (!restaurantId) return;
    const requestId = ++requestIdRef.current;

    try {
      // Query solely for PENDING orders across all branches
      const res = await ordersApi.getOrders(restaurantId, {
        status: 'PENDING',
      });
      if (requestId !== requestIdRef.current) return;

      const pendingOrders = (res.orders || []).filter((o) => !o.restaurantId || o.restaurantId === restaurantId);

      // Multi-device sync: If this terminal has an active incoming alert showing,
      // check if another staff member or device has already accepted or handled it.
      if (incomingOrderRef.current) {
        const currentActiveId = incomingOrderRef.current.id;
        const stillPending = pendingOrders.some((o) => o.id === currentActiveId);
        if (!stillPending) {
          // Accepted/cancelled elsewhere (or on another screen of this device): dismiss and stop the alarm.
          stopContinuousAlarm();
          incomingOrderRef.current = null;
          setIncomingOrder(null);
          if (!handledHere.has(currentActiveId)) {
            toast.info('Order was accepted by another staff terminal.');
          }
          window.dispatchEvent(new CustomEvent('instadine:orders_updated'));
          return;
        }
      }

      if (pendingOrders.length > 0) {
        const silenced = getSilencedOrderIds();
        // Find newest pending order not yet acknowledged or silenced
        const unacknowledged = pendingOrders.find(
          (o) =>
            o.status === 'PENDING' &&
            !acknowledgedOrderIdsRef.current.has(o.id) &&
            !silenced.has(o.id) &&
            !handledHere.has(o.id) &&
            isRecentOrder(o.createdAt),
        );

        if (unacknowledged) {
          incomingOrderRef.current = unacknowledged;
          setIncomingOrder(unacknowledged);
          if (!isSoundMuted()) {
            startContinuousAlarm();
          }
          // Notify any other active views on screen to refresh counters
          window.dispatchEvent(
            new CustomEvent('instadine:new_order', { detail: unacknowledged }),
          );
        }
      }
    } catch {
      // Background poll - fail silently
    }
  }, [restaurantId]);

  // The push worker asks the page in front whether it already shows this alert.
  // Yes only when the order is for the restaurant open here; otherwise the worker shows a notification.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const msg = event.data as { type?: string; data?: { restaurantId?: string } } | null;
      if (!msg || msg.type !== 'instadine-push') return;
      const port = event.ports?.[0];
      if (!port) return;
      const orderRestaurant = msg.data?.restaurantId;
      const handled = !orderRestaurant || (Boolean(restaurantId) && orderRestaurant === restaurantId);
      port.postMessage({ handled });
      if (handled && orderRestaurant) void checkPendingOrders();
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [restaurantId, checkPendingOrders]);

  useEffect(() => {
    if (!restaurantId) return;

    checkPendingOrders();

    const socket = getOwnerSocket();
    const release = joinRoom('restaurant', restaurantId);
    const handleSocketOrder = () => {
      void checkPendingOrders();
    };
    // Catch up after a reconnect (joinRoom rejoins the room itself)
    const handleReconnect = () => {
      void checkPendingOrders();
    };

    socket.on('order:created', handleSocketOrder);
    socket.on('order:updated', handleSocketOrder);
    socket.on('connect', handleReconnect);

    return () => {
      socket.off('order:created', handleSocketOrder);
      socket.off('order:updated', handleSocketOrder);
      socket.off('connect', handleReconnect);
      release();
      stopContinuousAlarm();
      // Another restaurant (or leaving): never keep showing this restaurant's alert
      requestIdRef.current += 1;
      incomingOrderRef.current = null;
      setIncomingOrder(null);
    };
  }, [checkPendingOrders, restaurantId]);

  // This device accepted / cancelled the order elsewhere (e.g. Orders page): close quietly
  useEffect(() => {
    const onHandledHere = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      acknowledgedOrderIdsRef.current.add(id);
      if (incomingOrderRef.current?.id === id) {
        stopContinuousAlarm();
        incomingOrderRef.current = null;
        setIncomingOrder(null);
      }
    };
    window.addEventListener(ORDER_HANDLED_EVENT, onHandledHere);
    return () => window.removeEventListener(ORDER_HANDLED_EVENT, onHandledHere);
  }, []);

  // Silence alert
  const handleSilence = () => {
    stopContinuousAlarm();
    if (incomingOrder) {
      acknowledgedOrderIdsRef.current.add(incomingOrder.id);
      markOrderSilenced(incomingOrder.id);
    }
    incomingOrderRef.current = null;
    setIncomingOrder(null);
  };

  // Accept -> opens Prep Time Modal. The order is only silenced for good once accepting succeeds.
  const handleAccept = (order: Order) => {
    stopContinuousAlarm();
    if (incomingOrder) {
      // Not alerted again while the accept modal is open
      acknowledgedOrderIdsRef.current.add(incomingOrder.id);
    }
    incomingOrderRef.current = null;
    setIncomingOrder(null);
    setPreppingOrder(order);
  };

  // Confirm prep time & deduct credit
  const handleConfirmPrep = async (
    orderId: string,
    prepTimeMinutes: number,
    paymentStatus?: string,
  ) => {
    setIsSubmitting(true);
    try {
      const targetPaymentStatus = (paymentStatus === 'PENDING' ? 'PENDING' : 'PAID') as 'PAID' | 'PENDING';
      await ordersApi.updateOrderStatus(
        orderId,
        'PREPARING',
        undefined,
        prepTimeMinutes,
        targetPaymentStatus,
      );
      // Synchronize exact selected payment status (PAID or PENDING)
      try {
        await ordersApi.updatePaymentStatus(orderId, targetPaymentStatus);
      } catch {
        // Ignore payment status error
      }

      acknowledgeOrderLocally(orderId);
      toast.success(
        `Order #${preppingOrder?.orderNumber || ''} confirmed & in kitchen prep! 1 Credit deducted.`,
      );
      setPreppingOrder(null);
      // Dispatch global event so OrdersPage, KdsPage, and DashboardPage re-fetch immediately
      window.dispatchEvent(new CustomEvent('instadine:orders_updated'));
    } catch (err: any) {
      toast.error(err?.message || 'Failed to confirm order.');
      // The modal stays open and shows the error
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  };

  // Accept modal closed: if the order was not accepted, it may alert again
  const handleClosePrep = () => {
    const order = preppingOrder;
    setPreppingOrder(null);
    if (order && !handledHere.has(order.id)) {
      acknowledgedOrderIdsRef.current.delete(order.id);
      void checkPendingOrders();
    }
  };

  return (
    <>
      {/* Real-time Incoming Order Alert Floating Notification Card */}
      <NewOrderAlertModal
        order={incomingOrder}
        onSilence={handleSilence}
        onAccept={handleAccept}
      />

      {/* Preparation Time Selection Modal */}
      <PrepTimeModal
        isOpen={Boolean(preppingOrder)}
        onClose={handleClosePrep}
        order={preppingOrder}
        onConfirm={handleConfirmPrep}
        isSubmitting={isSubmitting}
      />
    </>
  );
};
