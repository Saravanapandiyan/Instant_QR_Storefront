import React, { useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw, Trash2, Upload, X, Check, ImagePlus, Link2 } from 'lucide-react';
import { aiImagesApi, type AiImageOptions, type ImageCandidate, type PhotoCredit, type ImageStatus } from './aiImagesApi';
import { describeAiLimits } from './hooks';
import { getMediaUrl } from '../../lib/utils';
import { toast } from '../../components/ui';

export interface PhotoChoice {
  imageUrl: string;
  imageCredit?: PhotoCredit;
  generateImage: boolean;
  imageStatus?: ImageStatus;
  file?: File;
}

interface DishPhotoPickerProps {
  dishName: string;
  category?: string;
  currentUrl?: string | null;
  initialCandidates?: ImageCandidate[];
  aiSelected: boolean;
  aiOptions?: AiImageOptions;
  /** False when the per-request limit is used up by other dishes */
  canSelectAi?: boolean;
  aiPending?: boolean;
  /** When given, the file is handed to the caller instead of being uploaded now */
  deferUpload?: boolean;
  onChoose: (choice: PhotoChoice) => void;
  onClose: () => void;
}

export const DishPhotoPicker: React.FC<DishPhotoPickerProps> = ({
  dishName,
  category,
  currentUrl,
  initialCandidates,
  aiSelected,
  aiOptions,
  canSelectAi = true,
  aiPending,
  deferUpload,
  onChoose,
  onClose,
}) => {
  const [candidates, setCandidates] = useState<ImageCandidate[]>(initialCandidates || []);
  const [isSearching, setIsSearching] = useState(false);
  const [message, setMessage] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [url, setUrl] = useState('');
  const [showLink, setShowLink] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const search = async (refresh: boolean) => {
    if (!dishName.trim()) return;
    try {
      setIsSearching(true);
      setMessage('');
      const res = await aiImagesApi.search(dishName.trim(), category, refresh);
      setCandidates(res.imageCandidates);
      if (res.imageStatus === 'skipped') {
        setMessage('Photo search is not available right now (search limit). Try "Search again" later.');
      } else if (res.imageStatus === 'unmatched') {
        setMessage('No photo clearly matches this dish.');
      } else if (res.imageStatus === 'unverified') {
        setMessage('These photos could not be checked automatically. Please look carefully.');
      }
    } catch (err: any) {
      setMessage(err.message || 'Photo search failed.');
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    if (!initialCandidates?.length) void search(false);
  }, []);

  const choose = (choice: PhotoChoice) => {
    onChoose(choice);
    onClose();
  };

  const handleFile = async (file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      toast.error('Please choose a JPG, PNG, WebP or AVIF image under 5MB.');
      return;
    }
    if (deferUpload) {
      choose({ imageUrl: URL.createObjectURL(file), file, generateImage: false });
      return;
    }
    try {
      setIsUploading(true);
      const res = await aiImagesApi.upload(file);
      choose({ imageUrl: res.imageUrl, generateImage: false, imageStatus: 'provided' });
    } catch (err: any) {
      toast.error(err.message || 'Upload failed.');
    } finally {
      setIsUploading(false);
    }
  };

  const secondary =
    'min-h-9 px-3 py-1.5 rounded-lg bg-surface border border-border hover:bg-surface-2 text-text text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50';
  const showAi = !aiPending && aiOptions?.enabled;
  const tile =
    'min-h-[4.5rem] p-3 rounded-xl border flex flex-col items-start justify-center gap-1 text-left cursor-pointer disabled:opacity-50 transition-colors';

  return (
    <div className="fixed inset-0 z-[80] flex items-end md:items-center justify-center md:p-4 bg-black/70" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Photo for ${dishName || 'this dish'}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90dvh] flex flex-col bg-surface border border-border rounded-t-2xl md:rounded-2xl shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-text">Dish photo</h3>
            <p className="text-xs text-muted truncate">{dishName || 'This dish'}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 -mr-2 rounded-xl flex items-center justify-center text-muted hover:text-text hover:bg-surface-2 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {/* Current photo */}
          {currentUrl && (
            <div className="flex items-center gap-3 p-2 rounded-xl bg-surface-2 border border-border">
              <img
                src={getMediaUrl(currentUrl) || currentUrl}
                alt="Current photo"
                className="w-16 h-12 rounded-lg object-cover shrink-0"
              />
              <span className="flex-1 min-w-0 text-xs font-semibold text-text">Current photo</span>
              <button
                type="button"
                onClick={() => choose({ imageUrl: '', generateImage: false })}
                className="min-h-9 px-3 rounded-lg text-danger hover:bg-danger/10 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remove
              </button>
            </div>
          )}

          {/* Main choices */}
          <div className={`grid gap-2 ${showAi ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={isUploading}
              className={`${tile} border-border bg-surface hover:bg-surface-2`}
            >
              {isUploading ? (
                <Loader2 className="w-5 h-5 animate-spin text-primary" />
              ) : (
                <Upload className="w-5 h-5 text-primary" />
              )}
              <span className="text-sm font-bold text-text">Upload photo</span>
              <span className="text-[11px] text-muted leading-snug">From your phone or computer</span>
            </button>
            {showAi && (
              <button
                type="button"
                disabled={!aiSelected && !canSelectAi}
                onClick={() =>
                  choose(
                    aiSelected
                      ? { imageUrl: currentUrl || '', generateImage: false }
                      : { imageUrl: '', generateImage: true },
                  )
                }
                className={`${tile} ${
                  aiSelected ? 'border-primary bg-primary/10' : 'border-primary/30 bg-primary/5 hover:bg-primary/10'
                }`}
              >
                <ImagePlus className="w-5 h-5 text-primary" />
                <span className="text-sm font-bold text-text">{aiSelected ? 'Cancel AI photo' : 'Generate with AI'}</span>
                <span className="text-[11px] text-muted leading-snug">
                  {!aiSelected && !canSelectAi ? 'Limit reached' : 'Made after saving'}
                </span>
              </button>
            )}
          </div>
          {aiPending && <p className="text-xs font-semibold text-primary">An AI photo is being made for this dish.</p>}
          {showAi && (
            <p className="text-[11px] text-muted -mt-2">
              {describeAiLimits(aiOptions!)}. AI photos can take up to 24 hours.
            </p>
          )}

          {/* Stock photos */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-text">Or pick a stock photo</span>
              <button type="button" onClick={() => search(true)} disabled={isSearching} className={secondary}>
                {isSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                Search again
              </button>
            </div>
            {message && <p className="text-xs text-amber-600">{message}</p>}
            {isSearching && candidates.length === 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="aspect-[3/2] rounded-lg bg-surface-2 animate-pulse" />
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {candidates.map((c) => (
                <button
                  key={c.url}
                  type="button"
                  title={`${c.credit.name} · ${c.credit.source === 'pexels' ? 'Pexels' : 'Unsplash'}`}
                  onClick={() => choose({ imageUrl: c.url, imageCredit: c.credit, generateImage: false, imageStatus: 'matched' })}
                  className={`relative block w-full aspect-[3/2] rounded-lg overflow-hidden border-2 cursor-pointer ${
                    currentUrl === c.url ? 'border-primary' : 'border-transparent hover:border-primary/60'
                  }`}
                >
                  <img src={c.thumbUrl} alt={c.description || dishName} className="w-full h-full object-cover" />
                  {currentUrl === c.url && <Check className="absolute top-1 right-1 w-4 h-4 p-0.5 rounded-full bg-primary text-white" />}
                </button>
              ))}
            </div>
            {!isSearching && candidates.length === 0 && !message && <p className="text-xs text-muted">No stock photos found.</p>}
          </div>

          {/* Image link, folded away because few people need it */}
          <div className="border-t border-border pt-3">
            {!showLink ? (
              <button
                type="button"
                onClick={() => setShowLink(true)}
                className="min-h-9 text-xs font-semibold text-muted hover:text-text flex items-center gap-1.5 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" /> Use an image link instead
              </button>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  autoFocus
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://… image link"
                  aria-label="Image link"
                  className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-border bg-surface text-xs text-text"
                />
                <button
                  type="button"
                  disabled={!url.trim().startsWith('https://')}
                  onClick={() => choose({ imageUrl: url.trim(), generateImage: false, imageStatus: 'provided' })}
                  className={`${secondary} h-10`}
                >
                  Use link
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
