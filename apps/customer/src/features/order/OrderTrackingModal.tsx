import { OrderReadyAlert } from './OrderReadyAlert';
import React, { useEffect, useRef, useState } from 'react';
import { SaveUpiQrButton, showOpenUpiApp, showSaveUpiQr, type UpiType } from '../../components/SaveUpiQrButton';
import {
  Clock,
  ChefHat,
  ShoppingBag,
  CheckCircle2,
  XCircle,
  Banknote,
  RotateCw,
  X,
  MapPin,
  Check,
  Receipt,
  Flame,
  Bell,
  Smartphone,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { buildUpiLink, formatMoney } from '../../lib/money';
import { fetchOrderDetails } from '../../api/ordersApi';
import type { PlacedOrder } from '../../api/ordersApi';
import { getCustomerSocket } from '../../lib/socket';
import { closeOnBackdrop } from '../../lib/backdrop';
import { CustomerReceiptModal } from './CustomerReceiptModal';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import {
  notifyCustomerOrderReady,
  playOrderReadyChime,
  requestNotificationPermission,
} from '../../utils/customerAudio';

interface OrderTrackingModalProps {
  orderId: string;
  currencySymbol: string;
  onClose: () => void;
  onOrderAgain: () => void;
  onStatusUpdate?: (order: PlacedOrder) => void;
  /** Payee from the storefront's payment settings, for paying a UPI order after it is placed */
  upiPayment?: {
    restaurantId: string;
    upiId: string;
    payeeName: string;
    restaurantName: string;
    upiType?: UpiType;
  } | null;
}

export const OrderTrackingModal: React.FC<OrderTrackingModalProps> = ({
  orderId,
  currencySymbol,
  onClose,
  onOrderAgain,
  onStatusUpdate,
  upiPayment,
}) => {
  useBodyScrollLock(Boolean(orderId));
  const [order, setOrder] = useState<PlacedOrder | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [showReceipt, setShowReceipt] = useState<boolean>(false);
  const [now, setNow] = useState<number>(Date.now());
  const [loadError, setLoadError] = useState<string | null>(null);
  const payQrRef = useRef<HTMLDivElement | null>(null);

  // Second tick for smooth countdown
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const loadStatus = async (showSpinner = false) => {
    if (showSpinner) setIsRefreshing(true);
    try {
      const data = await fetchOrderDetails(orderId);
      setOrder(data);
      setLoadError(null);
      onStatusUpdate?.(data);

      // Play audio chime and trigger vibration if order is ready
      if (data.status === 'READY') {
        notifyCustomerOrderReady({
          orderId: data.id,
          orderNumber: data.orderNumber,
          orderType: data.orderType,
          tableNumber: data.tableNumber,
          restaurantName: data.restaurant?.name,
          createdAt: data.createdAt,
        });
      }
    } catch (err: any) {
      console.error('Failed to load live order status', err);
      setLoadError(
        err?.status === 404
          ? 'We could not find this order. It may have been removed.'
          : 'Could not load your order. Check your connection and try again.',
      );
    } finally {
      setLoading(false);
      if (showSpinner) setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadStatus(true);

    const socket = getCustomerSocket();
    const joinRoom = () => {
      socket.emit('join:order', { orderId });
    };

    const handleOrderUpdated = (updated: PlacedOrder) => {
      if (!updated || updated.id !== orderId) return;
      setOrder((prev) =>
        prev
          ? {
              ...prev,
              ...updated,
              restaurant: updated.restaurant || prev.restaurant,
              branch: updated.branch || prev.branch,
              items: updated.items || prev.items,
            }
          : updated,
      );
      onStatusUpdate?.(updated);
      if (updated.status === 'READY') {
        notifyCustomerOrderReady({
          orderId: updated.id,
          orderNumber: updated.orderNumber,
          orderType: updated.orderType,
          tableNumber: updated.tableNumber,
          restaurantName: updated.restaurant?.name,
          createdAt: updated.createdAt,
        });
      }
    };

    const handleReconnect = () => {
      joinRoom();
      loadStatus(false);
    };

    joinRoom();
    socket.on('order:updated', handleOrderUpdated);
    socket.on('connect', handleReconnect);

    return () => {
      socket.off('order:updated', handleOrderUpdated);
      socket.off('connect', handleReconnect);
    };
  }, [orderId]);

  if (loading && !order) {
    return (
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4" {...closeOnBackdrop(onClose)}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Loading order status"
          className="relative bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 text-center shadow-2xl max-w-sm w-full"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-2 right-2 w-10 h-10 rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          <RotateCw className="w-8 h-8 animate-spin text-[var(--sf-primary)] mx-auto mb-3" />
          <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">Loading order status...</p>
        </div>
      </div>
    );
  }

  if (!order) {
    // Loading failed: say so, with a way to retry and a way out (the page behind stays scroll-locked)
    return (
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4" {...closeOnBackdrop(onClose)}>
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Order status unavailable"
          className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 text-center shadow-2xl max-w-sm w-full"
        >
          <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-950/50 text-red-600 flex items-center justify-center mx-auto mb-3">
            <AlertCircle className="w-5 h-5" />
          </div>
          <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">Order status unavailable</p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
            {loadError || 'Could not load your order. Check your connection and try again.'}
          </p>
          <div className="flex gap-2 mt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-11 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={isRefreshing}
              onClick={() => {
                setLoading(true);
                loadStatus(true);
              }}
              className="flex-1 min-h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              style={{
                backgroundColor: 'var(--sf-primary, #ea580c)',
                color: 'var(--sf-primary-contrast, #ffffff)',
              }}
            >
              <RotateCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isCancelled = order.status === 'CANCELLED';
  const isPaid = order.paymentStatus === 'PAID';
  const isUpi = order.paymentMethod === 'UPI';
  const totalDue = formatMoney(order.totalAmount);
  // Pay the order the server created: its own total, number and restaurant. Only with this
  // restaurant's payee, and only for rupee orders (UPI links always use cu=INR).
  const upiLink =
    isUpi &&
    !isPaid &&
    !isCancelled &&
    upiPayment &&
    upiPayment.restaurantId === order.restaurantId &&
    (order.branch?.currency || 'INR') === 'INR' &&
    Number(order.totalAmount) > 0
      ? buildUpiLink({
          upiId: upiPayment.upiId,
          payeeName: upiPayment.payeeName,
          amount: Number(order.totalAmount),
          note: `Order #${order.orderNumber} ${order.restaurant?.name || upiPayment.restaurantName}`.trim(),
        })
      : '';

  // Preparation countdown calculation
  const prepStartedMs = order.prepStartedAt
    ? new Date(order.prepStartedAt).getTime()
    : new Date(order.createdAt).getTime();
  const prepTargetMs = order.estimatedReadyAt
    ? new Date(order.estimatedReadyAt).getTime()
    : prepStartedMs + (order.prepTimeMinutes || 15) * 60 * 1000;
  const remainingSec = Math.max(0, Math.floor((prepTargetMs - now) / 1000));
  const remainingMin = Math.floor(remainingSec / 60);
  const remainingSecMod = remainingSec % 60;
  const prepRemainingText =
    remainingSec > 0
      ? `~${remainingMin}:${String(remainingSecMod).padStart(2, '0')} mins left`
      : 'Finishing touches...';
  const totalPrepSec = Math.max(1, Math.floor((prepTargetMs - prepStartedMs) / 1000));
  const elapsedSec = Math.max(0, Math.floor((now - prepStartedMs) / 1000));
  const prepProgressPct = Math.min(
    100,
    Math.max(5, Math.round((elapsedSec / totalPrepSec) * 100)),
  );

  // Step definitions
  const steps = [
    { key: 'PENDING', label: 'Order Placed', sublabel: 'Sent to restaurant' },
    { key: 'PREPARING', label: 'In Kitchen', sublabel: 'Chef is cooking' },
    { key: 'READY', label: 'Ready', sublabel: order.orderType === 'DINE_IN' ? 'Ready to serve' : 'Ready for pickup' },
    { key: 'COMPLETED', label: 'Completed', sublabel: 'Enjoy your meal!' },
  ];

  const getStepState = (stepKey: string) => {
    if (isCancelled) return 'cancelled';

    const orderStatus = order.status;
    const rankMap: Record<string, number> = {
      PENDING: 1,
      CONFIRMED: 2,
      PREPARING: 2,
      READY: 3,
      COMPLETED: 4,
    };

    const currentRank = rankMap[orderStatus] || 1;
    const stepRank = rankMap[stepKey] || 1;

    if (currentRank > stepRank) return 'done';
    if (currentRank === stepRank) return 'current';
    return 'upcoming';
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-3 sm:p-4 overscroll-contain" {...closeOnBackdrop(onClose)}>
      <div
        className="border rounded-2xl sm:rounded-3xl max-w-lg w-full max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden"
        style={{
          backgroundColor: 'var(--sf-surface, #ffffff)',
          borderColor: 'var(--sf-border, #e4e4e7)',
          color: 'var(--sf-text, #18181b)',
        }}
      >
        {/* Top Header */}
        <div
          className="px-3.5 sm:px-5 py-3 sm:py-4 border-b flex items-center justify-between gap-2 shrink-0"
          style={{
            backgroundColor: 'var(--sf-surface, #ffffff)',
            borderColor: 'var(--sf-border, #e4e4e7)',
          }}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="font-extrabold text-base sm:text-xl text-zinc-900 dark:text-zinc-50 whitespace-nowrap">
                Order #{order.orderNumber}
              </span>
              {order.orderType === 'DINE_IN' && (
                <span className="text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-md bg-zinc-200 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-200 whitespace-nowrap shrink-0">
                  {`Table ${order.tableNumber || '-'}`}
                </span>
              )}
            </div>
            <p className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 flex items-center gap-1 truncate">
              <MapPin className="w-3 h-3 text-zinc-400 shrink-0" />
              <span className="truncate">
                {order.restaurant?.name || 'Restaurant'}
                {order.branch?.name ? ` (${order.branch.name})` : ''}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-zinc-200/80 dark:bg-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-700 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div
          className="p-3.5 sm:p-6 flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-4 sm:space-y-5"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {/* Status Tracker */}
          {isCancelled ? (
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 flex items-start gap-3">
              <XCircle className="w-6 h-6 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-sm text-rose-900 dark:text-rose-200">
                  This order was cancelled
                </h4>
                <p className="text-xs text-rose-700 dark:text-rose-300 mt-1">
                  Reason: {order.cancelReason || 'Cancelled by restaurant staff.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="py-2">
              {/* Steps Progress */}
              <div className="grid grid-cols-4 gap-2 relative">
                {steps.map((st, idx) => {
                  const state = getStepState(st.key);
                  return (
                    <div key={st.key} className="flex flex-col items-center text-center">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold transition-all shadow-sm ${
                          state === 'done'
                            ? 'bg-emerald-600 text-white'
                            : state === 'current'
                            ? 'text-white ring-4 animate-pulse'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-400 border border-zinc-200 dark:border-zinc-700'
                        }`}
                        style={
                          state === 'current'
                            ? {
                                backgroundColor: 'var(--sf-primary, #ea580c)',
                                color: 'var(--sf-primary-contrast, #ffffff)',
                                boxShadow: '0 0 0 4px color-mix(in srgb, var(--sf-primary, #ea580c) 22%, transparent)',
                              }
                            : undefined
                        }
                      >
                        {state === 'done' ? (
                          <Check className="w-4 h-4" />
                        ) : idx === 0 ? (
                          <Clock className="w-4 h-4" />
                        ) : idx === 1 ? (
                          <ChefHat className="w-4 h-4" />
                        ) : idx === 2 ? (
                          <ShoppingBag className="w-4 h-4" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4" />
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-bold mt-2 leading-tight ${
                          state === 'current'
                            ? ''
                            : state === 'done'
                            ? 'text-zinc-900 dark:text-zinc-100'
                            : 'text-zinc-400'
                        }`}
                        style={
                          state === 'current'
                            ? { color: 'var(--sf-primary, #ea580c)' }
                            : undefined
                        }
                      >
                        {st.label}
                      </span>
                      <span className="text-[9px] text-zinc-500 dark:text-zinc-400 hidden sm:inline-block mt-0.5">
                        {st.sublabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Live Kitchen Preparation Countdown Banner */}
          {/* Real push notification, so it arrives even after the customer leaves the page */}
          {['PENDING', 'CONFIRMED', 'PREPARING'].includes(order.status) && <OrderReadyAlert orderId={order.id} />}

          {order.status === 'PREPARING' && (
            <div className="p-4 rounded-2xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900/50 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Flame className="w-4 h-4 text-orange-600 animate-bounce" />
                  <span className="text-xs font-bold text-orange-950 dark:text-orange-200">
                    Chef is Cooking Fresh
                  </span>
                </div>
                <span className="text-xs font-black text-orange-600 dark:text-orange-400 font-mono">
                  {prepRemainingText}
                </span>
              </div>

              {/* Running Progress Bar */}
              <div className="w-full h-2 rounded-full bg-orange-100 dark:bg-orange-900/40 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-orange-500 to-amber-500 rounded-full transition-all duration-1000 ease-linear"
                  style={{ width: `${prepProgressPct}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[10px] text-orange-800/80 dark:text-orange-300/80">
                <span>
                  Prep started:{' '}
                  {order.prepStartedAt
                    ? new Date(order.prepStartedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Just now'}
                </span>
                {order.estimatedReadyAt && (
                  <span>
                    Target:{' '}
                    {new Date(order.estimatedReadyAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
              </div>

              {/* Sound Alert Status Bar */}
              <div className="flex items-center justify-between pt-2 border-t border-orange-200/60 dark:border-orange-900/40 text-[10px] text-orange-800/90 dark:text-orange-300/90">
                <span className="flex items-center gap-1 font-semibold">
                  <Bell className="w-3 h-3 text-orange-600 animate-pulse" />
                  Device will ring & vibrate when food is ready
                </span>
                <button
                  type="button"
                  onClick={() => {
                    playOrderReadyChime();
                    requestNotificationPermission().catch(() => {});
                  }}
                  className="font-bold underline hover:text-orange-950 dark:hover:text-orange-100 cursor-pointer"
                >
                  Test Sound
                </button>
              </div>
            </div>
          )}

          {/* Order Ready Alert with Melodic Sound & Vibration */}
          {order.status === 'READY' && (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border-2 border-emerald-500 shadow-md flex items-center gap-3 animate-fade-in">
              <div className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0 animate-bounce">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-sm font-black text-emerald-950 dark:text-emerald-100 uppercase tracking-tight">
                  🎉 Your Order is Ready!
                </h4>
                <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {order.orderType === 'DINE_IN'
                    ? `Hot food is being served to Table ${order.tableNumber || '-'}!`
                    : 'Please collect your order at the counter.'}
                </p>
              </div>
            </div>
          )}

          {/* Payment Status Callout */}
          <div
            className={`p-3.5 sm:p-4 rounded-2xl border space-y-2 ${
              isPaid
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60'
                : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    isPaid
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-500 text-white'
                  }`}
                >
                  {isUpi ? <Smartphone className="w-4 h-4 sm:w-5 sm:h-5" /> : <Banknote className="w-4 h-4 sm:w-5 sm:h-5" />}
                </div>
                <h4
                  className={`font-bold text-xs sm:text-sm leading-tight truncate ${
                    isPaid
                      ? 'text-emerald-900 dark:text-emerald-200'
                      : 'text-amber-900 dark:text-amber-200'
                  }`}
                >
                  {isPaid
                    ? (isUpi ? 'UPI Payment Confirmed' : 'Payment Confirmed')
                    : (isUpi ? 'Pay via UPI' : 'Pay Cash at Counter')}
                </h4>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase whitespace-nowrap shrink-0 ${
                  isPaid
                    ? 'bg-emerald-200 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-100'
                    : 'bg-amber-200 dark:bg-amber-900 text-amber-800 dark:text-amber-100'
                }`}
              >
                {isPaid ? 'Paid' : (isUpi ? 'Pending Payment' : 'Pending Cash')}
              </span>
            </div>
            <p
              className={`text-xs leading-relaxed ${
                isPaid
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              {isPaid
                ? (isUpi
                    ? 'Payment received & verified by restaurant. Thank you!'
                    : 'Cash received by cashier. Thank you!')
                : (isUpi
                    ? `Please complete payment of ${currencySymbol}${totalDue} via UPI. Restaurant will verify once received.`
                    : `Please pay ${currencySymbol}${totalDue} in cash at the cashier desk.`)}
            </p>

            {upiLink && upiPayment && (
              <div className="pt-1 flex flex-col items-center gap-2.5">
                {showOpenUpiApp(upiPayment.upiType) && (
                <a
                  href={upiLink}
                  className="w-full min-h-11 py-2.5 px-3 rounded-xl font-bold text-xs text-center flex items-center justify-center gap-2 cursor-pointer shadow-sm active:scale-[0.99] transition-transform"
                  style={{
                    backgroundColor: 'var(--sf-primary, #ea580c)',
                    color: 'var(--sf-primary-contrast, #ffffff)',
                  }}
                >
                  <Smartphone className="w-4 h-4" />
                  <span>Pay ₹{totalDue} by UPI</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                </a>
                )}
                <div ref={payQrRef} className="p-3 bg-white rounded-2xl border border-zinc-200 shadow-xs flex flex-col items-center">
                  <QRCodeSVG value={upiLink} size={150} level="M" includeMargin={false} />
                  <p className="mt-2 text-[11px] font-bold text-zinc-900 text-center">
                    {showOpenUpiApp(upiPayment.upiType) ? 'Or scan' : 'Scan'} to pay ₹{totalDue}
                  </p>
                  <p className="text-[10px] text-zinc-500 text-center">Google Pay • PhonePe • Paytm • BHIM</p>
                </div>
                {showSaveUpiQr(upiPayment.upiType) && (
                  <SaveUpiQrButton
                    qrRef={payQrRef}
                    payeeName={upiPayment.payeeName}
                    amountLabel={`₹${totalDue}`}
                    upiId={upiPayment.upiId}
                    fileName={`upi-order-${order.orderNumber}.png`}
                    variant={showOpenUpiApp(upiPayment.upiType) ? 'outline' : 'solid'}
                  />
                )}
                <p className="text-[10px] font-mono text-amber-800/90 dark:text-amber-300/90 text-center break-all">
                  UPI ID: {upiPayment.upiId}
                </p>
              </div>
            )}
          </div>

          {/* Itemized Order Details */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider">
              Dishes Ordered
            </h4>
            <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl divide-y divide-zinc-200 dark:divide-zinc-800 overflow-hidden">
              {order.items.map((item) => {
                const currentLang = typeof localStorage !== 'undefined' ? localStorage.getItem('instadine_customer_lang') || 'en' : 'en';
                const localizedName = ((item as any)?.product?.translations?.[currentLang]?.name) || item.productName;

                return (
                  <div key={item.id} className="p-3 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold" style={{ color: 'var(--sf-primary, #ea580c)' }}>
                        {item.quantity}x
                      </span>
                      <div>
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {localizedName}
                        </span>
                        {localizedName !== item.productName && (
                          <span className="block text-[10px] text-zinc-400">({item.productName})</span>
                        )}
                        {item.notes && (
                          <p className="text-[10px] text-zinc-500 italic">Note: {item.notes}</p>
                        )}
                      </div>
                    </div>
                    <span className="font-bold text-zinc-900 dark:text-zinc-100">
                      {currencySymbol}
                      {formatMoney(item.totalPrice)}
                    </span>
                  </div>
                );
              })}

              {/* Total Calculation */}
              <div className="p-3 bg-zinc-50 dark:bg-zinc-800/40 space-y-1 text-xs">
                <div className="flex justify-between text-zinc-500">
                  <span>Subtotal</span>
                  <span>
                    {currencySymbol}
                    {formatMoney(order.subtotal)}
                  </span>
                </div>
                {Number(order.tax) > 0 && (
                  <div className="flex justify-between text-zinc-500">
                    <span>GST / Tax</span>
                    <span>
                      {currencySymbol}
                      {formatMoney(order.tax)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between font-extrabold text-sm text-zinc-900 dark:text-zinc-100 pt-1 border-t border-zinc-200 dark:border-zinc-700">
                  <span>Total Due</span>
                  <span>
                    {currencySymbol}
                    {totalDue}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Bottom Actions */}
        <div
          className="px-3.5 py-3 sm:p-4 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0"
          style={{
            backgroundColor: 'var(--sf-surface, #ffffff)',
            borderColor: 'var(--sf-border, #e4e4e7)',
          }}
        >
          <div className="flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto">
            <button
              onClick={() => loadStatus(true)}
              disabled={isRefreshing}
              className="flex items-center gap-1.5 text-xs font-semibold opacity-75 hover:opacity-100 transition-opacity cursor-pointer whitespace-nowrap"
              style={{ color: 'var(--sf-text, #18181b)' }}
            >
              <RotateCw className={`w-3.5 h-3.5 shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Update Status</span>
            </button>

            <button
              type="button"
              onClick={() => setShowReceipt(true)}
              className="sm:hidden px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs whitespace-nowrap"
              style={{
                backgroundColor: 'var(--sf-bg, #f8fafc)',
                borderColor: 'var(--sf-border, #e4e4e7)',
                color: 'var(--sf-text, #18181b)',
              }}
            >
              <Receipt className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--sf-primary, #ea580c)' }} />
              <span>Receipt</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setShowReceipt(true)}
              className="hidden sm:flex px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer items-center gap-1.5 shadow-2xs whitespace-nowrap"
              style={{
                backgroundColor: 'var(--sf-bg, #f8fafc)',
                borderColor: 'var(--sf-border, #e4e4e7)',
                color: 'var(--sf-text, #18181b)',
              }}
            >
              <Receipt className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--sf-primary, #ea580c)' }} />
              <span>Receipt</span>
            </button>
            <button
              onClick={() => {
                onClose();
                onOrderAgain();
              }}
              className="px-3 sm:px-4 py-2 rounded-xl text-xs font-bold text-zinc-700 dark:text-zinc-300 bg-zinc-200/70 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors cursor-pointer whitespace-nowrap text-center"
            >
              Order More
            </button>
            <button
              onClick={onClose}
              className="px-4 sm:px-5 py-2 rounded-xl text-xs font-bold shadow-md transition-transform active:scale-95 cursor-pointer whitespace-nowrap text-center"
              style={{
                backgroundColor: 'var(--sf-primary, #ea580c)',
                color: 'var(--sf-primary-contrast, #ffffff)',
              }}
            >
              Done
            </button>
          </div>
        </div>
      </div>

      {/* Customer Printable Digital Receipt Modal */}
      <CustomerReceiptModal
        isOpen={showReceipt}
        onClose={() => setShowReceipt(false)}
        order={order}
        currencySymbol={currencySymbol}
      />
    </div>
  );
};

