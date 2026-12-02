import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ImageIcon, X } from 'lucide-react';
import { getMediaUrl } from '../../lib/utils';
import type { MenuItem } from '../quick-setup/api/quickSetupApi';

/** Stock photos are saved at menu size; ask the photo site for a larger copy to look at */
export function fullSizeUrl(url: string): string {
  return url.replace(/([?&])w=\d+&h=\d+/, '$1w=1000&h=667');
}

/** Full-size photo viewer. "Change photo" appears when onChange is given. */
export const PhotoViewer: React.FC<{ item: { name: string }; src: string; onClose: () => void; onChange?: () => void }> = ({
  item,
  src,
  onClose,
  onChange,
}) => {
  // The small copy is already in the browser, so it fills the frame at once (softened).
  // The sharper copy fades in over it, in the same frame, so nothing jumps or resizes.
  const [large, setLarge] = useState<string | null>(null);
  const hasLarger = fullSizeUrl(src) !== src;
  useEffect(() => {
    const url = fullSizeUrl(src);
    if (url === src) return;
    let active = true;
    const img = new Image();
    img.onload = () => active && setLarge(url);
    img.src = url;
    return () => {
      active = false;
    };
  }, [src]);
  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[90] bg-black/85 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Photo of ${item.name}`}
    >
      <div className="relative w-full max-w-3xl flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          autoFocus
          onClick={onClose}
          aria-label="Close photo"
          className="absolute -top-2 -right-2 sm:top-0 sm:-right-12 z-10 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
        {hasLarger ? (
          // A stock photo: the small copy fills the frame at once and a real larger copy fades in
          <div className="relative w-full aspect-[3/2] max-h-[75vh] rounded-xl overflow-hidden bg-black/40 shadow-2xl">
            <img
              src={src}
              alt={item.name}
              className={`absolute inset-0 w-full h-full object-contain transition-[filter] duration-300 ${large ? 'blur-0' : 'blur-[1px]'}`}
            />
            {large && (
              <img
                src={large}
                alt=""
                className="absolute inset-0 w-full h-full object-contain animate-in fade-in duration-300"
              />
            )}
          </div>
        ) : (
          // Our own copy (AI or uploaded) has no larger version, so it is shown at its real size, never stretched
          <img
            src={src}
            alt={item.name}
            className="block w-auto h-auto max-w-full max-h-[75vh] object-contain rounded-xl shadow-2xl bg-black/30"
          />
        )}
        <p className="text-sm font-semibold text-white text-center">{item.name}</p>
        {onChange && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onChange();
            }}
            className="px-4 py-2 rounded-lg bg-white text-black text-xs font-bold cursor-pointer"
          >
            Change photo
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
};

/** Imported dish photo with a placeholder. Click shows it full size; "Change photo" opens the picker. */
export const DishThumb: React.FC<{ item: MenuItem; size: string; onClick: () => void }> = ({
  item,
  size,
  onClick,
}) => {
  const [broken, setBroken] = useState(false);
  const [viewing, setViewing] = useState(false);
  useEffect(() => setBroken(false), [item.imageUrl]);
  const src = !broken && item.imageUrl ? getMediaUrl(item.imageUrl) : null;

  return (
    <>
      <button
        type="button"
        onClick={() => (src ? setViewing(true) : onClick())}
        title={src ? 'View photo' : 'Add photo'}
        className={`relative group/img shrink-0 rounded-lg overflow-hidden bg-surface-2 border border-border cursor-pointer flex items-center justify-center ${size}`}
      >
        {src ? (
          <img src={src} alt={item.name} onError={() => setBroken(true)} className="w-full h-full object-cover" />
        ) : item.generateImage ? (
          <span className="text-[10px] font-extrabold tracking-wide text-primary">AI</span>
        ) : (
          <ImageIcon className="w-4 h-4 text-muted" />
        )}
        <span className="absolute inset-0 bg-black/50 text-white opacity-0 group-hover/img:opacity-100 flex items-center justify-center text-[9px] font-semibold transition-opacity">
          {src ? 'View' : 'Add'}
        </span>
      </button>
      {viewing && src && <PhotoViewer item={item} src={src} onClose={() => setViewing(false)} onChange={onClick} />}
    </>
  );
};

export const PhotoBadge: React.FC<{ item: MenuItem }> = ({ item }) => {
  const badge = item.generateImage
    ? { text: 'AI photo after saving', style: 'bg-primary/10 text-primary' }
    : !item.imageUrl
      ? { text: 'No matching photo', style: 'bg-red-500/10 text-red-600' }
      : item.imageStatus === 'unverified'
        ? { text: 'Please check photo', style: 'bg-amber-500/10 text-amber-600' }
        : null;
  if (!badge) return null;
  return (
    <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-bold ${badge.style}`}>
      {badge.text}
    </span>
  );
};
