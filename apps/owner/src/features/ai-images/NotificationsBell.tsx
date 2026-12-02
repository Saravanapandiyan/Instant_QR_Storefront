import React, { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { aiImagesApi, type AiImageJobSummary } from './aiImagesApi';
import { useAiImageEvents, useAiImageJobs } from './hooks';

const describe = (job: AiImageJobSummary): string => {
  if (job.pending > 0) return `${job.pending} AI photo(s) being created.`;
  const parts = [];
  if (job.done) parts.push(`${job.done} photo(s) added`);
  if (job.failed) parts.push(`${job.failed} failed`);
  if (job.skipped) parts.push(`${job.skipped} skipped`);
  return parts.join(', ') || 'Finished';
};

/** `listen` is false for the second (mobile) copy so toasts are not shown twice */
export const NotificationsBell: React.FC<{ listen?: boolean }> = ({ listen = true }) => {
  const queryClient = useQueryClient();
  const data = useAiImageJobs();
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pending = data?.pendingProductIds.length ?? 0;
  const previousPending = useRef(pending);

  useAiImageEvents(listen ? [...new Set(data?.jobs.map((j) => j.restaurantId) || [])] : []);

  // Polling fallback: refresh dishes when pending photos finish without a socket event
  useEffect(() => {
    if (pending < previousPending.current) void queryClient.invalidateQueries();
    previousPending.current = pending;
  }, [pending]);

  useEffect(() => {
    if (!isOpen) return;
    const close = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [isOpen]);

  const toggle = async () => {
    setIsOpen(!isOpen);
    if (!isOpen && data?.unread) {
      await aiImagesApi.markSeen();
      void queryClient.invalidateQueries({ queryKey: ['ai-image-jobs'] });
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label="View notifications"
        aria-expanded={isOpen}
        className="relative inline-flex items-center justify-center w-10 h-10 rounded-[8px] border border-border bg-surface text-muted hover:text-text hover:bg-surface-2 transition-colors cursor-pointer"
      >
        <Bell size={17} />
        {Boolean(data?.unread) && <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-primary" />}
      </button>

      {isOpen && (
        <div className="fixed left-3 right-3 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 max-h-96 overflow-y-auto rounded-[12px] border border-border bg-surface shadow-2xl z-50">
          <p className="px-3 py-2 border-b border-border text-xs font-bold text-text">Notifications</p>
          {!data?.jobs.length && <p className="p-3 text-xs text-muted">No notifications yet.</p>}
          {data?.jobs.map((job) => (
            <div key={job.id} className="px-3 py-2 border-b border-border/60 text-xs">
              <p className="font-semibold text-text">{job.restaurantName}</p>
              <p className="text-muted">{describe(job)}</p>
              <p className="text-[10px] text-muted/70">{new Date(job.createdAt).toLocaleString()}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
