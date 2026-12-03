import React from 'react';
import { Bell, Utensils, ShoppingBag, X, ChefHat, VolumeX, Banknote, Smartphone } from 'lucide-react';
import type { Order } from '../api/ordersApi';
import { useCurrencyStore } from '../../../store/useCurrencyStore';
import { tableLabel } from '../../../lib/utils';

interface NewOrderAlertModalProps {
  order: Order | null;
  onSilence: () => void;
  onAccept: (order: Order) => void;
}

export const NewOrderAlertModal: React.FC<NewOrderAlertModalProps> = ({
  order,
  onSilence,
  onAccept,
}) => {
  const { formatPrice } = useCurrencyStore();

  if (!order) return null;

  const isCash = order.paymentMethod === 'CASH' || (order.paymentMethod as string) === 'CASH_ON_COUNTER';

  const where =
    order.orderType === 'DINE_IN' ? tableLabel(order.tableNumber) : order.orderType === 'TAKEAWAY' ? 'Takeaway' : null;
  const itemCount = order.items.reduce((sum, item) => sum + (item.quantity || 0), 0);

  return (
    <>
      {/* Phones: dim the page behind the sheet so the order gets full attention */}
      <div className="md:hidden fixed inset-0 z-50 bg-black/50" onClick={onSilence} aria-hidden="true" />
      <aside
        role="alertdialog"
        aria-label={`New order #${order.orderNumber}`}
        className="fixed z-50 inset-x-0 bottom-0 md:inset-x-auto md:bottom-auto md:top-6 md:right-6 w-full md:w-[calc(100vw-2rem)] md:max-w-md max-h-[88dvh] bg-surface border-t-2 md:border-2 border-orange-600 rounded-t-3xl md:rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in slide-in-from-bottom-4 md:slide-in-from-top-4 fade-in duration-300 md:ring-4 md:ring-orange-600/20"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header: deep orange with white text in light and dark mode */}
        <div className="shrink-0 bg-orange-600 text-white px-4 pt-3 pb-3.5 space-y-1.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0 animate-bounce">
              <Bell className="w-[18px] h-[18px] text-white" />
            </div>
            <h3 className="flex-1 min-w-0 text-lg font-black text-white leading-tight">
              New order #{order.orderNumber}
            </h3>
            <button
              type="button"
              onClick={onSilence}
              aria-label="Silence and close"
              title="Silence / Dismiss Alert"
              className="w-10 h-10 -mr-1 shrink-0 rounded-xl text-white hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-white">
            <span className="text-base font-bold break-words">{order.customerName || 'Walk-in Customer'}</span>
            {order.customerPhone && (
              <span className="text-xs font-semibold text-white/85 font-mono">{order.customerPhone}</span>
            )}
            {where && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/20 text-white font-bold text-xs">
                {order.orderType === 'DINE_IN' ? <Utensils className="w-3 h-3" /> : <ShoppingBag className="w-3 h-3" />}
                {where}
              </span>
            )}
          </div>
        </div>

        {/* Body: payment, dishes and total */}
        <div className="flex-1 min-h-0 p-4 space-y-3 overflow-y-auto">
          <div
            className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
              isCash
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {isCash ? (
                <Banknote className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              ) : (
                <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              <div className="min-w-0">
                <span className="font-bold text-xs">{isCash ? 'Cash at the counter' : 'UPI / online payment'}</span>
                <p className="text-[11px] opacity-80 mt-0.5">
                  {isCash ? 'Collect payment at the cashier desk' : 'Customer paid or sent a UPI payment'}
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                order.paymentStatus === 'PAID'
                  ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
              }`}
            >
              {order.paymentStatus === 'PAID' ? 'Paid' : 'Not paid'}
            </span>
          </div>

          <div className="rounded-xl border border-border bg-surface-2/50 divide-y divide-border/60 overflow-hidden text-sm">
            <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-muted bg-surface-2">
              {itemCount} {itemCount === 1 ? 'item' : 'items'}
            </div>
            {order.items.map((item) => (
              <div key={item.id} className="px-3 py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="font-mono font-black text-primary mr-1.5">{item.quantity}×</span>
                  <span className="font-bold text-text break-words">{item.product?.name || item.productName}</span>
                  {item.notes && <p className="text-xs text-muted italic mt-0.5">Note: "{item.notes}"</p>}
                </div>
                <span className="font-semibold text-text shrink-0 text-xs font-mono pt-0.5">
                  {formatPrice(item.totalPrice)}
                </span>
              </div>
            ))}
          </div>

          {order.orderNotes && (
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300">
              <span className="font-bold">Instructions: </span>
              <span className="italic">"{order.orderNotes}"</span>
            </div>
          )}

          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold text-muted uppercase">Total</span>
            <span className="text-lg font-black text-text font-mono">{formatPrice(order.totalAmount)}</span>
          </div>
        </div>

        {/* Actions: always visible */}
        <div className="shrink-0 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:pb-3 bg-surface-2 border-t border-border flex items-center gap-2">
          <button
            type="button"
            onClick={onSilence}
            className="flex-1 md:flex-none min-h-12 md:min-h-0 px-3 py-2 rounded-xl border border-border md:border-0 text-sm md:text-xs font-bold text-text md:text-muted hover:text-text hover:bg-border/60 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <VolumeX className="w-4 h-4 md:w-3.5 md:h-3.5" />
            <span>Silence</span>
          </button>
          <button
            type="button"
            onClick={() => onAccept(order)}
            className="flex-[2] md:flex-none md:ml-auto min-h-12 md:min-h-0 px-4 py-2 rounded-xl text-sm md:text-xs font-bold bg-orange-600 hover:bg-orange-700 text-white shadow-xs flex items-center justify-center gap-1.5 transition-transform active:scale-95 cursor-pointer"
          >
            <ChefHat className="w-4 h-4 md:w-3.5 md:h-3.5" />
            <span className="md:hidden">Accept order</span>
            <span className="hidden md:inline">Accept & Set Prep Time</span>
          </button>
        </div>
      </aside>
    </>
  );
};
