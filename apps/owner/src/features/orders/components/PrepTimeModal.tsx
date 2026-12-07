import React, { useState, useRef, useCallback, useEffect } from 'react';
import { ChefHat, Clock, Banknote, Smartphone, CheckCircle2 } from 'lucide-react';
import { Button, Sheet } from '../../../components/ui';
import type { Order } from '../api/ordersApi';
import { useCurrencyStore } from '../../../store/useCurrencyStore';
import { tableLabel } from '../../../lib/utils';

interface PrepTimeModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: Order | null;
  /** Must reject when accepting failed: the modal then stays open and shows the error */
  onConfirm: (orderId: string, prepTimeMinutes: number, paymentStatus?: string) => Promise<void>;
  isSubmitting: boolean;
}

const PRESET_TIMES = [10, 15, 20, 30, 45];

export const PrepTimeModal: React.FC<PrepTimeModalProps> = ({
  isOpen,
  onClose,
  order,
  onConfirm,
  isSubmitting,
}) => {
  const { formatPrice } = useCurrencyStore();
  const [selectedMinutes, setSelectedMinutes] = useState<number>(15);
  const [customMinutes, setCustomMinutes] = useState<string>('');
  const [isCustom, setIsCustom] = useState<boolean>(false);
  // Stable close handler for Sheet (it refocuses its panel when onClose changes,
  // which would steal focus from the custom minutes input on every keystroke).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const handleSheetClose = useCallback(() => closeRef.current(), []);
  const [error, setError] = useState<string | null>(null);
  // A different order (or reopening) starts without the last error
  useEffect(() => {
    setError(null);
  }, [order?.id, isOpen]);
  if (!isOpen || !order) return null;

  const isUpi = order.paymentMethod === 'UPI';
  const isOnline = order.paymentMethod === 'STRIPE';

  const handleSelectPreset = (mins: number) => {
    setSelectedMinutes(mins);
    setIsCustom(false);
  };

  const handleCustomChange = (val: string) => {
    setCustomMinutes(val);
    const parsed = parseInt(val, 10);
    if (!isNaN(parsed) && parsed > 0) {
      setSelectedMinutes(parsed);
    }
  };

  const handleSubmit = async () => {
    const finalMinutes = isCustom
      ? Math.max(1, parseInt(customMinutes, 10) || 15)
      : selectedMinutes;
    setError(null);
    try {
      await onConfirm(order.id, finalMinutes, 'PAID');
    } catch (err: any) {
      // Keep the modal open so the order can be accepted again
      setError(err?.message || 'Could not accept the order. Please try again.');
      return;
    }
    onClose();
  };

  const minutes = isCustom ? Math.max(1, parseInt(customMinutes, 10) || 15) : selectedMinutes;
  const stepCustom = (delta: number) => {
    const next = Math.min(180, Math.max(1, (parseInt(customMinutes, 10) || 15) + delta));
    setIsCustom(true);
    handleCustomChange(String(next));
  };
  const where = order.orderType === 'DINE_IN' ? tableLabel(order.tableNumber) : 'Takeaway';
  const chip = (active: boolean) =>
    `h-11 rounded-xl text-sm font-bold border transition-colors cursor-pointer ${
      active ? 'bg-primary text-on-primary border-primary shadow-xs' : 'bg-surface-2 border-border text-text hover:bg-border'
    }`;

  return (
    <Sheet
      placement="center"
      isOpen={isOpen}
      onClose={handleSheetClose}
      title={`Accept order #${order.orderNumber}`}
      size="sm"
      footer={
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSubmitting} className="h-12 md:h-10 px-4">
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleSubmit}
            isLoading={isSubmitting}
            className="h-12 md:h-10 flex-1 justify-center gap-1.5 text-sm font-bold whitespace-nowrap"
          >
            <ChefHat className="w-4 h-4 shrink-0" />
            Accept · {minutes} min
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {/* The order and how it is paid */}
        <div className="rounded-2xl border border-border bg-surface-2/60 px-3 py-2.5 space-y-1.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-text break-words">{order.customerName || 'Walk-in customer'}</p>
              <p className="text-xs text-muted">{where}</p>
            </div>
            <span className="text-base font-black text-text font-mono shrink-0">{formatPrice(order.totalAmount)}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
            {isUpi ? <Smartphone className="w-4 h-4 shrink-0" /> : <Banknote className="w-4 h-4 shrink-0" />}
            <span className="font-semibold">{isUpi ? 'UPI' : isOnline ? 'Online' : 'Cash'}</span>
            <span className="text-muted truncate">· paid on accept</span>
            <CheckCircle2 className="w-4 h-4 shrink-0 ml-auto" />
          </div>
        </div>

        {/* How long the kitchen needs */}
        <div className="space-y-2">
          <p className="text-xs font-bold text-text flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-muted" />
            Ready in
          </p>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Preparation time">
            {PRESET_TIMES.map((mins) => (
              <button
                key={mins}
                type="button"
                role="radio"
                aria-checked={!isCustom && selectedMinutes === mins}
                onClick={() => handleSelectPreset(mins)}
                className={chip(!isCustom && selectedMinutes === mins)}
              >
                {mins} min
              </button>
            ))}
            <button type="button" role="radio" aria-checked={isCustom} onClick={() => setIsCustom(true)} className={chip(isCustom)}>
              Other
            </button>
          </div>

          {isCustom && (
            <div className="flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => stepCustom(-5)}
                aria-label="5 minutes less"
                className="w-11 h-11 rounded-xl border border-border bg-surface-2 text-lg font-bold text-text cursor-pointer"
              >
                −
              </button>
              <label className="flex items-baseline gap-1.5">
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="180"
                  placeholder="25"
                  autoFocus
                  value={customMinutes}
                  onChange={(e) => handleCustomChange(e.target.value)}
                  aria-label="Minutes"
                  className="w-20 h-11 text-center bg-surface border border-primary rounded-xl text-lg font-bold text-text focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                <span className="text-sm text-muted">min</span>
              </label>
              <button
                type="button"
                onClick={() => stepCustom(5)}
                aria-label="5 minutes more"
                className="w-11 h-11 rounded-xl border border-border bg-surface-2 text-lg font-bold text-text cursor-pointer"
              >
                +
              </button>
            </div>
          )}
        </div>

        {error && (
          <p role="alert" className="text-xs font-semibold text-danger bg-danger/10 border border-danger/20 rounded-xl px-3 py-2">
            {error}
          </p>
        )}

        <p className="text-[11px] text-muted text-center">Accepting uses 1 order credit.</p>
      </div>
    </Sheet>
  );
};
