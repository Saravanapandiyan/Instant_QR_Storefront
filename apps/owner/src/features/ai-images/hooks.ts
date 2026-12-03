import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { aiImagesApi, type AiImageOptions } from './aiImagesApi';
import { getOwnerSocket } from '../../lib/socket';
import { toast } from '../../components/ui';

export function useAiImageOptions(restaurantId?: string, active = true) {
  return useQuery({
    queryKey: ['ai-image-options', restaurantId || 'new'],
    queryFn: () => aiImagesApi.options(restaurantId),
    enabled: active,
    staleTime: 0,
  }).data;
}

export function useAiImageJobs(restaurantId?: string, active = true) {
  const queryClient = useQueryClient();
  const data = useQuery({
    queryKey: ['ai-image-jobs', restaurantId || 'all'],
    queryFn: () => aiImagesApi.jobs(restaurantId),
    enabled: active,
    // Live updates come over the socket. This slow check only covers a missed event while
    // photos are still being made (Gemini batches can take hours), and stops when none are left.
    refetchInterval: (query) => (query.state.data?.pendingProductIds.length ? 120_000 : false),
  }).data;

  // When photos finish, reload the dishes so the new pictures appear without a page refresh
  const pending = data?.pendingProductIds.length ?? 0;
  const previous = useRef(pending);
  useEffect(() => {
    if (pending < previous.current) {
      void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'ai-image-jobs' });
    }
    previous.current = pending;
  }, [pending, queryClient]);
  return data;
}

/** Joins the restaurant rooms and refreshes jobs and dishes when AI photos arrive */
export function useAiImageEvents(restaurantIds: string[]) {
  const queryClient = useQueryClient();
  const key = restaurantIds.join(',');

  useEffect(() => {
    if (!key) return;
    const socket = getOwnerSocket();
    const join = () =>
      key.split(',').forEach((restaurantId) => socket.emit('join:restaurant', { restaurantId }));
    const handle = (event: { done: number; failed: number }) => {
      if (event.done) toast.success(`${event.done} AI dish photo(s) added to your menu.`);
      if (event.failed) toast.error(`${event.failed} AI dish photo(s) could not be generated.`);
      void queryClient.invalidateQueries(); // dishes and job status
    };

    // After a reconnect, rejoin and check at once instead of waiting for the slow check
    const onReconnect = () => {
      join();
      void queryClient.invalidateQueries({ queryKey: ['ai-image-jobs'] });
    };
    join();
    socket.on('connect', onReconnect);
    socket.on('ai-images:updated', handle);
    return () => {
      socket.off('connect', onReconnect);
      socket.off('ai-images:updated', handle);
    };
  }, [key]);
}

/** How many images the owner can still queue in one request */
export function aiImageLimit(options?: AiImageOptions): number {
  if (!options?.enabled) return 0;
  return Math.max(
    0,
    Math.min(
      options.maxPerRequest,
      options.remainingThisMonth ?? Infinity,
      options.creditsPerImage > 0
        ? Math.floor(Math.max(0, options.creditBalance) / options.creditsPerImage)
        : Infinity,
    ),
  );
}

export function describeAiLimits(options: AiImageOptions): string {
  const parts = [`Up to ${options.maxPerRequest} per request`];
  if (options.remainingThisMonth !== null) {
    parts.push(`${options.remainingThisMonth} left this month`);
  }
  parts.push(
    options.creditsPerImage > 0
      ? `${options.creditsPerImage} credit(s) each, balance ${options.creditBalance}`
      : 'free of credits',
  );
  return parts.join(' • ');
}
