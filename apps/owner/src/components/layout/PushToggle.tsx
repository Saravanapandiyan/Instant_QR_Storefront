import React from 'react';
import { BellRing, BellOff } from 'lucide-react';
import { useStaffPush } from '../../hooks/useStaffPush';
import { describePushProblem } from '../../lib/push';
import { toast } from '../ui';

/** "Notifications" switch: new-order alerts on this device, even when the app is closed */
export const PushToggle: React.FC<{ className?: string; compact?: boolean }> = ({ className = '', compact }) => {
  const { availability, enabled, busy, enable, disable } = useStaffPush();
  if (availability === null || availability === 'not-configured') return null;

  const unavailable = !enabled && availability !== 'ready';
  const onClick = async () => {
    if (unavailable) {
      toast.info(describePushProblem(availability));
      return;
    }
    const result = enabled ? await disable() : await enable();
    (result.ok ? toast.success : toast.error)(result.message);
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label="Notifications for new orders"
      disabled={busy}
      onClick={onClick}
      className={`w-full flex items-center gap-3 text-left cursor-pointer disabled:opacity-60 ${className}`}
    >
      {enabled ? (
        <BellRing size={compact ? 15 : 18} className="text-primary shrink-0" />
      ) : (
        <BellOff size={compact ? 15 : 18} className="text-muted shrink-0" />
      )}
      <span className="flex-1 min-w-0">
        <span className="block">Notifications</span>
        {unavailable && (
          <span className="block text-[11px] text-muted leading-snug">
            {availability === 'install-first'
              ? 'Add to Home Screen first'
              : availability === 'blocked'
                ? 'Blocked in browser settings'
                : 'Not available here'}
          </span>
        )}
      </span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${
          enabled ? 'bg-emerald-600' : 'bg-neutral-300 dark:bg-neutral-700'
        } ${unavailable ? 'opacity-50' : ''}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
            enabled ? 'translate-x-5' : ''
          }`}
        />
      </span>
    </button>
  );
};
