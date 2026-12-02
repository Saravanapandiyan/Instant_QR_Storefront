import React, { useEffect, useState } from 'react';
import { Loader2, RefreshCw, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { aiImagesApi, type QueueResult } from './aiImagesApi';
import { aiImageLimit, describeAiLimits, useAiImageJobs, useAiImageOptions } from './hooks';
import { Sheet, toast } from '../../components/ui';
import type { Product } from '../menu/api/menu-api';

/** Menu page: AI photo status, generation for saved dishes and retry */
export const AiPhotoToolbar: React.FC<{
  restaurantId: string;
  products: Product[];
  /** Raise this number to open the dish picker from elsewhere (the phone menu) */
  openSignal?: number;
  /** On phones the Generate button lives in the page's menu instead */
  hideGenerateOnPhone?: boolean;
}> = ({ restaurantId, products, openSignal = 0, hideGenerateOnPhone }) => {
  const queryClient = useQueryClient();
  const options = useAiImageOptions(restaurantId, Boolean(restaurantId));
  const jobs = useAiImageJobs(restaurantId);
  const [selected, setSelected] = useState<string[] | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  // One key per opening of the dialog, so a repeated click cannot queue twice
  const [requestKey, setRequestKey] = useState('');

  const pending = jobs?.pendingProductIds || [];
  const retryable = jobs?.retryableProductIds || [];

  const openPicker = () => {
    const limitNow = aiImageLimit(options);
    setRequestKey(`${Date.now()}-${Math.random().toString(36).slice(2)}`);
    setSelected(
      products
        .filter((p) => !pending.includes(p.id) && !p.imageUrl)
        .slice(0, limitNow)
        .map((p) => p.id),
    );
  };

  useEffect(() => {
    if (openSignal > 0 && options?.enabled) openPicker();
    // Only a new signal opens the picker
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSignal]);

  if (!restaurantId || (!options?.enabled && !pending.length)) return null;

  const limit = aiImageLimit(options);
  const available = products.filter((p) => !pending.includes(p.id));

  const run = async (action: () => Promise<QueueResult>) => {
    try {
      setIsBusy(true);
      const res = await action();
      (res.queued ? toast.success : toast.error)(res.message || 'Nothing to generate.');
      setSelected(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ai-image-jobs'] }),
        queryClient.invalidateQueries({ queryKey: ['ai-image-options'] }),
      ]);
    } catch (err: any) {
      toast.error(err.message || 'Could not queue AI photos.');
    } finally {
      setIsBusy(false);
    }
  };

  const cancelPending = async () => {
    if (!window.confirm('Cancel all pending AI photos for this restaurant? Credits are returned.')) return;
    try {
      setIsBusy(true);
      for (const job of jobs?.jobs.filter((j) => j.pending > 0) || []) {
        await aiImagesApi.cancel(job.id);
      }
      toast.success('Pending AI photos cancelled.');
      await queryClient.invalidateQueries();
    } catch (err: any) {
      toast.error(err.message || 'Could not cancel.');
    } finally {
      setIsBusy(false);
    }
  };

  const button =
    'h-8 px-3 rounded-[8px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50';

  const showGenerate = Boolean(options?.enabled);
  const hasPhoneContent = pending.length > 0 || (showGenerate && retryable.length > 0);

  return (
    <div
      className={`flex-wrap items-center gap-2 py-1 md:py-2 ${
        hideGenerateOnPhone && !hasPhoneContent ? 'hidden md:flex' : 'flex'
      }`}
    >
      {pending.length > 0 && (
        <span className="text-xs font-semibold text-primary flex items-center gap-1.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          {pending.length} AI photo(s) pending
        </span>
      )}
      {pending.length > 0 && (
        <button
          type="button"
          disabled={isBusy}
          onClick={cancelPending}
          className={`${button} border-border bg-surface text-text`}
        >
          <X className="w-3.5 h-3.5" /> Cancel pending
        </button>
      )}
      {options?.enabled && (
        <button
          type="button"
          onClick={openPicker}
          className={`${button} border-primary/30 bg-primary/10 text-primary ${hideGenerateOnPhone ? 'hidden md:flex' : ''}`}
        >
          Generate AI photos
        </button>
      )}
      {options?.enabled && retryable.length > 0 && (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => run(() => aiImagesApi.retry(restaurantId))}
          className={`${button} border-border bg-surface text-text`}
        >
          <RefreshCw className="w-3.5 h-3.5" /> Retry failed ({retryable.length})
        </button>
      )}

      {options && (
        <Sheet
          isOpen={Boolean(selected)}
          onClose={() => setSelected(null)}
          title="Generate AI photos"
          footer={
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted">Added automatically, within 24 hours.</span>
              <button
                type="button"
                disabled={isBusy || !selected?.length}
                onClick={() => selected && run(() => aiImagesApi.queue(restaurantId, selected, requestKey))}
                className={`${button} h-10 md:h-8 border-primary bg-primary text-white shrink-0`}
              >
                Generate {selected?.length || 0} / {limit}
              </button>
            </div>
          }
        >
          <p className="text-[11px] text-muted mb-2">{describeAiLimits(options)}</p>
          <div className="space-y-1">
            {available.length === 0 && <p className="text-xs text-muted">No dishes available.</p>}
            {selected &&
              [...available]
                .sort((a, b) => Number(Boolean(a.imageUrl)) - Number(Boolean(b.imageUrl)))
                .map((p) => {
                  const checked = selected.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className="flex items-center gap-3 px-2 py-2.5 md:py-1.5 rounded-lg hover:bg-surface-2 text-sm md:text-xs text-text cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        className="w-4 h-4 shrink-0"
                        checked={checked}
                        disabled={!checked && selected.length >= limit}
                        onChange={() =>
                          setSelected(checked ? selected.filter((id) => id !== p.id) : [...selected, p.id])
                        }
                      />
                      <span className="flex-1 truncate">{p.name}</span>
                      <span className="text-[10px] text-muted shrink-0">{p.imageUrl ? 'has photo' : 'no photo'}</span>
                    </label>
                  );
                })}
          </div>
        </Sheet>
      )}
    </div>
  );
};
