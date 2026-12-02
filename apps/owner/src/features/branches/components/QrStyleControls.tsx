import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { LogoUploadField } from '../../../components/common/LogoUploadField';
import { toast } from '../../../components/ui';
import { restaurantsApi } from '../../restaurants/api/restaurantsApi';
import { QUERY_KEYS } from '../../../constants/query-keys';

const HEX = /^#[0-9a-f]{6}$/i;

const inputBox =
  'w-28 px-2.5 py-2 rounded-lg border border-border bg-surface text-text text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-primary/30';
const swatch = 'w-10 h-10 rounded-lg border border-border bg-surface cursor-pointer p-0.5';

/** A colour swatch plus a code box that stay in step */
const ColourRow: React.FC<{
  id: string;
  label: string;
  value: string;
  chosen: boolean;
  onChange: (hex: string) => void;
  action?: { label: string; run: () => void };
}> = ({ id, label, value, chosen, onChange, action }) => {
  const [typed, setTyped] = useState(chosen ? value : '');
  return (
    <div className="flex items-center gap-2.5 flex-wrap">
      <input
        id={id}
        type="color"
        value={value}
        onChange={(e) => {
          setTyped(e.target.value);
          onChange(e.target.value.toLowerCase());
        }}
        aria-label={label}
        className={swatch}
      />
      <input
        type="text"
        value={chosen ? typed || value : typed}
        placeholder={value}
        maxLength={7}
        onChange={(e) => {
          const next = e.target.value.startsWith('#') || !e.target.value ? e.target.value : `#${e.target.value}`;
          setTyped(next);
          if (HEX.test(next)) onChange(next.toLowerCase());
        }}
        aria-label={`${label} code`}
        className={inputBox}
      />
      {action && (
        <button
          type="button"
          onClick={() => {
            setTyped('');
            action.run();
          }}
          className="text-xs font-semibold text-primary hover:underline cursor-pointer"
        >
          {action.label}
        </button>
      )}
    </div>
  );
};

/** Shown under the theme tiles once "Custom colour" is chosen */
export const CardColourField: React.FC<{
  cardColor: string;
  onCardColor: (color: string) => void;
  onUsePreset: () => void;
  /** The QR dots' own colour is chosen in the same place */
  qrColor: string | null;
  qrFallback: string;
  onQrColor: (color: string | null) => void;
}> = ({ cardColor, onCardColor, onUsePreset, qrColor, qrFallback, onQrColor }) => (
  <div className="space-y-3 pt-1">
    <div className="space-y-1.5">
    <label htmlFor="card-colour" className="block text-[11px] font-bold uppercase tracking-wider text-muted">
      Choose your card colour
    </label>
    <ColourRow
      id="card-colour"
      label="Pick card colour"
      value={cardColor}
      chosen
      onChange={onCardColor}
      action={{ label: 'Use a preset theme', run: onUsePreset }}
    />
    <p className="text-[11px] text-muted">
      Very light colours are darkened so the white text on the card stays readable.
    </p>
    </div>
    <QrColourField qrColor={qrColor} themeColor={qrFallback} onQrColor={onQrColor} />
  </div>
);

/** The colour of the QR dots themselves */
export const QrColourField: React.FC<{
  qrColor: string | null;
  themeColor: string;
  onQrColor: (color: string | null) => void;
}> = ({ qrColor, themeColor, onQrColor }) => (
  <div className="space-y-1.5">
    <label htmlFor="qr-colour" className="block text-xs font-bold uppercase tracking-wider text-muted">
      QR colour
    </label>
    <ColourRow
      id="qr-colour"
      label="Pick QR colour"
      value={qrColor || themeColor}
      chosen={Boolean(qrColor)}
      onChange={onQrColor}
      action={qrColor ? { label: 'Use theme colour', run: () => onQrColor(null) } : undefined}
    />
    <p className="text-[11px] text-muted">Pick a dark colour so the QR stays easy to scan.</p>
  </div>
);

/**
 * Shown under the emblem choices once "Logo" is chosen and there is no logo yet.
 * A saved restaurant uploads at once; Quick Setup keeps the file until the restaurant exists.
 */
export const BrandLogoPrompt: React.FC<{
  logoUrl?: string | null;
  restaurantId?: string;
  onLogoUploaded?: (url: string) => void;
  pendingFile?: File | null;
  onPendingFile?: (file: File | null) => void;
}> = ({ logoUrl, restaurantId, onLogoUploaded, pendingFile, onPendingFile }) => {
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const hasLogo = Boolean(logoUrl || pendingFile);
  if (hasLogo) {
    return pendingFile ? (
      <p className="text-[11px] text-muted">Your logo is saved when setup finishes.</p>
    ) : null;
  }

  const upload = async (file: File | null) => {
    if (!file) return;
    if (!restaurantId) return onPendingFile?.(file);
    try {
      setUploading(true);
      const form = new FormData();
      form.append('logo', file);
      const saved = await restaurantsApi.updateRestaurant(restaurantId, form);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.restaurants.all }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.branches.all }),
      ]);
      if (saved.logoUrl) onLogoUploaded?.(saved.logoUrl);
      toast.success('Brand logo saved.');
    } catch (err: any) {
      toast.error(err.message || 'Could not upload the logo.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <LogoUploadField
      label="Upload your brand logo"
      hint={uploading ? 'Uploading...' : 'It will appear in the QR centre and on your menu.'}
      file={null}
      onFile={upload}
      compact
    />
  );
};
