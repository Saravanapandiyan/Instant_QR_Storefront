/**
 * Customer Audio & Notification Service
 * Pure Web Audio API synthesized chimes + Haptic Vibration + Browser Notifications
 * Zero external audio assets required (100% reliable offline & in low connectivity)
 */

const NOTIFIED_ORDERS_KEY = 'iqr_notified_ready_orders';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext || (window as any).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function unlockCustomerAudio(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    // Play a 1-sample silent buffer to unlock audio on iOS Safari & Android Chrome
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // ignore
  }
}

// User-gesture unlocker for mobile browsers (iOS Safari, Android Chrome)
if (typeof window !== 'undefined') {
  const unlock = () => {
    unlockCustomerAudio();
    window.removeEventListener('click', unlock);
    window.removeEventListener('touchstart', unlock);
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('click', unlock);
  window.addEventListener('touchstart', unlock);
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

/** Orders older than this are treated as closed: no "ready" bar, no chime */
export const ORDER_TRACKING_WINDOW_MS = 12 * 60 * 60 * 1000;
const MAX_NOTIFIED_ORDERS = 50;

export function isOrderTooOld(createdAt: string | null | undefined, now = Date.now()): boolean {
  if (!createdAt) return false;
  const t = new Date(createdAt).getTime();
  return Number.isFinite(t) && now - t > ORDER_TRACKING_WINDOW_MS;
}

function readNotified(): string[] {
  try {
    const raw = localStorage.getItem(NOTIFIED_ORDERS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Checks if a sound notification has already been played for this order.
 * Kept in localStorage, so opening the app again does not ring again for the same order.
 */
export function hasOrderBeenNotified(orderId: string): boolean {
  if (typeof window === 'undefined') return false;
  return readNotified().includes(orderId);
}

/**
 * Marks an order as notified so the sound does not repeat (only the last few are remembered)
 */
export function markOrderAsNotified(orderId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const list = readNotified().filter((id) => id !== orderId);
    list.push(orderId);
    localStorage.setItem(NOTIFIED_ORDERS_KEY, JSON.stringify(list.slice(-MAX_NOTIFIED_ORDERS)));
  } catch {
    // ignore
  }
}

/**
 * Synthesizes a joyful, bright 4-tone "Order Ready" chime:
 * Tone 1: C5  (523.25 Hz)
 * Tone 2: E5  (659.25 Hz)
 * Tone 3: G5  (783.99 Hz)
 * Tone 4: C6 (1046.50 Hz) with lingering bell resonance
 */
export async function playOrderReadyChime(): Promise<void> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const notes = [
      { freq: 523.25, time: 0.0, dur: 0.22, gain: 0.35 },
      { freq: 659.25, time: 0.12, dur: 0.22, gain: 0.4 },
      { freq: 783.99, time: 0.24, dur: 0.28, gain: 0.45 },
      { freq: 1046.5, time: 0.38, dur: 0.85, gain: 0.5 },
    ];

    notes.forEach(({ freq, time, dur, gain: vol }) => {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      // Use triangle oscillator for warm chime harmonics
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + time);

      gainNode.gain.setValueAtTime(0.001, now + time);
      gainNode.gain.exponentialRampToValueAtTime(vol, now + time + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + time + dur);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(now + time);
      osc.stop(now + time + dur);
    });
  } catch (err) {
    console.warn('Customer ready chime failed:', err);
  }
}

/**
 * Triggers mobile device haptic vibration pattern
 */
export function triggerHapticVibrate(): void {
  if (typeof window !== 'undefined' && 'navigator' in window && 'vibrate' in navigator) {
    try {
      // Vibrant double buzz pattern
      navigator.vibrate([250, 100, 250, 100, 400]);
    } catch {
      // vibration not allowed or supported
    }
  }
}

/**
 * Request notification permission if supported
 */
export async function requestNotificationPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;

  try {
    const res = await Notification.requestPermission();
    return res === 'granted';
  } catch {
    return false;
  }
}

/**
 * Shows a system notification while the page is open.
 * Uses the service worker when there is one: `new Notification()` throws on Android Chrome.
 * The tag matches the server's push for the same order, so the two replace each other
 * instead of showing twice.
 */
export function sendBrowserNotification(title: string, body: string, tag = 'order-status-ready', icon?: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  const options: NotificationOptions = {
    body,
    icon: icon || '/icons/pwa-192x192.png?v=2',
    badge: '/icons/pwa-192x192.png?v=2',
    tag,
  };
  const fallback = () => {
    try {
      const notif = new Notification(title, options);
      notif.onclick = () => {
        window.focus();
        notif.close();
      };
    } catch {
      // not allowed here (for example Android Chrome without a worker)
    }
  };
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistration('/')
      .then((reg) => (reg ? reg.showNotification(title, { ...options, data: { link: window.location.pathname + window.location.search } }) : fallback()))
      .catch(fallback);
  } else {
    fallback();
  }
}

/**
 * Full notification dispatch for an order that is ready:
 * 1. Plays joyful 4-note chime
 * 2. Triggers phone vibration
 * 3. Sends system notification if granted
 * 4. Friendly optional voice prompt
 */
export function notifyCustomerOrderReady(options: {
  orderId: string;
  orderNumber: number;
  orderType: 'DINE_IN' | 'TAKEAWAY';
  tableNumber?: string | null;
  restaurantName?: string;
  /** When the order was placed: orders older than 12 hours never ring */
  createdAt?: string | null;
  forceSound?: boolean; // If true, plays even if already marked
}): void {
  const { orderId, orderNumber, orderType, tableNumber, restaurantName, createdAt, forceSound } = options;

  if (!forceSound && (hasOrderBeenNotified(orderId) || isOrderTooOld(createdAt))) {
    return;
  }

  // 1. Play chime audio
  playOrderReadyChime();

  // 2. Trigger vibration
  triggerHapticVibrate();

  // 3. System notification. Skipped when the server's push already covers this order
  //    (it arrives even with the page open, with the same wording).
  if (localStorage.getItem(`iqr_push_watch_${orderId}`) !== '1') {
    const where =
      orderType === 'DINE_IN'
        ? `It is on its way to ${tableNumber ? (/^table/i.test(tableNumber) ? tableNumber : `Table ${tableNumber}`) : 'your table'}.`
        : 'Please collect it at the counter.';
    sendBrowserNotification(restaurantName || 'Your order is ready', `Your order #${orderNumber} is ready. ${where}`, `order-${orderId}`);
  }

  // 4. Mark as notified so it does not chime repeatedly
  markOrderAsNotified(orderId);
}
