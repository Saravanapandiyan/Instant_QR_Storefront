import React, { useEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';

const TRIGGER = 70; // px the finger has to pull before letting go refreshes

/**
 * Phones: pull the page down from the very top to refresh it, like most apps.
 * Pages that load orders themselves listen for 'instadine:orders_updated'; everything else reloads its queries.
 */
export const PullToRefresh: React.FC = () => {
  const queryClient = useQueryClient();
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const start = useRef<{ y: number; x: number } | null>(null);
  const pullRef = useRef(0);

  useEffect(() => {
    // Our own pull replaces the browser's, which would reload the whole app
    const root = document.documentElement;
    const previous = root.style.overscrollBehaviorY;
    root.style.overscrollBehaviorY = 'contain';

    const onStart = (e: TouchEvent) => {
      if (refreshing || window.scrollY > 0 || e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      // Not inside popups, the side menu or anything that scrolls on its own
      if (target?.closest('[role="dialog"], aside, [data-no-pull]')) return;
      let el: HTMLElement | null = target;
      while (el && el !== document.body) {
        if (el.scrollTop > 0) return;
        el = el.parentElement;
      }
      start.current = { y: e.touches[0].clientY, x: e.touches[0].clientX };
    };
    const onMove = (e: TouchEvent) => {
      if (!start.current) return;
      const dy = e.touches[0].clientY - start.current.y;
      const dx = Math.abs(e.touches[0].clientX - start.current.x);
      if (dy <= 0 || dx > dy || window.scrollY > 0) {
        start.current = null;
        pullRef.current = 0;
        setPull(0);
        return;
      }
      // Resistance, so it feels like pulling an elastic
      const distance = Math.min(110, dy * 0.5);
      pullRef.current = distance;
      setPull(distance);
    };
    const onEnd = async () => {
      if (!start.current) return;
      start.current = null;
      const reached = pullRef.current >= TRIGGER;
      pullRef.current = 0;
      setPull(0);
      if (!reached) return;
      setRefreshing(true);
      window.dispatchEvent(new CustomEvent('instadine:orders_updated'));
      try {
        await queryClient.invalidateQueries();
      } finally {
        setTimeout(() => setRefreshing(false), 400);
      }
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      root.style.overscrollBehaviorY = previous;
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, [queryClient, refreshing]);

  const visible = refreshing || pull > 4;
  if (!visible) return null;
  const offset = refreshing ? 64 : 8 + pull;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={refreshing ? 'Refreshing' : pull >= TRIGGER ? 'Release to refresh' : 'Pull to refresh'}
      className="lg:hidden fixed left-1/2 z-40 -translate-x-1/2 w-10 h-10 rounded-full bg-surface border border-border shadow-lg flex items-center justify-center pointer-events-none"
      style={{ top: offset, transition: pull ? 'none' : 'top 150ms ease-out' }}
    >
      <RotateCw
        className={`w-[18px] h-[18px] ${pull >= TRIGGER || refreshing ? 'text-primary' : 'text-muted'} ${refreshing ? 'animate-spin' : ''}`}
        style={refreshing ? undefined : { transform: `rotate(${pull * 3}deg)` }}
      />
    </div>
  );
};
