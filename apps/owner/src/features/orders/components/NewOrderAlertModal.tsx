import React from 'react';
import { Bell, Utensils, ShoppingBag, X, ChefHat, VolumeX, Volume2, Banknote, Smartphone } from 'lucide-react';
import { useAudioStatus } from '../../../hooks/useAudioStatus';
import { useSoundMuted } from '../../../hooks/useSoundMuted';
import { playOrderChimeOnce, unlockAudio } from '../../../lib/audioAlert';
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
  const audio = useAudioStatus();
  const [muted] = useSoundMuted();

  if (!order) return null;
  // Phones and Safari allow sound only after a tap: offer that tap inside the alert
  const soundBlocked = audio === 'blocked' && !muted;

  const isCash = order.paymentMethod === 'CASH' || (order.paymentMethod as string) === 'CASH_ON_COUNTER';

  const where =
    order.orderType === 'DINE_IN' ? tableLabel(order.tableNumber) : order.orderType === 'TAKEAWAY' ? 'Takeaway' : null;
  const itemCount = order.items.reduce((sum, item) => sum + (item.quantity || 0), 0);

  const paid = order.paymentStatus === 'PAID';

  return (
    <>
      {/* Phones: dim the page behind the pop-up so the order gets full attention */}
      <div className="md:hidden fixed inset-0 z-[90] bg-black/55" onClick={onSilence} aria-hidden="true" />
      <aside
        role="alertdialog"
        aria-label={`New order #${order.orderNumber}`}
        className="fixed z-[90] left-3 right-3 top-1/2 -translate-y-1/2 mx-auto max-w-sm md:left-auto md:top-6 md:right-6 md:translate-y-0 md:w-96 md:max-w-none max-h-[88dvh] bg-surface rounded-3xl shadow-2xl overflow-hidden flex flex-col ring-1 ring-black/5 md:border-2 md:border-primary"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header: brand colour */}
        <div className="shrink-0 bg-primary text-on-primary px-4 py-3 flex items-center gap-3">
          <span className="relative w-10 h-10 rounded-2xl bg-on-primary/15 flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5 text-on-primary" />
            <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-on-primary animate-ping" aria-hidden="true" />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-on-primary/80 leading-none">New order</p>
            <h3 className="text-2xl font-black text-on-primary leading-tight">#{order.orderNumber}</h3>
          </div>
          <button
            type="button"
            onClick={onSilence}
            aria-label="Silence and close"
            title="Silence and close"
            className="w-10 h-10 -mr-1 shrink-0 rounded-xl text-on-primary hover:bg-on-primary/15 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {soundBlocked && (
          <button
            type="button"
            onClick={async () => {
              if (await unlockAudio()) playOrderChimeOnce();
            }}
            className="shrink-0 w-full px-4 py-2 bg-amber-400 text-black text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Volume2 className="w-4 h-4 shrink-0" />
            Sound is off · tap to turn on
          </button>
        )}

        {/* Body: who, how it is paid, what */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-base font-bold text-text break-words leading-snug">{order.customerName || 'Walk-in customer'}</p>
              {order.customerPhone && (
                <a href={`tel:${order.customerPhone}`} className="text-xs text-muted font-mono hover:text-primary">
                  {order.customerPhone}
                </a>
              )}
            </div>
            {where && (
              <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary-soft text-primary-soft-text font-bold text-xs">
                {order.orderType === 'DINE_IN' ? <Utensils className="w-3.5 h-3.5" /> : <ShoppingBag className="w-3.5 h-3.5" />}
                {where}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs">
            {isCash ? (
              <Banknote className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            ) : (
              <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <span className="font-semibold text-text">{isCash ? 'Cash at the counter' : 'UPI / online'}</span>
            <span
              className={`ml-auto shrink-0 px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                paid ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
              }`}
            >
              {paid ? 'Paid' : 'Not paid'}
            </span>
          </div>

          <div className="rounded-2xl bg-surface-2/70 border border-border/70 px-3 py-1 divide-y divide-border/60">
            {order.items.map((item) => (
              <div key={item.id} className="py-2 flex items-start gap-2 text-sm">
                <span className="font-mono font-black text-primary shrink-0">{item.quantity}×</span>
                <div className="min-w-0 flex-1">
                  <span className="font-semibold text-text break-words">{item.product?.name || item.productName}</span>
                  {item.notes && <p className="text-xs text-muted italic mt-0.5">“{item.notes}”</p>}
                </div>
                <span className="text-xs font-mono text-muted shrink-0 pt-0.5">{formatPrice(item.totalPrice)}</span>
              </div>
            ))}
          </div>

          {order.orderNotes && (
            <p className="px-3 py-2 rounded-xl bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300">
              <span className="font-bold">Note: </span>
              {order.orderNotes}
            </p>
          )}
        </div>

        {/* Total and actions: always visible */}
        <div className="shrink-0 px-4 pt-3 pb-4 border-t border-border space-y-3">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-semibold text-muted">
              {itemCount} {itemCount === 1 ? 'item' : 'items'} · Total
            </span>
            <span className="text-xl font-black text-text font-mono">{formatPrice(order.totalAmount)}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSilence}
              aria-label="Silence"
              title="Silence"
              className="h-12 px-3.5 min-[380px]:px-4 rounded-xl border border-border bg-surface-2 text-sm font-bold text-text hover:bg-border/60 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <VolumeX className="w-4 h-4" />
              {/* Narrow phones: icon only, so "Accept order" stays on one line */}
              <span className="hidden min-[380px]:inline">Silence</span>
            </button>
            <button
              type="button"
              onClick={() => onAccept(order)}
              className="h-12 flex-1 px-4 rounded-xl text-sm font-bold whitespace-nowrap bg-primary hover:bg-primary-hover text-on-primary shadow-xs flex items-center justify-center gap-1.5 transition-transform active:scale-95 cursor-pointer"
            >
              <ChefHat className="w-4 h-4" />
              Accept order
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
