import { useState, useEffect } from 'react';
import { isStandaloneApp } from '../lib/installTarget';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** iPhone and iPad have no install prompt: the app is added from the Share menu */
function isIos() {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

/** iPhone: Safari cannot tell whether the app is on the home screen, so the customer can say so */
const IOS_ADDED_KEY = 'iqr_app_added';
export function markAppAdded() {
  try {
    localStorage.setItem(IOS_ADDED_KEY, '1');
  } catch {
    // ignore
  }
}
const appAdded = () => {
  try {
    return localStorage.getItem(IOS_ADDED_KEY) === '1';
  } catch {
    return false;
  }
};

// The browser may offer the prompt before React is ready: keep it
let earlyPrompt: BeforeInstallPromptEvent | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    earlyPrompt = e as BeforeInstallPromptEvent;
  });
}

/**
 * `mode`:
 * - 'prompt': the browser can install it (Chrome, Edge, Samsung Internet)
 * - 'ios': show the "Share → Add to Home Screen" steps
 * - null: already installed, or this browser cannot install apps
 */
export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(earlyPrompt);
  const [isInstalled, setIsInstalled] = useState(() => isStandaloneApp());

  useEffect(() => {
    if (isInstalled) return;
    const handler = (e: Event) => {
      e.preventDefault();
      earlyPrompt = e as BeforeInstallPromptEvent;
      setDeferredPrompt(earlyPrompt);
    };
    const installed = () => {
      earlyPrompt = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('appinstalled', installed);
    };
  }, [isInstalled]);

  const [added, setAdded] = useState(() => appAdded());
  // Chrome / Edge offer their prompt only while the app is not installed on this device
  const mode: 'prompt' | 'ios' | null = isInstalled
    ? null
    : deferredPrompt
      ? 'prompt'
      : isIos() && !added
        ? 'ios'
        : null;
  const markAdded = () => {
    markAppAdded();
    setAdded(true);
  };

  /** Returns true when installed; false when cancelled or when the iPhone steps should be shown */
  const installApp = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    earlyPrompt = null;
    setDeferredPrompt(null);
    if (choice.outcome === 'accepted') {
      setIsInstalled(true);
      return true;
    }
    return false;
  };

  return { mode, isInstallable: mode !== null, isInstalled, installApp, markAdded };
}
