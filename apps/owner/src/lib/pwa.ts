import { useState, useEffect, useCallback } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// Capture beforeinstallprompt globally at module load so React Router redirects never miss it
let globalDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    globalDeferredPrompt = e as BeforeInstallPromptEvent;
    promptListeners.forEach((cb) => cb());
  });

  window.addEventListener('appinstalled', () => {
    globalDeferredPrompt = null;
    promptListeners.forEach((cb) => cb());
  });
}

/**
 * Returns true when running inside an installed PWA (standalone / home screen)
 * or launched from the PWA manifest start_url (?source=pwa).
 */
export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const isStandaloneDisplay =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.matchMedia?.('(display-mode: minimal-ui)').matches;
  const isIosStandalone = (window.navigator as any).standalone === true;
  const hasPwaParam = new URLSearchParams(window.location.search).get('source') === 'pwa';
  return Boolean(isStandaloneDisplay || isIosStandalone || hasPwaParam);
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => globalDeferredPrompt,
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => isStandalonePwa());

  const isIos =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !(window as any).MSStream;

  useEffect(() => {
    const sync = () => {
      setDeferredPrompt(globalDeferredPrompt);
    };
    promptListeners.add(sync);

    const handleAppInstalled = () => {
      globalDeferredPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
    };
    window.addEventListener('appinstalled', handleAppInstalled);

    // Sync immediately in case event fired between render and effect
    sync();

    return () => {
      promptListeners.delete(sync);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const triggerInstall = useCallback(async (): Promise<boolean> => {
    const promptEvent = deferredPrompt || globalDeferredPrompt;
    if (!promptEvent) return false;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      globalDeferredPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  return {
    canInstall: Boolean(deferredPrompt || globalDeferredPrompt),
    isInstalled,
    isIos,
    triggerInstall,
  };
}


export type InstallOs = 'ios' | 'android' | 'mac' | 'windows' | 'linux' | 'other';
export type InstallBrowser = 'safari' | 'chrome' | 'edge' | 'firefox' | 'samsung' | 'other';

/** Which device and browser this is, so the install steps shown match what the person sees */
export function detectInstallPlatform(): { os: InstallOs; browser: InstallBrowser; iosNonSafari: boolean } {
  if (typeof navigator === 'undefined') return { os: 'other', browser: 'other', iosNonSafari: false };
  const ua = navigator.userAgent;
  // iPadOS 13+ says it is a Mac; a Mac has no touch screen
  const iPadAsMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const os: InstallOs = /iPhone|iPad|iPod/.test(ua) || iPadAsMac
    ? 'ios'
    : /Android/.test(ua)
      ? 'android'
      : /Macintosh|Mac OS X/.test(ua)
        ? 'mac'
        : /Windows/.test(ua)
          ? 'windows'
          : /Linux|CrOS/.test(ua)
            ? 'linux'
            : 'other';
  const browser: InstallBrowser = /SamsungBrowser/.test(ua)
    ? 'samsung'
    : /Edg\//.test(ua) || /EdgA\//.test(ua) || /EdgiOS/.test(ua)
      ? 'edge'
      : /Firefox|FxiOS/.test(ua)
        ? 'firefox'
        : /Chrome|CriOS/.test(ua)
          ? 'chrome'
          : /Safari/.test(ua)
            ? 'safari'
            : 'other';
  // On iPhone and iPad only Safari can add an app to the Home Screen
  const iosNonSafari = os === 'ios' && browser !== 'safari';
  return { os, browser, iosNonSafari };
}

export interface InstallGuide {
  title: string;
  steps: string[];
  note?: string;
}

/** Step-by-step install instructions for browsers that cannot open an install prompt themselves */
export function getInstallGuide(appName: string): InstallGuide {
  const { os, browser, iosNonSafari } = detectInstallPlatform();
  // Every browser only installs apps from a secure (https) address; localhost counts as secure
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return {
      title: 'Install needs a secure (https) address',
      steps: [
        `This page is open on ${window.location.host} without https, so the browser does not allow installing ${appName} here.`,
        `Open ${appName} on its https address (your live website), then tap Install again.`,
        'On this computer you can also open it on localhost to install it while testing.',
      ],
      note: 'This is a browser security rule and applies to Chrome, Edge, Safari and Android.',
    };
  }
  if (os === 'ios') {
    if (iosNonSafari) {
      return {
        title: 'Open this page in Safari first',
        steps: [
          'Copy this page address and open it in Safari. Other iPhone and iPad browsers cannot add apps to the Home Screen.',
          'In Safari, tap the Share button (the square with an arrow).',
          'Scroll down and tap "Add to Home Screen", then tap "Add".',
          `Open ${appName} from your Home Screen to sign in.`,
        ],
      };
    }
    return {
      title: 'Install on iPhone or iPad',
      steps: [
        'Tap the Share button (the square with an arrow) in Safari. On an iPad it is at the top.',
        'Scroll down and tap "Add to Home Screen".',
        'Tap "Add" in the top corner.',
        `Open ${appName} from your Home Screen to sign in.`,
      ],
      note: 'Keep the sound switch off silent and tap the screen once after opening, so order alerts can ring.',
    };
  }
  if (os === 'mac' && browser === 'safari') {
    return {
      title: 'Install on Mac (Safari)',
      steps: [
        'In the menu bar choose File, then "Add to Dock". On older macOS versions, use the Share button and choose "Add to Dock".',
        'Click "Add".',
        `Open ${appName} from your Dock or Launchpad to sign in.`,
      ],
      note: 'This needs Safari 17 or newer on macOS Sonoma or later. Older versions can use Chrome or Edge instead.',
    };
  }
  if (browser === 'firefox' && os !== 'android') {
    return {
      title: 'Firefox cannot install this app',
      steps: [
        'Open this page in Chrome or Edge.',
        'Click the install icon at the right end of the address bar, or open the browser menu and choose "Install".',
      ],
    };
  }
  if (os === 'android') {
    return {
      title: 'Install on Android',
      steps: [
        browser === 'samsung'
          ? 'Tap the menu (three lines) at the bottom of Samsung Internet.'
          : 'Tap the menu (three dots) at the top right of Chrome.',
        browser === 'samsung' ? 'Tap "Add page to" and choose "Home screen".' : 'Tap "Install app" or "Add to Home screen".',
        'Tap "Install".',
        `Open ${appName} from your home screen to sign in.`,
      ],
    };
  }
  return {
    title: 'Install on your computer',
    steps: [
      browser === 'edge'
        ? 'Click the three dots at the top right of Edge, then choose "Apps" and "Install this site as an app".'
        : 'Click the install icon at the right end of the address bar, or open the three-dot menu and choose "Install ' + appName + '".',
      'Click "Install".',
      `Open ${appName} from your desktop, Start menu or Applications to sign in.`,
    ],
    note: 'Installing is not possible in a private (Incognito) window. If the app is already installed, open it from your apps instead.',
  };
}
