import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Download, X } from 'lucide-react';
import { Button, toast } from '../ui';
import { useBrandStore } from '../../store/useBrandStore';
import { getInstallGuide, usePwaInstall } from '../../lib/pwa';
import { cn } from '../../lib/utils';

/** Steps for browsers that cannot show an install prompt of their own */
const InstallGuideModal: React.FC<{ onClose: () => void; onAlreadyInstalled: () => void }> = ({ onClose, onAlreadyInstalled }) => {
  const { appName } = useBrandStore();
  const guide = getInstallGuide(appName);
  // Rendered on the page body: inside the header it would be clipped by the header's own layer
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/60" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={guide.title}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-surface border border-border rounded-2xl shadow-2xl p-5 space-y-3"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-sm font-bold text-text">{guide.title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="p-1 text-muted hover:text-text cursor-pointer">
            <X size={16} />
          </button>
        </div>
        <ol className="list-decimal pl-5 space-y-1.5 text-xs text-text leading-relaxed">
          {guide.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        {guide.note && <p className="text-[11px] text-muted leading-relaxed">{guide.note}</p>}
        <Button type="button" variant="primary" size="md" fullWidth onClick={onClose}>
          Got it
        </Button>
        {/* This browser cannot tell whether the app is on the home screen: let the person say so */}
        <button
          type="button"
          onClick={() => {
            onAlreadyInstalled();
            onClose();
          }}
          className="w-full min-h-10 text-xs font-semibold text-muted hover:text-text cursor-pointer"
        >
          I've already installed it
        </button>
      </div>
    </div>,
    document.body,
  );
};

/**
 * One install button for every device. Where the browser can install with one click (Chrome, Edge,
 * Android) it does; everywhere else (Safari on Mac, iPhone and iPad, Firefox) it shows the steps.
 */
export const InstallAppButton: React.FC<{
  /** "header" is a compact icon button; "card" is the full-width button of the welcome page; "menu" is a row in the side menu */
  variant: 'header' | 'card' | 'menu' | 'icon';
  label?: string;
  className?: string;
}> = ({ variant, label, className }) => {
  const { appName } = useBrandStore();
  const { canInstall, isInstalled, installedHere, shouldOffer, triggerInstall, markInstalled } = usePwaInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  // Small buttons (top bar, menus) only appear while installing makes sense on this device
  if (variant !== 'card' && !shouldOffer) return null;

  if (isInstalled || (variant === 'card' && installedHere)) {
    return variant === 'card' ? (
      <div className="py-2.5 px-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center gap-2">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span>{isInstalled ? 'App is installed on this device' : 'Installed on this device. Open it from your home screen or apps.'}</span>
      </div>
    ) : null;
  }

  const install = async () => {
    if (canInstall) {
      const accepted = await triggerInstall();
      if (accepted) toast.success(`${appName} installed! Open it from your home screen or apps menu.`);
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      {variant === 'card' ? (
        <Button
          type="button"
          variant="primary"
          size="lg"
          fullWidth
          onClick={install}
          className="flex items-center justify-center gap-2"
        >
          <Download className="w-4 h-4" />
          <span>{label || `Install ${appName} App`}</span>
        </Button>
      ) : variant === 'icon' ? (
        <button
          type="button"
          onClick={install}
          aria-label={`Install the ${appName} app`}
          title="Install app"
          className="w-10 h-10 shrink-0 rounded-[8px] border border-border bg-surface text-primary hover:bg-surface-2 flex items-center justify-center transition-colors cursor-pointer"
        >
          <Download size={18} />
        </button>
      ) : variant === 'menu' ? (
        <button
          type="button"
          onClick={install}
          className={cn(
            'w-full flex items-center gap-3 px-3 min-h-11 rounded-[8px] text-sm font-medium text-text hover:bg-surface-2 transition-colors cursor-pointer text-left',
            className,
          )}
        >
          <Download size={18} className="text-primary shrink-0" />
          <span>Install the app</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={install}
          aria-label={`Install the ${appName} app`}
          title={`Install the ${appName} app`}
          className="flex items-center gap-1.5 px-2.5 py-2 rounded-[8px] text-muted hover:text-text hover:bg-surface-2 transition-colors cursor-pointer text-xs font-semibold"
        >
          <Download size={18} />
          <span className="hidden xl:inline">Install app</span>
        </button>
      )}
      {guideOpen && <InstallGuideModal onClose={() => setGuideOpen(false)} onAlreadyInstalled={markInstalled} />}
    </>
  );
};
