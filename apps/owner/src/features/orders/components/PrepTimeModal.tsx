import React, { useState, useRef, useCallback } from 'react';
import { ChefHat, Clock, Banknote, Smartphone, CheckCircle2 } from 'lucide-react';
import { Button, Sheet } from '../../../components/ui';
import type { Order } from '../api/ordersApi';
import { useCurrencyStore } from '../../../store/useCurrencyStore';

interface PrepTimeModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: Order | null;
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
  if (!isOpen || !order) return null;

  const isUpi = order.paymentMethod === 'UPI';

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
    await onConfirm(order.id, finalMinutes, 'PAID');
    onClose();
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={handleSheetClose}
      title={`Accept Order #${order.orderNumber}`}
      size="md"
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={isSubmitting}
            className="h-11 md:h-8"
          >
            Cancel
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={handleSubmit}
            isLoading={isSubmitting}
            className="flex items-center gap-1.5 shadow-xs h-11 md:h-8 flex-1 md:flex-none"
          >
            <ChefHat className="w-4 h-4" />
            <span>Accept & Send to Kitchen ({isCustom ? customMinutes || '15' : selectedMinutes}m)</span>
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Order summary */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0">
            <ChefHat className="w-5 h-5" />
          </div>
          <p className="text-xs text-muted">
            {order.orderType === 'DINE_IN' && <>Table {order.tableNumber || '-'} &bull; </>}
            {order.customerName} &bull; <span className="font-bold text-text">{formatPrice(order.totalAmount)}</span>
          </p>
        </div>

        {/* Payment Verification Selector */}
        <div className="p-3.5 rounded-2xl bg-surface-2 border border-border space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold text-text">
            <div className="flex items-center gap-1.5">
              {isUpi ? (
                <Smartphone className="w-4 h-4 text-indigo-500" />
              ) : (
                <Banknote className="w-4 h-4 text-emerald-500" />
              )}
              <span>Customer Payment Mode: {isUpi ? 'UPI Online' : 'Cash on Counter'}</span>
            </div>
            <span className="font-extrabold text-primary">{formatPrice(order.totalAmount)}</span>
          </div>

          <div className="p-2.5 rounded-xl border border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
            <div className="min-w-0">
              <div className="truncate">{isUpi ? 'UPI Verified' : 'Cash Received'}</div>
              <div className="text-[10px] font-normal opacity-80">
                {isUpi ? 'Soundbox / App alert' : 'Collected in register'}. The order is marked as paid when you accept it.
              </div>
            </div>
          </div>
        </div>

        {/* 1 Credit Notice */}
        <div className="p-3 rounded-xl bg-primary/5 border border-primary/20 flex items-center gap-2 text-xs text-text">
                    <span>Accepting this order deducts <strong>1 order credit</strong> from your restaurant balance.</span>
        </div>

        {/* Preparation Time Selection */}
        <div className="space-y-2.5">
          <label className="text-xs font-bold text-text flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-muted" />
            <span>Select Kitchen Prep Duration</span>
          </label>

          {/* Quick Preset Buttons */}
          <div className="grid grid-cols-5 gap-2">
            {PRESET_TIMES.map((mins) => {
              const isSelected = !isCustom && selectedMinutes === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => handleSelectPreset(mins)}
                  className={`py-2 px-1 min-h-10 md:min-h-0 rounded-xl text-xs font-bold transition-all text-center border cursor-pointer ${
                    isSelected
                      ? 'bg-primary text-on-primary border-primary shadow-xs'
                      : 'bg-surface-2 border-border text-text hover:bg-border'
                  }`}
                >
                  {mins}m
                </button>
              );
            })}
          </div>

          {/* Custom Minutes Input */}
          <div className="pt-0.5">
            <div
              onClick={() => setIsCustom(true)}
              className={`flex items-center gap-2 p-2 min-h-11 md:min-h-0 rounded-xl border transition-colors cursor-pointer ${
                isCustom
                  ? 'border-primary ring-1 ring-primary/20 bg-surface'
                  : 'border-border bg-surface-2 text-muted hover:text-text'
              }`}
            >
              <input
                type="radio"
                name="prepType"
                checked={isCustom}
                onChange={() => setIsCustom(true)}
                className="accent-primary"
              />
              <span className="text-xs font-semibold text-text">Custom duration:</span>
              <input
                type="number"
                min="1"
                max="180"
                placeholder="25"
                disabled={!isCustom}
                value={customMinutes}
                onChange={(e) => handleCustomChange(e.target.value)}
                className="w-16 px-2 py-0.5 bg-surface border border-border rounded-lg text-xs font-bold text-text focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
              />
              <span className="text-xs text-muted">minutes</span>
            </div>
          </div>
        </div>

      </div>
    </Sheet>
  );
};
