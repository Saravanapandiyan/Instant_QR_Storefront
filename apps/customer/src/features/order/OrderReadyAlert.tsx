import React, { useEffect, useState } from 'react';
import { BellRing, CheckCircle2, Loader2, ShieldAlert, X } from 'lucide-react';
import {
  currentPushToken,
  describePushProblem,
  enablePush,
  pushAvailability,
  unblockSteps,
  type PushAvailability,
} from '../../lib/push';

import { API_BASE } from '../../lib/apiBase';
const WORKER = { url: '/push-sw.js', scope: '/' };
const watchedKey = (orderId: string) => `iqr_push_watch_${orderId}`;
/** The pop-up asks once per order; the button below stays available */
const askedKey = (orderId: string) => `iqr_push_asked_${orderId}`;

async function watchOrder(orderId: string, token: string) {
  const res = await fetch(`${API_BASE}/push/orders/${encodeURIComponent(orderId)}/watch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // Tapping the notification brings the customer back to this page
    body: JSON.stringify({ token, link: `${window.location.pathname}${window.location.search}` }),
  });
  if (!res.ok) throw new Error('watch-failed');
  localStorage.setItem(watchedKey(orderId), '1');
}

/**
 * "Alert me when it's ready": a real push notification, so it arrives even when the customer
 * switches apps, locks the phone or closes the tab. The in-page sound keeps working as before.
 */
export const OrderReadyAlert: React.FC<{ orderId: string }> = ({ orderId }) => {
  const [availability, setAvailability] = useState<PushAvailability | null>(null);
  const [watching, setWatching] = useState(() => localStorage.getItem(watchedKey(orderId)) === '1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [popupOpen, setPopupOpen] = useState(false);

  // Like a location request: offer it by itself once, shortly after the tracking screen opens
  useEffect(() => {
    if (watching || availability === null) return;
    if (availability !== 'ready' && availability !== 'blocked') return;
    if (availability === 'ready' && Notification.permission === 'granted') return; // follows automatically
    if (sessionStorage.getItem(askedKey(orderId))) return;
    const t = window.setTimeout(() => {
      sessionStorage.setItem(askedKey(orderId), '1');
      setPopupOpen(true);
    }, 1200);
    return () => window.clearTimeout(t);
  }, [availability, watching, orderId]);

  const turnOn = async () => {
    setBusy(true);
    setError('');
    try {
      const token = await enablePush(WORKER);
      await watchOrder(orderId, token);
      setWatching(true);
      setPopupOpen(false);
    } catch (err: any) {
      setError(err?.message === 'watch-failed' ? 'Could not set the alert. Please try again.' : describePushProblem(err?.message || ''));
      setAvailability(await pushAvailability());
    } finally {
      setBusy(false);
    }
  };

  const popup = popupOpen && !watching && (
    <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/60 sm:p-4" onClick={() => setPopupOpen(false)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={availability === 'blocked' ? 'Notifications are blocked' : 'Get an alert when your order is ready'}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4"
      >
        <button
          type="button"
          onClick={() => setPopupOpen(false)}
          aria-label="Close"
          className="absolute top-3 right-3 w-10 h-10 rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
        <div className="w-12 h-12 rounded-2xl bg-[var(--sf-primary)]/10 text-[var(--sf-primary)] flex items-center justify-center">
          {availability === 'blocked' ? <ShieldAlert className="w-6 h-6" /> : <BellRing className="w-6 h-6" />}
        </div>
        {availability === 'blocked' ? (
          <>
            <div className="space-y-1">
              <h3 className="text-base font-bold">Notifications are blocked</h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-300">
                To get an alert when your food is ready, allow notifications for this site:
              </p>
            </div>
            <ol className="list-decimal pl-5 space-y-1.5 text-sm">
              {unblockSteps().map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <div className="flex gap-2">
              <button type="button" onClick={() => setPopupOpen(false)} className="flex-1 min-h-12 rounded-2xl border border-zinc-200 dark:border-zinc-700 text-sm font-semibold cursor-pointer">
                Not now
              </button>
              <button type="button" onClick={() => window.location.reload()} className="flex-[2] min-h-12 rounded-2xl bg-[var(--sf-primary)] text-[var(--sf-primary-contrast)] text-sm font-bold cursor-pointer">
                I've allowed it
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-1">
              <h3 className="text-base font-bold">Get an alert when it's ready?</h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-300">
                We'll notify you the moment your food is ready, even if you leave this page or lock your phone. Your
                browser will ask you to confirm.
              </p>
            </div>
            {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={() => setPopupOpen(false)} className="flex-1 min-h-12 rounded-2xl border border-zinc-200 dark:border-zinc-700 text-sm font-semibold cursor-pointer">
                Not now
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={turnOn}
                className="flex-[2] min-h-12 rounded-2xl bg-[var(--sf-primary)] hover:opacity-90 text-[var(--sf-primary-contrast)] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4" />}
                Allow notifications
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const a = await pushAvailability();
      if (cancelled) return;
      setAvailability(a);
      // Already allowed earlier: follow this order without asking again
      if (a === 'ready' && !watching && Notification.permission === 'granted') {
        const token = await currentPushToken(WORKER);
        if (token && !cancelled) {
          await watchOrder(orderId, token).then(() => setWatching(true)).catch(() => undefined);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  if (availability === null || availability === 'not-configured' || availability === 'unsupported') {
    return null;
  }

  // Plain http (for example a phone opening the computer's network address): browsers refuse alerts there
  if (availability === 'insecure') {
    return (
      <p className="p-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800/70 text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
        Keep this page open: it will ring when your order is ready. (Alerts after you leave the page need a secure
        https address.)
      </p>
    );
  }

  if (watching) {
    return (
      <div className="flex items-center gap-2 p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        You will get a notification when your order is ready, even if you leave this page.
      </div>
    );
  }

  if (availability === 'install-first') {
    return (
      <p className="p-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800/70 text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
        Keep this page open: it will ring when your order is ready. (On iPhone, alerts after you leave the page need this
        site added to the Home Screen.)
      </p>
    );
  }

  if (availability === 'blocked') {
    return (
      <>
        {popup}
        <button
          type="button"
          onClick={() => setPopupOpen(true)}
          className="w-full p-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800/70 text-xs text-left text-zinc-600 dark:text-zinc-300 leading-relaxed cursor-pointer"
        >
          Notifications are blocked, so keep this page open: it will ring when your order is ready.{' '}
          <span className="font-bold underline">How to allow them</span>
        </button>
      </>
    );
  }

  return (
    <div className="space-y-1.5">
      {popup}
      <button
        type="button"
        disabled={busy}
        onClick={turnOn}
        className="w-full min-h-12 px-4 rounded-2xl bg-[var(--sf-primary)] hover:opacity-90 text-[var(--sf-primary-contrast)] text-sm font-bold flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4" />}
        Alert me when it's ready
      </button>
      {error && !popupOpen && <p className="text-xs text-red-600 dark:text-red-400 px-1">{error}</p>}
    </div>
  );
};
