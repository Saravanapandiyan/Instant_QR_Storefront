import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import type { User } from '@instant-qr/shared-types';
import { apiClient } from '../../lib/api-client';
import { useAuthStore } from '../../store/useAuthStore';
import { useActiveStore } from '../../store/useActiveStore';
import { ROUTES } from '../../constants/routes';

/**
 * Opened by the admin app as /auth/impersonate#token=<jwt>. Replaces any session already open in
 * this browser (it is not behind PublicRoute). `?token=` is still read for old links.
 */
export function ImpersonatePage() {
  const navigate = useNavigate();
  const started = useRef(false);

  useEffect(() => {
    // React runs effects twice in development; only start once
    if (started.current) return;
    started.current = true;

    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const queryParams = new URLSearchParams(window.location.search);
    const token = hashParams.get('token') || queryParams.get('token');
    const restaurantId = hashParams.get('restaurantId') || queryParams.get('restaurantId');

    // Remove the token from the address bar and browser history straight away
    queryParams.delete('token');
    queryParams.delete('restaurantId');
    const rest = queryParams.toString();
    window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : ''));

    if (!token) {
      navigate(ROUTES.AUTH.LOGIN, { replace: true });
      return;
    }

    apiClient
      .get<User>('/auth/me', { headers: { Authorization: `Bearer ${token}` } })
      .then((user) => {
        useAuthStore.getState().setAuth({ user, accessToken: token } as any);
        if (restaurantId) {
          useActiveStore.getState().setActiveRestaurantId(restaurantId);
        }
        navigate(ROUTES.DASHBOARD, { replace: true });
      })
      .catch(() => {
        // The link did not work: do not leave the previous person's session half replaced
        useAuthStore.getState().logout();
        navigate(ROUTES.AUTH.LOGIN, { replace: true });
      });
  }, [navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-900 text-white">
      <div className="text-center">
        <div className="w-9 h-9 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="font-semibold text-sm">Launching Impersonation Session...</p>
        <p className="text-xs text-neutral-400 mt-1">Connecting directly to tenant console</p>
      </div>
    </div>
  );
}
