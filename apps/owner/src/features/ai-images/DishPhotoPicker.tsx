import React, { useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw, Trash2, Upload, X, Check } from 'lucide-react';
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
    'px-3 py-1.5 rounded-lg bg-surface border border-border hover:bg-surface-2 text-text text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50';

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/70">
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-surface border border-border rounded-2xl shadow-2xl p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-text truncate">Photo for {dishName || 'this dish'}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 text-muted hover:text-text cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Stock photos</span>
            <button type="button" onClick={() => search(true)} disabled={isSearching} className={secondary}>
              {isSearching ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
              Search again
            </button>
          </div>
          {message && <p className="text-xs text-amber-600">{message}</p>}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {candidates.map((c) => (
              <div key={c.url} className="space-y-1">
                <button
                  type="button"
                  onClick={() => choose({ imageUrl: c.url, imageCredit: c.credit, generateImage: false, imageStatus: 'matched' })}
                  className={`relative block w-full aspect-[3/2] rounded-lg overflow-hidden border-2 cursor-pointer ${
                    currentUrl === c.url ? 'border-primary' : 'border-transparent hover:border-primary/60'
                  }`}
                >
                  <img src={c.thumbUrl} alt={c.description || dishName} className="w-full h-full object-cover" />
                  {currentUrl === c.url && <Check className="absolute top-1 right-1 w-4 h-4 p-0.5 rounded-full bg-primary text-white" />}
                </button>
                <a href={c.credit.link} target="_blank" rel="noreferrer" className="block text-[10px] text-muted hover:underline truncate">
                  {c.credit.name} · {c.credit.source === 'pexels' ? 'Pexels' : 'Unsplash'}
                </a>
              </div>
            ))}
          </div>
          {!isSearching && candidates.length === 0 && !message && <p className="text-xs text-muted">No stock photos found.</p>}
        </div>

        {aiPending ? (
          <p className="text-xs font-semibold text-primary">An AI photo is pending for this dish.</p>
        ) : (
          aiOptions?.enabled && (
            <div className="p-3 rounded-xl border border-primary/30 bg-primary/5 space-y-1.5">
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
                className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                                {aiSelected ? 'Cancel AI photo' : 'Generate with AI'}
              </button>
              <p className="text-[11px] text-muted">
                {describeAiLimits(aiOptions)}. Photos are created after saving and can take up to 24 hours.
                {!aiSelected && !canSelectAi && ' Limit reached.'}
              </p>
            </div>
          )
        )}

        <div className="space-y-2 border-t border-border pt-3">
          <div className="flex flex-wrap gap-2">
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/avif" className="hidden" onChange={(e) => handleFile(e.target.files?.[0])} />
            <button type="button" onClick={() => fileRef.current?.click()} disabled={isUploading} className={secondary}>
              {isUploading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
              Upload photo
            </button>
            {currentUrl && (
              <button type="button" onClick={() => choose({ imageUrl: '', generateImage: false })} className={secondary}>
                <Trash2 className="w-3 h-3" /> Remove photo
              </button>
            )}
            {currentUrl && <img src={getMediaUrl(currentUrl) || currentUrl} alt="Current" className="w-12 h-8 rounded object-cover" />}
          </div>
          <div className="flex gap-2">
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Or paste an https image link"
              className="flex-1 px-2.5 py-1.5 rounded-lg border border-border bg-surface text-xs text-text"
            />
            <button
              type="button"
              disabled={!url.trim().startsWith('https://')}
              onClick={() => choose({ imageUrl: url.trim(), generateImage: false, imageStatus: 'provided' })}
              className={secondary}
            >
              Use link
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
