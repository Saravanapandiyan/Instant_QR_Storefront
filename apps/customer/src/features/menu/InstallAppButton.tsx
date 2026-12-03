import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, PlusSquare, Share, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

/**
 * "Install" in the storefront header. Chrome/Edge open their install prompt;
 * on iPhone it explains Share → Add to Home Screen. Hidden inside the installed app.
 */
export const InstallAppButton: React.FC<{ restaurantName?: string; className?: string }> = ({ restaurantName, className = '' }) => {
  const { mode, installApp, markAdded } = usePWAInstall();
  const [showSteps, setShowSteps] = useState(false);
  if (!mode) return null;

  const onClick = () => {
    if (mode === 'ios') setShowSteps(true);
    else void installApp();
  };

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        aria-label="Install app"
        title="Install the app on this device"
        className={`w-10 h-10 rounded-xl border inline-flex items-center justify-center cursor-pointer shrink-0 transition-opacity hover:opacity-90 ${className}`}
        style={{
          backgroundColor: 'color-mix(in srgb, var(--sf-primary) 12%, var(--sf-surface))',
          borderColor: 'color-mix(in srgb, var(--sf-primary) 35%, transparent)',
          color: 'var(--sf-primary)',
        }}
      >
        <Download className="w-[18px] h-[18px] shrink-0" />
      </button>

      {showSteps &&
        createPortal(
          <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4" onClick={() => setShowSteps(false)}>
            <div
              role="dialog"
              aria-label="Install the app"
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl"
              style={{ backgroundColor: 'var(--sf-surface)', color: 'var(--sf-text)' }}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-base font-bold">Add to your Home Screen</p>
                  <p className="text-xs mt-1" style={{ color: 'var(--sf-muted)' }}>
                    {restaurantName ? `Open ${restaurantName} in one tap next time.` : 'Open this menu in one tap next time.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSteps(false)}
                  aria-label="Close"
                  className="w-9 h-9 -mr-1 -mt-1 rounded-full flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm">
                <li className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: 'var(--sf-bg)' }}>
                    <Share className="w-4 h-4" style={{ color: 'var(--sf-primary)' }} />
                  </span>
                  <span>
                    Tap <b>Share</b> in the browser bar
                  </span>
                </li>
                <li className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: 'var(--sf-bg)' }}>
                    <PlusSquare className="w-4 h-4" style={{ color: 'var(--sf-primary)' }} />
                  </span>
                  <span>
                    Choose <b>Add to Home Screen</b>, then <b>Add</b>
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowSteps(false)}
                className="mt-5 w-full h-11 rounded-xl text-sm font-bold cursor-pointer"
                style={{ backgroundColor: 'var(--sf-primary)', color: 'var(--sf-primary-contrast, #fff)' }}
              >
                Got it
              </button>
              <button
                type="button"
                onClick={() => {
                  markAdded();
                  setShowSteps(false);
                }}
                className="mt-1 w-full h-10 text-xs font-semibold cursor-pointer"
                style={{ color: 'var(--sf-muted)' }}
              >
                I've already added it
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
