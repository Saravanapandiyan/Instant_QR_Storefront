import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { getCenterIconEmoji, type CenterIconType } from './standeeRenderer';

interface QrBrandingValue {
  /** Own QR colour; the theme colours are used when empty */
  qrColor?: string | null;
  /** The brand logo as a data URL, so it can also be drawn into downloads */
  logoDataUrl?: string | null;
  logoImage?: HTMLImageElement | null;
}

const QrBrandingContext = createContext<QrBrandingValue>({});

export const useQrBranding = () => useContext(QrBrandingContext);

const cache = new Map<string, { dataUrl: string; image: HTMLImageElement }>();

/** Loads an image once and keeps it as a data URL plus a ready-to-draw element */
export function useLogoImage(url?: string | null) {
  const [loaded, setLoaded] = useState<{ dataUrl: string; image: HTMLImageElement } | null>(
    url ? cache.get(url) || null : null,
  );

  useEffect(() => {
    if (!url) {
      setLoaded(null);
      return;
    }
    const hit = cache.get(url);
    if (hit) {
      setLoaded(hit);
      return;
    }
    let active = true;
    (async () => {
      try {
        const blob = await (await fetch(url)).blob();
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        const image = new Image();
        await new Promise<void>((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = reject;
          image.src = dataUrl;
        });
        // Object URLs are one-off, so they are not worth keeping
        if (!url.startsWith('blob:')) cache.set(url, { dataUrl, image });
        if (active) setLoaded({ dataUrl, image });
      } catch {
        if (active) setLoaded(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [url]);

  return loaded;
}

export const QrBrandingProvider: React.FC<{
  qrColor?: string | null;
  logoUrl?: string | null;
  /** Card colours of a custom theme; the preview cards read them as CSS variables */
  cardVars?: { a: string; b: string; c: string } | null;
  children: React.ReactNode;
}> = ({ qrColor, logoUrl, cardVars, children }) => {
  const logo = useLogoImage(logoUrl);
  useEffect(() => {
    if (!cardVars) return;
    const root = document.documentElement;
    root.style.setProperty('--sd-a', cardVars.a);
    root.style.setProperty('--sd-b', cardVars.b);
    root.style.setProperty('--sd-c', cardVars.c);
    return () => {
      ['--sd-a', '--sd-b', '--sd-c'].forEach((v) => root.style.removeProperty(v));
    };
  }, [cardVars?.a, cardVars?.b, cardVars?.c]);
  const value = useMemo(
    () => ({ qrColor, logoDataUrl: logo?.dataUrl || null, logoImage: logo?.image || null }),
    [qrColor, logo],
  );
  return <QrBrandingContext.Provider value={value}>{children}</QrBrandingContext.Provider>;
};

/**
 * What sits in the middle of a QR code: the brand logo when chosen and available,
 * otherwise the emoji. `fill` fits a round badge; without it the logo is text-sized.
 */
export const CenterEmblem: React.FC<{ icon: CenterIconType; fill?: boolean }> = ({ icon, fill }) => {
  const { logoDataUrl } = useQrBranding();
  if (icon === 'logo' && logoDataUrl) {
    return (
      <img
        src={logoDataUrl}
        alt="Logo"
        className={fill ? 'w-[88%] h-[88%] object-contain rounded-full' : 'inline-block w-[1.2em] h-[1.2em] object-contain rounded-full align-middle'}
      />
    );
  }
  return <>{getCenterIconEmoji(icon)}</>;
};
