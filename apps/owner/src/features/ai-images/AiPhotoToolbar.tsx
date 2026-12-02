import React, { useState } from 'react';
import { Loader2, RefreshCw, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { aiImagesApi, type QueueResult } from './aiImagesApi';
import { aiImageLimit, describeAiLimits, useAiImageJobs, useAiImageOptions } from './hooks';
import { toast } from '../../components/ui';
import type { Product } from '../menu/api/menu-api';

/** Menu page: AI photo status, generation for saved dishes and retry */
export const AiPhotoToolbar: React.FC<{ restaurantId: string; products: Product[] }> = ({
  restaurantId,
  products,
}) => {
  const queryClient = useQueryClient();
  const options = useAiImageOptions(restaurantId, Boolean(restaurantId));
  const jobs = useAiImageJobs(restaurantId);
  const [selected, setSelected] = useState<string[] | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  // One key per opening of the dialog, so a repeated click cannot queue twice
  const [requestKey, setRequestKey] = useState('');

  const pending = jobs?.pendingProductIds || [];
  const retryable = jobs?.retryableProductIds || [];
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

  return (
    <div className="flex flex-wrap items-center gap-2 py-2">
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
          onClick={() => {
            setRequestKey(`${Date.now()}-${Math.random().toString(36).slice(2)}`);
            setSelected(available.filter((p) => !p.imageUrl).slice(0, limit).map((p) => p.id));
          }}
          className={`${button} border-primary/30 bg-primary/10 text-primary`}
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

      {selected && options && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70">
          <div className="w-full max-w-md max-h-[85vh] flex flex-col bg-surface border border-border rounded-2xl shadow-2xl">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <div>
                <h3 className="text-sm font-bold text-text">Generate AI photos</h3>
                <p className="text-[11px] text-muted">{describeAiLimits(options)}</p>
              </div>
              <button type="button" onClick={() => setSelected(null)} aria-label="Close" className="p-1 text-muted cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-3 space-y-1">
              {available.length === 0 && <p className="text-xs text-muted">No dishes available.</p>}
              {[...available]
                .sort((a, b) => Number(Boolean(a.imageUrl)) - Number(Boolean(b.imageUrl)))
                .map((p) => {
                  const checked = selected.includes(p.id);
                  return (
                    <label key={p.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-surface-2 text-xs text-text cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!checked && selected.length >= limit}
                        onChange={() =>
                          setSelected(checked ? selected.filter((id) => id !== p.id) : [...selected, p.id])
                        }
                      />
                      <span className="flex-1 truncate">{p.name}</span>
                      <span className="text-[10px] text-muted">{p.imageUrl ? 'has photo' : 'no photo'}</span>
                    </label>
                  );
                })}
            </div>
            <div className="flex items-center justify-between gap-2 p-4 border-t border-border">
              <span className="text-[11px] text-muted">Added automatically, within 24 hours.</span>
              <button
                type="button"
                disabled={isBusy || selected.length === 0}
                onClick={() => run(() => aiImagesApi.queue(restaurantId, selected, requestKey))}
                className={`${button} border-primary bg-primary text-white`}
              >
                Generate {selected.length} / {limit}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
