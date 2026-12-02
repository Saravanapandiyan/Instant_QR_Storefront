import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from './api/authApi';
import { useAuthStore } from '../../store/useAuthStore';
import { ROUTES } from '../../constants/routes';

/** Opened from the QR code: trades the one-time code for a session on this device */
export function QrLoginPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    // React runs effects twice in development; the code may only be used once
    if (started.current) return;
    started.current = true;

    const token = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('t');
    // Remove the code from the address bar and history straight away
    window.history.replaceState(null, '', window.location.pathname + window.location.search);

    if (!token) {
      setError('This QR code is not valid.');
      return;
    }
    authApi
      .redeemQrLogin(token)
      .then((res) => {
        useAuthStore.getState().setAuth(res);
        navigate(ROUTES.DASHBOARD, { replace: true });
      })
      .catch((err) => setError(err?.message || 'Could not sign in with this QR code.'));
  }, [navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg text-text p-6">
      <div className="text-center max-w-xs space-y-3">
        {error ? (
          <>
            <p role="alert" className="text-sm font-semibold text-danger">{error}</p>
            <button
              type="button"
              onClick={() => navigate(ROUTES.AUTH.LOGIN, { replace: true })}
              className="px-4 py-2 rounded-lg bg-primary text-white text-xs font-bold cursor-pointer"
            >
              Sign in with your password
            </button>
          </>
        ) : (
          <>
            <div className="w-9 h-9 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm font-semibold">Signing you in...</p>
          </>
        )}
      </div>
    </div>
  );
}
