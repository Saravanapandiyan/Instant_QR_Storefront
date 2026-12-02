import { request } from '../../lib/api-client';

export interface PhotoCredit {
  source: 'unsplash' | 'pexels';
  name: string;
  link: string;
  downloadLocation?: string;
}

export interface ImageCandidate {
  url: string;
  thumbUrl: string;
  description: string;
  credit: PhotoCredit;
}

export type ImageStatus = 'matched' | 'unverified' | 'unmatched' | 'skipped' | 'provided';

export interface AiImageOptions {
  enabled: boolean;
  maxPerRequest: number;
  monthlyLimit: number;
  remainingThisMonth: number | null;
  creditsPerImage: number;
  creditBalance: number;
}

export interface QueueResult {
  jobId: string | null;
  queued: number;
  skipped: { productId: string; name: string; reason: string }[];
  message: string;
}

export interface AiImageJobSummary {
  id: string;
  restaurantId: string;
  restaurantName: string;
  status: string;
  total: number;
  pending: number;
  done: number;
  failed: number;
  skipped: number;
  error: string | null;
  unread: boolean;
  createdAt: string;
  completedAt: string | null;
}

export interface AiImageJobList {
  jobs: AiImageJobSummary[];
  pendingProductIds: string[];
  retryableProductIds: string[];
  unread: number;
}

export const aiImagesApi = {
  search: (dishName: string, categoryName?: string, refresh = false) =>
    request<{ imageStatus: ImageStatus; imageUrl: string; imageCandidates: ImageCandidate[] }>(
      '/ai/dish-image',
      { method: 'POST', data: { dishName, categoryName, refresh } },
    ),

  upload: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ imageUrl: string }>('/ai/dish-image/upload', {
      method: 'POST',
      data: formData,
    });
  },

  options: (restaurantId?: string) =>
    request<AiImageOptions>('/ai/image-options', { params: { restaurantId } }),

  jobs: (restaurantId?: string) =>
    request<AiImageJobList>('/ai/image-jobs', { params: { restaurantId } }),

  queue: (restaurantId: string, productIds: string[], idempotencyKey?: string) =>
    request<QueueResult>('/ai/image-jobs', {
      method: 'POST',
      data: { restaurantId, productIds, idempotencyKey },
    }),

  cancel: (jobId: string) =>
    request<{ cancelled: number }>(`/ai/image-jobs/${jobId}/cancel`, { method: 'POST' }),

  retry: (restaurantId: string) =>
    request<QueueResult>('/ai/image-jobs/retry', { method: 'POST', data: { restaurantId } }),

  markSeen: () => request('/ai/image-jobs/seen', { method: 'POST' }),
};
