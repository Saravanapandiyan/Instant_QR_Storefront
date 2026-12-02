/**
 * Browser push notifications through Firebase Cloud Messaging.
 * The page asks for permission, registers our service worker and gets a token for this browser;
 * the server stores the token and sends messages to it. The service worker shows them,
 * even when the app is closed. Only public Firebase settings are used here.
 */
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getMessaging, getToken, deleteToken, isSupported } from 'firebase/messaging';

const env = import.meta.env as Record<string, string | undefined>;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};
const VAPID_KEY = env.VITE_FIREBASE_VAPID_KEY;

/** Where our service worker lives; differs per app */
export interface PushWorker {
  url: string;
  scope: string;
}

export type PushAvailability =
  | 'ready' // can ask for permission
  | 'not-configured' // Firebase settings missing in this build
  | 'insecure' // needs https (or localhost)
  | 'unsupported' // this browser cannot receive push
  | 'install-first' // iPhone/iPad: only works after "Add to Home Screen"
  | 'blocked'; // the user said no earlier; only the browser settings can undo it

const configured = Boolean(config.apiKey && config.projectId && config.messagingSenderId && config.appId && VAPID_KEY);

function firebaseApp(): FirebaseApp {
  return getApps()[0] || initializeApp(config);
}

function isAppleMobile() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

function isInstalledApp() {
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;
}

export async function pushAvailability(): Promise<PushAvailability> {
  if (!configured) return 'not-configured';
  if (!window.isSecureContext) return 'insecure';
  if (isAppleMobile() && !isInstalledApp()) return 'install-first';
  if (!('serviceWorker' in navigator) || !('Notification' in window) || !('PushManager' in window)) return 'unsupported';
  if (!(await isSupported().catch(() => false))) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return 'ready';
}

async function workerRegistration(worker: PushWorker) {
  const registration = await navigator.serviceWorker.register(worker.url, { scope: worker.scope });
  // getToken needs an active worker
  if (!registration.active) {
    await new Promise<void>((resolve) => {
      const sw = registration.installing || registration.waiting;
      if (!sw) return resolve();
      sw.addEventListener('statechange', () => sw.state === 'activated' && resolve());
      setTimeout(resolve, 5000);
    });
  }
  return registration;
}

/** Must be called from a tap: browsers only show the permission prompt after one */
export async function enablePush(worker: PushWorker): Promise<string> {
  const availability = await pushAvailability();
  if (availability !== 'ready') throw new Error(availability);
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error(permission === 'denied' ? 'blocked' : 'dismissed');
  const registration = await workerRegistration(worker);
  const token = await getToken(getMessaging(firebaseApp()), {
    vapidKey: VAPID_KEY,
    serviceWorkerRegistration: registration,
  });
  if (!token) throw new Error('no-token');
  return token;
}

/** The token for this browser if notifications are already allowed (no prompt) */
export async function currentPushToken(worker: PushWorker): Promise<string | null> {
  if ((await pushAvailability()) !== 'ready' || Notification.permission !== 'granted') return null;
  try {
    const registration = await workerRegistration(worker);
    return (await getToken(getMessaging(firebaseApp()), { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration })) || null;
  } catch {
    return null;
  }
}

export async function disablePush(): Promise<void> {
  if (!configured) return;
  await deleteToken(getMessaging(firebaseApp())).catch(() => undefined);
}

/** Plain-language reason for each state, for buttons and messages */
export function describePushProblem(reason: string): string {
  switch (reason) {
    case 'not-configured':
      return 'Notifications are not set up on this server yet.';
    case 'insecure':
      return 'Notifications need a secure (https) connection.';
    case 'install-first':
      return 'On iPhone and iPad, add this app to your Home Screen first, then turn notifications on from there.';
    case 'unsupported':
      return 'This browser cannot show notifications. Try Chrome, Edge, Firefox or Safari.';
    case 'blocked':
      return 'Notifications are blocked for this site. Allow them in your browser settings (the lock icon next to the address).';
    case 'dismissed':
      return 'Notifications were not allowed.';
    default:
      return 'Could not turn on notifications. Please try again.';
  }
}

/**
 * Notifications that were blocked can only be allowed again in the browser's own settings.
 * Steps for the device in hand, in plain words.
 */
export function unblockSteps(): string[] {
  const ua = navigator.userAgent;
  const isAndroid = /Android/i.test(ua);
  const isApple = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
  const isFirefox = /Firefox\//.test(ua);
  const isEdge = /Edg\//.test(ua);
  const isSafari = /Safari\//.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua);
  const isMac = /Macintosh/.test(ua) && !isApple;

  if (isApple) {
    return [
      'Open the iPhone or iPad Settings app.',
      'Tap Notifications, then this app (the one you added to the Home Screen).',
      'Turn on Allow Notifications, then come back here.',
    ];
  }
  if (isAndroid) {
    return [
      'Tap the icon to the left of the web address (or ⋮ → Settings → Site settings).',
      'Tap Permissions or Notifications.',
      'Choose Allow, then reload this page.',
    ];
  }
  if (isFirefox) {
    return [
      'Click the icon to the left of the web address.',
      'Next to "Send notifications", click × to remove "Blocked".',
      'Reload the page and choose Allow.',
    ];
  }
  if (isSafari) {
    return [
      'In the menu bar choose Safari → Settings → Websites.',
      'Click Notifications on the left and set this website to Allow.',
      'Reload the page.',
    ];
  }
  const steps = [
    `Click the icon to the left of the web address in ${isEdge ? 'Edge' : 'Chrome'}.`,
    'Set Notifications to Allow (under "Site settings" if you do not see it).',
    'Reload the page.',
  ];
  if (isMac) steps.push('On a Mac, also check System Settings → Notifications → your browser → Allow.');
  return steps;
}
