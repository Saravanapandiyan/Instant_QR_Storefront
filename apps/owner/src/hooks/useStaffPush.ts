import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../lib/api-client';
import {
  currentPushToken,
  describePushProblem,
  disablePush,
  enablePush,
  pushAvailability,
  type PushAvailability,
  type PushWorker,
} from '../lib/push';

const STORAGE_KEY = 'instadine-push-token';
/** Fired whenever this device's alerts are turned on or off, so every switch shows the same */
const CHANGED_EVENT = 'instadine:push-changed';
const announce = () => window.dispatchEvent(new CustomEvent(CHANGED_EVENT));
const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';
/** sw.js keeps the app installable and shows the notifications */
export const OWNER_PUSH_WORKER: PushWorker = {
  url: `${import.meta.env.BASE_URL}sw.js`,
  scope: import.meta.env.BASE_URL,
};

/** "New order" notifications on this browser for the signed-in owner or staff member */
export function useStaffPush() {
  const [availability, setAvailability] = useState<PushAvailability | null>(null);
  const [enabled, setEnabled] = useState(() => Boolean(localStorage.getItem(STORAGE_KEY)));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void pushAvailability().then(setAvailability);
    const sync = () => {
      setEnabled(Boolean(localStorage.getItem(STORAGE_KEY)));
      void pushAvailability().then(setAvailability);
    };
    window.addEventListener(CHANGED_EVENT, sync);
    return () => window.removeEventListener(CHANGED_EVENT, sync);
  }, []);

  const enable = useCallback(async () => {
    setBusy(true);
    try {
      const token = await enablePush(OWNER_PUSH_WORKER);
      await apiClient.post('/push/devices', { token });
      localStorage.setItem(STORAGE_KEY, token);
      setEnabled(true);
      announce();
      return { ok: true as const, message: 'Notifications are on. You will be alerted about new orders, even when the app is closed.' };
    } catch (err: any) {
      setAvailability(await pushAvailability());
      return { ok: false as const, message: describePushProblem(err?.message || '') };
    } finally {
      setBusy(false);
    }
  }, []);

  const disable = useCallback(async () => {
    setBusy(true);
    try {
      const token = localStorage.getItem(STORAGE_KEY);
      if (token) await apiClient.post('/push/devices/remove', { token }).catch(() => undefined);
      await disablePush();
      localStorage.removeItem(STORAGE_KEY);
      setEnabled(false);
      announce();
      return { ok: true as const, message: 'Notifications are off on this device.' };
    } finally {
      setBusy(false);
    }
  }, []);

  return { availability, enabled, busy, enable, disable };
}

/**
 * Keeps this browser's registration current after a reload (tokens can change)
 * and moves it to whoever is signed in now.
 */
let refreshedThisLoad = false;
export async function refreshStaffPush() {
  // Once per page load is enough (every page mounts the layout)
  if (refreshedThisLoad || !localStorage.getItem(STORAGE_KEY)) return;
  refreshedThisLoad = true;
  const token = await currentPushToken(OWNER_PUSH_WORKER);
  if (!token) {
    // Permission was withdrawn in the browser settings
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  await apiClient.post('/push/devices', { token }).catch(() => undefined);
  localStorage.setItem(STORAGE_KEY, token);
}

/**
 * On sign-out: stop sending this person's alerts to this browser (shared tills, kitchen tablets).
 * The remove call works without a session, so it is sent even when the login has already expired,
 * and the browser's FCM token is deleted too so the old registration can never be used again.
 */
export function forgetStaffPush(authToken: string | null) {
  const token = localStorage.getItem(STORAGE_KEY);
  localStorage.removeItem(STORAGE_KEY);
  if (!token) return;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  void fetch(`${API_BASE}/push/devices/remove`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ token }),
    keepalive: true,
  })
    .catch(() => undefined)
    // Only after the server was told: delete the token on this device as well
    .finally(() => {
      void disablePush()
        .catch(() => undefined)
        .finally(announce);
    });
}
