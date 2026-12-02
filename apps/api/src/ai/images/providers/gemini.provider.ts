import { GeminiApiError, GeminiBatchClient } from '../gemini-batch.client';
import {
  BatchImageProvider,
  BatchPoll,
  GenerateRequest,
  GeneratedImage,
  GenerationMode,
  ProviderContext,
  ProviderError,
  ProviderSettings,
  redact,
} from './provider.types';

export function toProviderError(err: unknown, credentials = {}): ProviderError {
  if (err instanceof ProviderError) return err;
  const message = redact(String((err as any)?.message || 'Gemini request failed'), credentials);
  if (!(err instanceof GeminiApiError)) {
    return new ProviderError(message, 'temporary', { billable: 'unknown' });
  }
  const status = err.status;
  const details = { code: status ? String(status) : undefined };
  if (err.timedOut) return new ProviderError(message, 'timeout', { billable: 'unknown' });
  if (err.noImage) return new ProviderError(message, 'invalid_image', { billable: 'yes' });
  if (status === 401 || status === 403 || /api key/i.test(message)) {
    return new ProviderError(message, 'auth', details);
  }
  if (status === 429) {
    return new ProviderError(message, /quota|billing/i.test(message) ? 'quota' : 'rate_limit', details);
  }
  if (status === 400 || status === 404 || (!status && err.permanent)) {
    return new ProviderError(message, 'config', details);
  }
  return new ProviderError(message, 'temporary', { ...details, billable: 'unknown' });
}

/** Google Gemini: Batch API by default, or one immediate request per image */
export class GeminiImageProvider implements BatchImageProvider {
  readonly id = 'gemini';
  readonly label = 'Google Gemini';
  readonly maxBatchSize = 30;
  readonly credentialFields = [
    {
      key: 'apiKey',
      label: 'API key',
      help: 'Create it in Google AI Studio. Image generation also needs billing enabled.',
      secret: true,
      pattern: /^[\w.-]{20,200}$/,
      env: 'GEMINI_API_KEY',
    },
  ];
  readonly optionFields = [
    {
      key: 'mode',
      label: 'Delivery speed',
      help: 'batch: cheaper, can take up to 24 hours. immediate: within seconds, costs more.',
      group: 'quality' as const,
      type: 'select' as const,
      choices: ['batch', 'immediate'],
    },
    {
      key: 'aspectRatio',
      label: 'Picture shape',
      help: '3:2 matches the dish cards. 1:1 is square and gets cropped.',
      group: 'quality' as const,
      type: 'select' as const,
      choices: ['3:2', '1:1'],
    },
    {
      key: 'batchUsdPerImage',
      label: 'Price per image, batch (USD)',
      help: 'Taken from the Google price list.',
      group: 'price' as const,
      type: 'number' as const,
      min: 0,
      max: 10,
    },
    {
      key: 'immediateUsdPerImage',
      label: 'Price per image, immediate (USD)',
      help: 'Taken from the Google price list.',
      group: 'price' as const,
      type: 'number' as const,
      min: 0,
      max: 10,
    },
  ];
  readonly models = [
    { id: 'gemini-3.1-flash-lite-image', label: 'Gemini 3.1 Flash Lite Image' },
    { id: 'gemini-nano-banana-2.1', label: 'Nano Banana 2.1' },
    { id: 'gemini-2.5-flash-image', label: 'Gemini 2.5 Flash Image (ends 15 Mar 2027)' },
  ];
  readonly modelPattern = /^gemini-[a-z0-9.-]+$/;
  readonly validationNote =
    'Checks the key and model without generating an image. It does not prove billing is enabled.';

  constructor(private readonly client: GeminiBatchClient) {}

  defaults(): ProviderSettings {
    return {
      enabled: false,
      model: 'gemini-3.1-flash-lite-image',
      concurrency: 2,
      requestsPerMinute: 60,
      dailyLimit: 0,
      monthlyLimit: 0,
      monthlyCostLimitUsd: 0,
      maxRetries: 2,
      timeoutSeconds: 60,
      options: {
        mode: 'batch',
        aspectRatio: '3:2',
        batchUsdPerImage: 0.0168,
        immediateUsdPerImage: 0.0336,
      },
      credentials: {},
    };
  }

  mode(settings: ProviderSettings): GenerationMode {
    return settings.options.mode === 'immediate' ? 'sync' : 'batch';
  }

  estimateCostUsd({ options }: ProviderSettings, mode: GenerationMode): number {
    return Number(mode === 'batch' ? options.batchUsdPerImage : options.immediateUsdPerImage);
  }

  private async run<T>(context: ProviderContext, action: (key: string) => Promise<T>): Promise<T> {
    const key = context.credentials.apiKey;
    if (!key) throw new ProviderError('Gemini API key is required', 'config');
    try {
      return await action(key);
    } catch (err) {
      throw toProviderError(err, context.credentials);
    }
  }

  validate(context: ProviderContext): Promise<void> {
    return this.run(context, (key) => this.client.checkModel(key, context.model));
  }

  generate(request: GenerateRequest, context: ProviderContext): Promise<GeneratedImage> {
    return this.run(context, async (key) => ({
      data: await this.client.generateNow(
        key,
        context.model,
        request.prompt,
        String(context.options.aspectRatio),
        context.timeoutMs,
      ),
    }));
  }

  submit(reference: string, requests: GenerateRequest[], context: ProviderContext): Promise<string> {
    return this.run(context, (key) =>
      this.client.submit(key, context.model, reference, requests, String(context.options.aspectRatio)),
    );
  }

  find(reference: string, context: ProviderContext): Promise<string | null> {
    return this.run(context, (key) => this.client.findByDisplayName(key, reference));
  }

  poll(handle: string, keys: string[], context: ProviderContext): Promise<BatchPoll> {
    return this.run(context, async (key) => {
      const status = await this.client.getStatus(key, handle, keys);
      return {
        state: status.state,
        error: status.error,
        results: status.results.map((r) => ({
          key: r.key,
          data: r.data,
          error: r.data
            ? undefined
            : new ProviderError(r.error || 'No image returned', 'rejected', { billable: 'unknown' }),
        })),
      };
    });
  }
}
