import React, { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Loader2, RefreshCw, Smartphone, X } from 'lucide-react';
import { authApi } from '../../features/auth/api/authApi';
import { getOwnerAppUrl } from '../../lib/urls';
import { ROUTES } from '../../constants/routes';

const isLocalAddress = (url: string) => /^(https?:\/\/)?(localhost|127\.|0\.0\.0\.0)/i.test(url);

/** Shows a short-lived QR code. Scanning it signs the phone in to this same account. */
export const MobileLoginModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const [code, setCode] = useState<{ token: string; expiresAt: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const create = useCallback(async () => {
    try {
      setError(null);
      setCode(null);
      const res = await authApi.createQrLogin();
      setCode({ token: res.token, expiresAt: new Date(res.expiresAt).getTime() });
    } catch (err: any) {
      setError(err.message || 'Could not create the QR code. Please try again.');
    }
  }, []);

  useEffect(() => {
    if (isOpen) void create();
    else setCode(null);
  }, [isOpen, create]);

  useEffect(() => {
    if (!code) return;
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((code.expiresAt - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [code]);

  useEffect(() => {
    if (!isOpen) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const base = getOwnerAppUrl();
  // The code sits in the part after # so it is never sent to a server in the address
  const link = code ? `${base}${ROUTES.AUTH.QR_LOGIN}#t=${code.token}` : '';
  const expired = Boolean(code) && secondsLeft === 0;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-backdrop backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Sign in on your phone"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-surface border border-border rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Smartphone size={18} className="text-primary" />
            <h2 className="text-sm font-bold text-text">Sign in on your phone</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 text-muted hover:text-text cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 flex flex-col items-center gap-4 text-center">
          <p className="text-xs text-muted leading-relaxed">
            Scan this QR code with your phone's camera, or in the installed app tap <b className="text-text">Scan QR to sign
            in</b> on the sign-in screen. It signs in to the same account. No password needed.
          </p>

          <div className="w-52 h-52 rounded-xl bg-white p-3 flex items-center justify-center relative">
            {code ? (
              <>
                <QRCodeSVG value={link} size={184} level="M" className={expired ? 'opacity-10' : ''} />
                {expired && (
                  <button
                    type="button"
                    onClick={create}
                    className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-xs font-bold text-primary cursor-pointer"
                  >
                    <RefreshCw size={20} /> Create a new code
                  </button>
                )}
              </>
            ) : error ? (
              <button type="button" onClick={create} className="text-xs font-semibold text-danger cursor-pointer">
                {error} Tap to retry.
              </button>
            ) : (
              <Loader2 className="animate-spin text-primary" />
            )}
          </div>

          <p className="text-[11px] text-muted" aria-live="polite">
            {code && !expired
              ? `Works once and expires in ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}.`
              : expired
                ? 'This code has expired.'
                : ''}
          </p>

          {isLocalAddress(base) && (
            <p role="alert" className="text-[11px] text-amber-600 bg-amber-500/10 border border-amber-500/25 rounded-lg p-2.5 leading-relaxed">
              This app is open on a local address that a phone cannot reach. Open it with your computer's network
              address, or set VITE_OWNER_APP_URL, and try again.
            </p>
          )}
          <p className="text-[11px] text-muted">Only scan this on your own phone. Anyone who scans it is signed in as you.</p>
        </div>
      </div>
    </div>
  );
};
