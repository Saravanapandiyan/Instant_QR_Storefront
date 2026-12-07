import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Clock, Coins, ImageOff, ImagePlus, Loader2, AlertTriangle, CheckCheck } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../lib/api-client';
import { getOwnerSocket, joinRoom } from '../../lib/socket';
import { useScope } from '../../hooks/useScope';
import { useAiImageEvents, useAiImageJobs } from './hooks';

interface BellNotification {
  id: string;
  type: 'ORDER_WAITING' | 'CREDITS_LOW' | 'CREDITS_EXHAUSTED' | 'AI_PHOTOS_DONE' | 'AI_PHOTOS_FAILED' | string;
  title: string;
  body: string;
  link: string;
  createdAt: string;
  unread: boolean;
}

const ICONS: Record<string, { icon: React.ElementType; tone: string }> = {
  ORDER_WAITING: { icon: Clock, tone: 'bg-primary/10 text-primary' },
  CREDITS_LOW: { icon: Coins, tone: 'bg-amber-500/10 text-amber-600' },
  CREDITS_EXHAUSTED: { icon: AlertTriangle, tone: 'bg-red-500/10 text-red-500' },
  AI_PHOTOS_DONE: { icon: ImagePlus, tone: 'bg-emerald-500/10 text-emerald-600' },
  AI_PHOTOS_FAILED: { icon: ImageOff, tone: 'bg-red-500/10 text-red-500' },
};

function timeAgo(iso: string) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });
}

/**
 * The bell: things that need attention for the restaurant chosen in the top bar —
 * orders still waiting, credits running low or out, AI dish photos ready or failed.
 * Live over the socket; opening it marks everything as read.
 * `listen` is false for a second copy on the same screen, so messages are not shown twice.
 */
export const NotificationsBell: React.FC<{ listen?: boolean }> = ({ listen = true }) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { restaurantId } = useScope();
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const { data } = useQuery({
    queryKey: ['notifications', restaurantId],
    enabled: Boolean(restaurantId),
    queryFn: () =>
      apiClient.get<{ items: BellNotification[]; unread: number }>(
        `/notifications?restaurantId=${encodeURIComponent(restaurantId)}`,
      ),
  });

  // AI photos still being made are shown at the top; finished ones arrive as notifications
  const aiJobs = useAiImageJobs(restaurantId, Boolean(restaurantId));
  const inProgress = aiJobs?.pendingProductIds.length ?? 0;
  useAiImageEvents(listen && restaurantId ? [restaurantId] : []);

  // New notifications arrive live; after a reconnect, reload in case one was missed
  useEffect(() => {
    if (!restaurantId || !listen) return;
    const socket = getOwnerSocket();
    const reload = () => void queryClient.invalidateQueries({ queryKey: ['notifications', restaurantId] });
    const release = joinRoom('restaurant', restaurantId);
    // Only this restaurant's notifications (the socket may be in other restaurants' rooms too)
    const onNotification = (event?: { restaurantId?: string }) => {
      if (event?.restaurantId && event.restaurantId !== restaurantId) return;
      reload();
    };
    // After a reconnect (joinRoom rejoins the room), reload in case one was missed
    const onConnect = () => reload();
    socket.on('notification:new', onNotification);
    socket.on('connect', onConnect);
    return () => {
      socket.off('notification:new', onNotification);
      socket.off('connect', onConnect);
      release();
    };
  }, [restaurantId, listen, queryClient]);

  useEffect(() => {
    if (!isOpen) return;
    const close = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setIsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setIsOpen(false);
    document.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  const unread = data?.unread ?? 0;

  const toggle = async () => {
    const opening = !isOpen;
    setIsOpen(opening);
    if (opening && unread > 0) {
      await apiClient.post('/notifications/seen', { restaurantId }).catch(() => undefined);
      // Keep the unread marks visible while the list is open; the dot goes away
      queryClient.setQueryData(['notifications', restaurantId], (old: typeof data) =>
        old ? { ...old, unread: 0 } : old,
      );
    }
  };

  const open = (n: BellNotification) => {
    setIsOpen(false);
    navigate(n.link);
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={isOpen}
        className="relative inline-flex items-center justify-center w-10 h-10 rounded-[8px] border border-border bg-surface text-muted hover:text-text hover:bg-surface-2 transition-colors cursor-pointer"
      >
        <Bell size={17} />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-white text-[10px] font-bold flex items-center justify-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed left-3 right-3 top-[3.75rem] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 max-h-[min(32rem,calc(100dvh-5rem))] flex flex-col rounded-2xl border border-border bg-surface shadow-2xl z-50 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
            <p className="text-sm font-bold text-text">Notifications</p>
            {data?.items.some((n) => n.unread) && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted">
                <CheckCheck size={14} /> Marked as read
              </span>
            )}
          </div>

          <div className="overflow-y-auto">
            {inProgress > 0 && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  navigate('/menu');
                }}
                className="w-full px-4 py-3 flex items-center gap-3 text-left border-b border-border bg-primary/5 cursor-pointer"
              >
                <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Loader2 size={18} className="animate-spin" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-text">
                    {inProgress} AI dish {inProgress === 1 ? 'photo' : 'photos'} being made
                  </span>
                  <span className="block text-xs text-muted">You'll be told here when they're ready.</span>
                </span>
              </button>
            )}

            {!data?.items.length && !inProgress && (
              <div className="px-4 py-8 text-center">
                <Bell size={22} className="mx-auto text-muted/50 mb-2" />
                <p className="text-sm font-semibold text-text">You're all caught up</p>
                <p className="text-xs text-muted mt-0.5">
                  Orders left waiting, low credits and finished AI photos show up here.
                </p>
              </div>
            )}

            {data?.items.map((n) => {
              const look = ICONS[n.type] || { icon: Bell, tone: 'bg-surface-2 text-muted' };
              const Icon = look.icon;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => open(n)}
                  className={`w-full px-4 py-3 flex items-start gap-3 text-left border-b border-border/60 last:border-b-0 hover:bg-surface-2 cursor-pointer ${
                    n.unread ? 'bg-primary/[0.04]' : ''
                  }`}
                >
                  <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${look.tone}`}>
                    <Icon size={18} />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="flex items-start justify-between gap-2">
                      <span className={`text-sm text-text leading-snug ${n.unread ? 'font-bold' : 'font-semibold'}`}>{n.title}</span>
                      {n.unread && <span className="mt-1.5 w-2 h-2 rounded-full bg-primary shrink-0" aria-label="Unread" />}
                    </span>
                    <span className="block text-xs text-muted leading-snug mt-0.5">{n.body}</span>
                    <span className="block text-[11px] text-muted/80 mt-1">{timeAgo(n.createdAt)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
