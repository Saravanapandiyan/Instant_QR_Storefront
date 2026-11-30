import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, X, ArrowRight, AlertCircle, RefreshCw } from 'lucide-react';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';

interface QRScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function QRScannerModal({ isOpen, onClose }: QRScannerModalProps) {
  useBodyScrollLock(isOpen);
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualSlug, setManualSlug] = useState('');
  const [isScanning, setIsScanning] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }

    startCamera();

    return () => {
      stopCamera();
    };
  }, [isOpen]);

  const startCamera = async () => {
    setCameraError(null);
    setIsScanning(true);

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera access is not supported by your browser.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      // If native BarcodeDetector API is supported in modern Chrome/Android
      if ('BarcodeDetector' in window) {
        const detector = new (window as any).BarcodeDetector({ formats: ['qr_code'] });
        const intervalId = setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes.length > 0) {
              const rawValue = barcodes[0].rawValue;
              clearInterval(intervalId);
              handleScannedValue(rawValue);
            }
          } catch {
            // Ignore scan frame error
          }
        }, 400);

        return () => clearInterval(intervalId);
      }
    } catch (err: any) {
      console.warn('Camera error:', err);
      setCameraError(err.message || 'Unable to access camera. Please allow camera permissions.');
    } finally {
      setIsScanning(false);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const handleScannedValue = (value: string) => {
    stopCamera();
    onClose();

    // Check if it's a full URL containing /r/:slug or /s/:token
    try {
      if (value.startsWith('http://') || value.startsWith('https://')) {
        const url = new URL(value);
        if (url.pathname.startsWith('/r/') || url.pathname.startsWith('/s/')) {
          navigate(url.pathname + url.search);
          return;
        }
      }
    } catch {
      // not a url
    }

    const trimmed = value.trim();
    if (trimmed.startsWith('/s/') || trimmed.startsWith('/r/')) {
      navigate(trimmed);
      return;
    }

    // Otherwise treat raw text as slug or path
    const cleanSlug = trimmed.replace('/r/', '');
    navigate(`/r/${cleanSlug}`);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualSlug.trim()) return;
    handleScannedValue(manualSlug.trim());
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 overscroll-contain"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md border rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        style={{
          backgroundColor: 'var(--sf-surface, #ffffff)',
          borderColor: 'var(--sf-border, #e4e4e7)',
          color: 'var(--sf-text, #18181b)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between p-4 border-b"
          style={{ borderColor: 'var(--sf-border, #e4e4e7)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--sf-primary, #ea580c) 15%, transparent)',
                color: 'var(--sf-primary, #ea580c)',
              }}
            >
              <Camera className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold truncate" style={{ color: 'var(--sf-text, #18181b)' }}>
                Scan Storefront QR
              </h2>
              <p className="text-xs truncate" style={{ color: 'var(--sf-muted, #71717a)' }}>
                Point your camera at a restaurant QR
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close scanner"
            className="p-1.5 rounded-lg opacity-70 hover:opacity-100 transition-opacity cursor-pointer shrink-0"
            style={{ color: 'var(--sf-text, #18181b)' }}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Viewfinder area */}
        <div className="relative aspect-square bg-black flex items-center justify-center overflow-hidden">
          {cameraError ? (
            <div className="p-6 text-center max-w-xs">
              <AlertCircle className="w-10 h-10 text-amber-500 mx-auto mb-2" />
              <p className="text-sm font-medium text-zinc-200 mb-1">Camera Permission Required</p>
              <p className="text-xs text-zinc-400 mb-4">{cameraError}</p>
              <button
                onClick={startCamera}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-white transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retry Camera
              </button>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />

              {/* QR Scanner Frame overlay */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div
                  className="relative w-56 h-56 border-2 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.5)]"
                  style={{ borderColor: 'color-mix(in srgb, var(--sf-primary, #ea580c) 60%, transparent)' }}
                >
                  {/* Corner accents */}
                  <span
                    className="absolute -top-1 -left-1 w-5 h-5 border-t-4 border-l-4 rounded-tl-lg"
                    style={{ borderColor: 'var(--sf-primary, #ea580c)' }}
                  />
                  <span
                    className="absolute -top-1 -right-1 w-5 h-5 border-t-4 border-r-4 rounded-tr-lg"
                    style={{ borderColor: 'var(--sf-primary, #ea580c)' }}
                  />
                  <span
                    className="absolute -bottom-1 -left-1 w-5 h-5 border-b-4 border-l-4 rounded-bl-lg"
                    style={{ borderColor: 'var(--sf-primary, #ea580c)' }}
                  />
                  <span
                    className="absolute -bottom-1 -right-1 w-5 h-5 border-b-4 border-r-4 rounded-br-lg"
                    style={{ borderColor: 'var(--sf-primary, #ea580c)' }}
                  />

                  {/* Animated laser scan line */}
                  {isScanning && (
                    <div
                      className="absolute inset-x-2 top-2 h-0.5 animate-bounce"
                      style={{
                        background: 'linear-gradient(to right, transparent, var(--sf-primary, #ea580c), transparent)',
                      }}
                    />
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Manual Slug entry */}
        <div
          className="p-4 border-t"
          style={{
            backgroundColor: 'var(--sf-bg, #f8fafc)',
            borderColor: 'var(--sf-border, #e4e4e7)',
          }}
        >
          <p className="text-xs mb-2" style={{ color: 'var(--sf-muted, #71717a)' }}>
            Or enter restaurant link / code directly:
          </p>
          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <input
              type="text"
              value={manualSlug}
              onChange={(e) => setManualSlug(e.target.value)}
              placeholder="e.g. restaurant-branch-slug"
              className="flex-1 min-w-0 border rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-1"
              style={{
                backgroundColor: 'var(--sf-surface, #ffffff)',
                borderColor: 'var(--sf-border, #d4d4d8)',
                color: 'var(--sf-text, #18181b)',
              }}
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-lg text-xs font-bold transition-opacity hover:opacity-90 flex items-center gap-1 cursor-pointer shrink-0"
              style={{
                backgroundColor: 'var(--sf-primary, #ea580c)',
                color: 'var(--sf-primary-contrast, #ffffff)',
              }}
            >
              Open <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

