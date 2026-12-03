import React, { useEffect, useState } from 'react';
import { BellRing, ShieldAlert, Smartphone } from 'lucide-react';
import { Sheet, toast } from '../ui';
import { useStaffPush } from '../../hooks/useStaffPush';
import { unblockSteps } from '../../lib/push';
import { InstallAppButton } from '../common/InstallAppButton';

const LATER_KEY = 'instadine-push-prompt-later';
const LATER_FOR_MS = 24 * 60 * 60 * 1000;

/**
 * Like an app asking for location: when new-order alerts are not on for this device,
 * a pop-up offers to turn them on. Its button opens the browser's own permission prompt
 * (browsers only allow that after a tap). Blocked or iPhone-not-installed get the steps instead.
 */
export const PushPrompt: React.FC = () => {
  const { availability, enabled, busy, enable } = useStaffPush();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (enabled || availability === null) return;
    if (!['ready', 'blocked', 'install-first'].includes(availability)) return;
    const later = Number(localStorage.getItem(LATER_KEY) || 0);
    if (Date.now() - later < LATER_FOR_MS) return;
    // Let the page settle first, and never cover a new-order alert
    let t = 0;
    const tryOpen = () => {
      if (document.querySelector('[role="alertdialog"]')) {
        t = window.setTimeout(tryOpen, 5000);
        return;
      }
      setOpen(true);
    };
    t = window.setTimeout(tryOpen, 2000);
    return () => window.clearTimeout(t);
  }, [availability, enabled]);

  const later = () => {
    localStorage.setItem(LATER_KEY, String(Date.now()));
    setOpen(false);
  };

  if (!open || enabled) return null;

  const title =
    availability === 'blocked'
      ? 'Notifications are blocked'
      : availability === 'install-first'
        ? 'Install the app for order alerts'
        : 'Turn on order alerts';

  return (
    <Sheet
      isOpen={open}
      onClose={later}
      title={title}
      size="sm"
      footer={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={later}
            className="flex-1 min-h-11 rounded-xl border border-border text-sm font-semibold text-text cursor-pointer"
          >
            Later
          </button>
          {availability === 'ready' && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                const result = await enable();
                (result.ok ? toast.success : toast.error)(result.message);
                if (result.ok) setOpen(false);
              }}
              className="flex-[2] min-h-11 rounded-xl bg-primary text-white text-sm font-bold cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Turning on…' : 'Allow notifications'}
            </button>
          )}
          {availability === 'blocked' && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex-[2] min-h-11 rounded-xl bg-primary text-white text-sm font-bold cursor-pointer"
            >
              I've allowed it
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
          {availability === 'blocked' ? (
            <ShieldAlert className="w-6 h-6" />
          ) : availability === 'install-first' ? (
            <Smartphone className="w-6 h-6" />
          ) : (
            <BellRing className="w-6 h-6" />
          )}
        </div>

        {availability === 'ready' && (
          <p className="text-sm text-text leading-relaxed">
            Get an alert for every new order, even when this app is closed or you are using another app. Your browser
            will ask you to confirm.
          </p>
        )}

        {availability === 'blocked' && (
          <>
            <p className="text-sm text-text leading-relaxed">
              This browser was told not to show notifications for this site, so it cannot ask again. To get new-order
              alerts:
            </p>
            <ol className="list-decimal pl-5 space-y-1.5 text-sm text-text">
              {unblockSteps().map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </>
        )}

        {availability === 'install-first' && (
          <>
            <p className="text-sm text-text leading-relaxed">
              On iPhone and iPad, alerts only work in the installed app. Add it to your Home Screen, open it from
              there and turn on notifications in the menu.
            </p>
            <InstallAppButton variant="card" label="How to install" />
          </>
        )}
      </div>
    </Sheet>
  );
};
