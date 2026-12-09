import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { AlertTriangle } from 'lucide-react';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button for actions that hurt (suspend, deactivate, cancel) */
  danger?: boolean;
}

interface ConfirmState {
  open: (ConfirmOptions & { resolve: (ok: boolean) => void }) | null;
}

const useConfirmStore = create<ConfirmState>(() => ({ open: null }));

/** Asks the admin to confirm. Resolves true on confirm, false on cancel / Esc / backdrop. */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    // A dialog already open is answered "no" so its caller never hangs
    useConfirmStore.getState().open?.resolve(false);
    useConfirmStore.setState({ open: { ...options, resolve } });
  });
}

function close(ok: boolean) {
  const current = useConfirmStore.getState().open;
  useConfirmStore.setState({ open: null });
  current?.resolve(ok);
}

/** Mount once near the app root. */
export function AdminConfirmHost() {
  const open = useConfirmStore((s) => s.open);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;
  const danger = open.danger !== false;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.55)' }}
      onClick={() => close(false)}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="adm-confirm-title"
        aria-describedby="adm-confirm-message"
        className="w-full max-w-sm rounded-xl border p-5 shadow-2xl"
        style={{ backgroundColor: 'var(--adm-surface)', borderColor: 'var(--adm-border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div
            className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center"
            style={{
              backgroundColor: danger ? 'var(--adm-error-subtle)' : 'var(--adm-primary-subtle)',
              color: danger ? 'var(--adm-error)' : 'var(--adm-primary)',
            }}
          >
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 id="adm-confirm-title" className="text-sm font-bold" style={{ color: 'var(--adm-text)' }}>
              {open.title}
            </h2>
            <p id="adm-confirm-message" className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--adm-muted)' }}>
              {open.message}
            </p>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => close(false)}
            className="py-1.5 px-3 rounded-lg text-xs font-bold border cursor-pointer hover:opacity-85"
            style={{ backgroundColor: 'var(--adm-surface-subtle)', borderColor: 'var(--adm-border)', color: 'var(--adm-text)' }}
          >
            {open.cancelLabel || 'Keep as is'}
          </button>
          <button
            type="button"
            onClick={() => close(true)}
            className="py-1.5 px-3 rounded-lg text-xs font-bold border cursor-pointer hover:opacity-85"
            style={
              danger
                ? { backgroundColor: 'var(--adm-error)', borderColor: 'var(--adm-error)', color: '#fff' }
                : { backgroundColor: 'var(--adm-primary)', borderColor: 'var(--adm-primary)', color: 'var(--adm-primary-contrast)' }
            }
          >
            {open.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}
