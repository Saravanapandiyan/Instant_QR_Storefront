import React, { useState } from 'react';
import { Download, Check } from 'lucide-react';

/** 'PERSONAL' | 'MERCHANT' from the restaurant's payment settings; empty when not chosen yet */
export type UpiType = 'PERSONAL' | 'MERCHANT' | '';

/** Business IDs get the "Open UPI app" button. Personal IDs do not: GPay / PhonePe block those links. */
export const showOpenUpiApp = (type?: string | null) => type !== 'PERSONAL';
/** Personal IDs (and not-yet-chosen) get "Save QR", to pay by scanning the picture from the gallery. */
export const showSaveUpiQr = (type?: string | null) => type !== 'MERCHANT';

const isIos = () =>
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Draws the on-screen QR (an <svg> inside `container`) on a white card with the amount and payee, as a PNG */
async function renderQrPng(
  container: HTMLElement,
  lines: { payee: string; amount: string; upiId: string },
): Promise<Blob> {
  const svg = container.querySelector('svg');
  if (!svg) throw new Error('QR not found');
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const svgText = new XMLSerializer().serializeToString(clone);
  const img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`);

  const width = 720;
  const qrSize = 520;
  const height = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not available');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 40px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(lines.payee.slice(0, 32), width / 2, 80);
  ctx.font = 'bold 56px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(lines.amount, width / 2, 155);

  // Crisp QR: no smoothing when scaling the small SVG up
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, (width - qrSize) / 2, 200, qrSize, qrSize);

  ctx.fillStyle = '#374151';
  ctx.font = '28px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(`UPI ID: ${lines.upiId}`.slice(0, 44), width / 2, 785);
  ctx.fillStyle = '#6b7280';
  ctx.font = '26px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText('Open GPay / PhonePe / Paytm → Scan', width / 2, 860);
  ctx.fillText('→ tap the gallery icon → pick this picture', width / 2, 900);

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create image'))), 'image/png'),
  );
}

interface SaveUpiQrButtonProps {
  /** Element that contains the QR <svg> shown on screen */
  qrRef: React.RefObject<HTMLElement | null>;
  payeeName: string;
  /** Shown on the picture, e.g. "₹290.00" */
  amountLabel: string;
  upiId: string;
  fileName?: string;
  disabled?: boolean;
  /** Filled (main action) or outlined */
  variant?: 'solid' | 'outline';
}

/** Saves the payment QR as a picture, so the customer can pay a personal UPI ID with "scan from gallery". */
export const SaveUpiQrButton: React.FC<SaveUpiQrButtonProps> = ({
  qrRef,
  payeeName,
  amountLabel,
  upiId,
  fileName = 'upi-payment-qr.png',
  disabled,
  variant = 'solid',
}) => {
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const save = async () => {
    if (!qrRef.current || state === 'saving') return;
    setState('saving');
    try {
      const blob = await renderQrPng(qrRef.current, { payee: payeeName, amount: amountLabel, upiId });
      const file = new File([blob], fileName, { type: 'image/png' });
      // iPhone: the share sheet has "Save Image" (to Photos, where UPI apps look). Elsewhere: download.
      if (isIos() && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
        } catch (err: any) {
          if (err?.name === 'AbortError') {
            setState('idle');
            return;
          }
          throw err;
        }
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
      setState('saved');
    } catch {
      setState('error');
    }
  };

  const solid = variant === 'solid';
  return (
    <div className="w-full space-y-1">
      <button
        type="button"
        onClick={save}
        disabled={disabled || state === 'saving'}
        className="w-full min-h-11 py-2.5 px-3 rounded-xl font-bold text-xs text-center flex items-center justify-center gap-2 cursor-pointer border shadow-xs active:scale-[0.99] transition-transform disabled:opacity-50 disabled:cursor-not-allowed"
        style={
          solid
            ? { backgroundColor: 'var(--sf-primary, #0f766e)', borderColor: 'var(--sf-primary, #0f766e)', color: 'var(--sf-primary-contrast, #ffffff)' }
            : { backgroundColor: 'var(--sf-surface)', borderColor: 'var(--sf-primary, #0f766e)', color: 'var(--sf-primary, #0f766e)' }
        }
      >
        {state === 'saved' ? <Check className="w-4 h-4" /> : <Download className="w-4 h-4" />}
        <span>{state === 'saving' ? 'Saving…' : state === 'saved' ? 'QR saved' : `Save QR to pay ${amountLabel}`}</span>
      </button>
      <p className="text-[10px] text-center" style={{ color: state === 'error' ? '#dc2626' : 'var(--sf-muted)' }}>
        {state === 'error'
          ? 'Could not save the QR. Take a screenshot of it instead.'
          : 'Then open GPay / PhonePe / Paytm → Scan → gallery icon → pick the saved QR.'}
      </p>
    </div>
  );
};
