import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { useBodyScrollLock } from '../../../hooks/useBodyScrollLock';

export interface SheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  /** Stays visible at the bottom while the content scrolls (buttons) */
  footer?: React.ReactNode;
  /** Width of the centred dialog on larger screens */
  size?: 'sm' | 'md' | 'lg';
  /** 'center': a centred dialog on phones too (for urgent pop-ups such as a new order) */
  placement?: 'bottom' | 'center';
}

/**
 * On phones: a sheet that slides up from the bottom. On larger screens: a centred dialog.
 * The content scrolls, the footer stays put, Escape and the backdrop close it.
 */
export const Sheet: React.FC<SheetProps> = ({ isOpen, onClose, title, children, footer, size = 'md', placement = 'bottom' }) => {
  const centered = placement === 'center';
  const panel = useRef<HTMLDivElement>(null);
  useBodyScrollLock(isOpen);

  // Callers often pass an inline onClose; keep the latest one without re-running the effect
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    // Focus once when it opens, so typing in a field is never interrupted
    panel.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div className={cn('fixed inset-0 z-[80] flex justify-center md:items-center md:p-4', centered ? 'items-center p-3' : 'items-end')}>
      <div className="absolute inset-0 bg-black/55" onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'relative w-full bg-surface text-text border border-border shadow-2xl flex flex-col outline-none',
          centered ? 'max-h-[85dvh] rounded-2xl' : 'max-h-[88dvh] rounded-t-2xl md:rounded-2xl',
          size === 'sm' ? 'md:max-w-sm' : size === 'lg' ? 'md:max-w-2xl' : 'md:max-w-md',
        )}
      >
        {/* Grab handle, phones only */}
        {!centered && (
          <div className="md:hidden pt-2 flex justify-center" aria-hidden="true">
            <span className="w-10 h-1 rounded-full bg-border" />
          </div>
        )}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border shrink-0">
          <h2 className="text-sm font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 -mr-2 rounded-xl flex items-center justify-center text-muted hover:text-text hover:bg-surface-2 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer && (
          <div className={cn('shrink-0 px-4 pt-3 border-t border-border', centered ? 'pb-3' : 'pb-[max(0.75rem,env(safe-area-inset-bottom))]')}>
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
