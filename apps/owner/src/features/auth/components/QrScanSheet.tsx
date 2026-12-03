import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import jsQR from 'jsqr';
import { CameraOff, Loader2, RefreshCw } from 'lucide-react';
import { Button, Sheet } from '../../../components/ui';
import { ROUTES } from '../../../constants/routes';

/** The one-time code from a sign-in QR (…/owner/qr-login#t=…), or null for any other QR */
export function signInCodeFrom(text: string): string | null {
  try {
    const url = new URL(text.trim());
    if (!/\/qr-login\/?$/.test(url.pathname)) return null;
    const token = new URLSearchParams(url.hash.replace(/^#/, '')).get('t');
    return token && /^[A-Za-z0-9_-]{16,200}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}

type Detector = { detect: (source: CanvasImageSource) => Promise<Array<{ rawValue: string }>> };

/**
 * "Scan QR to sign in": the phone's camera reads the code shown on a signed-in computer
 * (Profile → Sign in on another device) and signs this device in. Nothing is typed.
 */
export const QrScanSheet: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<'starting' | 'scanning' | 'denied' | 'no-camera'>('starting');
  const [hint, setHint] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Kept in a ref so a new onClose from the parent does not restart the camera
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const Native = (window as any).BarcodeDetector;
    let detector: Detector | null = null;
    try {
      detector = Native ? new Native({ formats: ['qr_code'] }) : null;
    } catch {
      detector = null;
    }

    const found = (text: string) => {
      const token = signInCodeFrom(text);
      if (!token) {
        setHint("This isn't a sign-in code. On the computer, open Profile → Sign in on another device.");
        return false;
      }
      stopped = true;
      closeRef.current();
      navigate({ pathname: ROUTES.AUTH.QR_LOGIN, hash: `t=${token}` });
      return true;
    };

    const readFrame = async () => {
      const video = videoRef.current;
      if (stopped || !video || video.readyState < 2 || !video.videoWidth) return;
      if (detector) {
        const codes = await detector.detect(video).catch(() => []);
        for (const c of codes) if (found(c.rawValue)) return;
        return;
      }
      if (!ctx) return;
      // A smaller picture is read faster and QR codes still decode well
      const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
      if (code?.data) found(code.data);
    };

    const loop = async () => {
      await readFrame();
      if (!stopped) timer = window.setTimeout(loop, 250);
    };

    (async () => {
      setStatus('starting');
      setHint(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('no-camera');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      } catch (err: any) {
        if (stopped) return;
        setStatus(err?.name === 'NotAllowedError' || err?.name === 'SecurityError' ? 'denied' : 'no-camera');
        return;
      }
      if (stopped) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }
      setStatus('scanning');
      void loop();
    })();

    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [isOpen, attempt, navigate]);

  return (
    <Sheet isOpen={isOpen} onClose={onClose} title="Scan QR to sign in" size="sm">
      <div className="space-y-3">
        <p className="text-xs text-muted leading-relaxed">
          On a computer where you are signed in, open <b className="text-text">Profile → Sign in on another device</b> and
          point this camera at the code.
        </p>

        <div className="relative aspect-square w-full max-w-xs mx-auto rounded-2xl overflow-hidden bg-black">
          <video ref={videoRef} muted playsInline className="absolute inset-0 w-full h-full object-cover" />
          {status === 'scanning' && (
            <div className="absolute inset-8 rounded-2xl border-2 border-white/80 shadow-[0_0_0_999px_rgba(0,0,0,0.35)]" aria-hidden="true" />
          )}
          {status === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80 text-xs">
              <Loader2 className="w-6 h-6 animate-spin" />
              Starting camera…
            </div>
          )}
          {(status === 'denied' || status === 'no-camera') && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-5 text-center text-white">
              <CameraOff className="w-7 h-7" />
              <p className="text-sm font-semibold">
                {status === 'denied' ? 'Camera access is blocked' : 'No camera available'}
              </p>
              <p className="text-[11px] text-white/75 leading-relaxed">
                {status === 'denied'
                  ? 'Allow the camera for this site in your browser or phone settings, then try again.'
                  : window.isSecureContext
                    ? 'This device has no camera we can use. Sign in with your password instead.'
                    : 'The camera only works on a secure (https) address. Sign in with your password instead.'}
              </p>
            </div>
          )}
        </div>

        {hint && <p className="text-xs text-amber-700 dark:text-amber-400 text-center leading-snug">{hint}</p>}

        {(status === 'denied' || status === 'no-camera') && (
          <Button type="button" variant="secondary" size="md" fullWidth icon={<RefreshCw size={15} />} onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </Button>
        )}
      </div>
    </Sheet>
  );
};
