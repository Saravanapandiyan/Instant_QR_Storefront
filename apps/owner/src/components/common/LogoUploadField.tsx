import React, { useEffect, useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { getMediaUrl } from '../../lib/utils';

const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
const MAX_BYTES = 5 * 1024 * 1024;

interface Props {
  label: string;
  /** Logo already saved on the server */
  currentUrl?: string | null;
  /** Newly chosen file, not yet uploaded */
  file: File | null;
  onFile: (file: File | null) => void;
  /** Called when the saved logo should be removed */
  onRemoveCurrent?: () => void;
  removed?: boolean;
  hint?: string;
  compact?: boolean;
}

/** Picks a logo image: type and size are checked here, the upload itself is done by the caller */
export const LogoUploadField: React.FC<Props> = ({
  label,
  currentUrl,
  file,
  onFile,
  onRemoveCurrent,
  removed,
  hint,
  compact,
}) => {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const choose = (picked: File | null) => {
    if (!picked) return;
    if (!TYPES.includes(picked.type)) return setError('Please choose a JPG, PNG, WebP or AVIF image.');
    if (picked.size > MAX_BYTES) return setError('The logo must be smaller than 5MB.');
    setError(null);
    onFile(picked);
  };

  const shown = preview || (!removed && currentUrl ? getMediaUrl(currentUrl) : null);

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-text">{label}</label>
      <input
        ref={input}
        type="file"
        accept={TYPES.join(',')}
        aria-label={label}
        className="hidden"
        // Reset before the picker opens, so choosing the same file again still counts.
        // Resetting after the choice could release the file before it is uploaded.
        onClick={(e) => {
          e.currentTarget.value = '';
        }}
        onChange={(e) => choose(e.target.files?.[0] || null)}
      />
      {shown ? (
        <div className="flex items-center gap-3 p-3 rounded-[8px] border border-border bg-surface-2">
          <div className={`${compact ? 'w-12 h-12' : 'w-16 h-16'} rounded-[8px] overflow-hidden border border-border bg-surface shrink-0 flex items-center justify-center`}>
            <img src={shown} alt="Logo preview" className="w-full h-full object-contain" />
          </div>
          <p className="flex-1 min-w-0 text-xs text-muted truncate">{file ? file.name : 'Current logo'}</p>
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="px-2.5 py-1.5 rounded-[6px] border border-border bg-surface text-text hover:bg-surface-2 text-xs font-medium cursor-pointer"
          >
            Change
          </button>
          <button
            type="button"
            title="Remove logo"
            aria-label="Remove logo"
            onClick={() => (file ? onFile(null) : onRemoveCurrent?.())}
            className="p-1.5 rounded-[6px] text-danger hover:bg-danger/10 cursor-pointer"
          >
            <Trash2 size={15} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="w-full flex flex-col items-center justify-center p-4 border-2 border-dashed rounded-[10px] border-border hover:border-muted hover:bg-surface-2 cursor-pointer"
        >
          <Upload size={18} className="text-muted mb-1.5" />
          <span className="text-xs font-semibold text-text">Click to upload a logo</span>
          <span className="text-[11px] text-muted mt-0.5">{hint || 'PNG, JPG, WebP or AVIF, up to 5MB'}</span>
        </button>
      )}
      {error && <p role="alert" className="text-[11px] text-danger">{error}</p>}
    </div>
  );
};
