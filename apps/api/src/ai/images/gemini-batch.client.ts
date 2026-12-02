import { Injectable, Logger } from '@nestjs/common';

/**
 * All Gemini image request/response handling lives here: the batch format is only partly
 * documented, so parsing is deliberately tolerant and unknown shapes are logged.
 */

const BASE = 'https://generativelanguage.googleapis.com/v1beta';

export type BatchState = 'running' | 'succeeded' | 'failed' | 'cancelled' | 'expired';

export interface ImagePrompt {
  key: string;
  prompt: string;
}

export interface ImageResult {
  key: string;
  data?: Buffer;
  error?: string;
}

export interface BatchStatus {
  state: BatchState;
  results: ImageResult[];
  error?: string;
}

export class GeminiApiError extends Error {
  constructor(
    message: string,
    /** Permanent errors (bad request, no billing) are not retried */
    public readonly permanent: boolean,
    public readonly status?: number,
    public readonly timedOut = false,
    public readonly noImage = false,
  ) {
    super(message);
  }
}

@Injectable()
export class GeminiBatchClient {
  private readonly logger = new Logger(GeminiBatchClient.name);

  private async call(key: string, path: string, body?: unknown, timeoutMs = 60000): Promise<any> {
    let res: Response;
    try {
      res = await fetch(`${BASE}/${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err: any) {
      const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      throw new GeminiApiError(`Network error: ${err.message}`, false, undefined, timedOut);
    }

    const data: any = await res.json().catch(() => null);
    if (!res.ok) {
      const permanent = res.status >= 400 && res.status < 500 && res.status !== 429;
      throw new GeminiApiError(
        data?.error?.message || `Gemini returned ${res.status}`,
        permanent,
        res.status,
      );
    }
    return data;
  }

  private requestBody(model: string, prompt: string, aspectRatio: string) {
    return {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseModalities: ['IMAGE'],
        // 2.5 Flash Image has a single resolution and no size option
        imageConfig: { aspectRatio, ...(model.startsWith('gemini-2.5') ? {} : { imageSize: '1K' }) },
      },
    };
  }

  /** Free check that the key works and the model exists */
  async checkModel(key: string, model: string): Promise<void> {
    await this.call(key, `models/${model}`);
  }

  /** One immediate image */
  async generateNow(
    key: string,
    model: string,
    prompt: string,
    aspectRatio: string,
    timeoutMs = 60000,
  ): Promise<Buffer> {
    const data = await this.call(
      key,
      `models/${model}:generateContent`,
      this.requestBody(model, prompt, aspectRatio),
      timeoutMs,
    );
    const result = this.readImage(data);
    if (!result.data) throw new GeminiApiError(result.error!, false, 200, false, true);
    return result.data;
  }

  /** Submits all prompts as one batch and returns its name ("batches/...") */
  async submit(
    key: string,
    model: string,
    displayName: string,
    prompts: ImagePrompt[],
    aspectRatio: string,
  ): Promise<string> {
    const data = await this.call(key, `models/${model}:batchGenerateContent`, {
      batch: {
        display_name: displayName,
        input_config: {
          requests: {
            requests: prompts.map((p) => ({
              request: this.requestBody(model, p.prompt, aspectRatio),
              metadata: { key: p.key },
            })),
          },
        },
      },
    });
    const name = data?.name || data?.batch?.name;
    if (!name) {
      this.logger.error(`Unknown batch submit response: ${JSON.stringify(data).slice(0, 500)}`);
      // Not permanent: the batch is looked up by display name before anything else happens
      throw new GeminiApiError('Gemini did not return a batch name', false);
    }
    return name;
  }

  /** Finds a batch by our reference. Throws when the search could not be completed. */
  async findByDisplayName(key: string, displayName: string): Promise<string | null> {
    let pageToken = '';
    for (let page = 0; page < 30; page++) {
      const data = await this.call(
        key,
        `batches?pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`,
      );
      const list: any[] = data?.operations || data?.batches || [];
      const match = list.find(
        (b) => (b?.metadata?.displayName || b?.displayName) === displayName,
      );
      if (match?.name) return match.name;
      pageToken = data?.nextPageToken || '';
      if (!pageToken) return null;
    }
    throw new GeminiApiError('Too many batches to search', false);
  }

  /** `keys` are in submit order and used when a result carries no metadata key */
  async getStatus(key: string, batchName: string, keys: string[]): Promise<BatchStatus> {
    const data = await this.call(key, batchName, undefined, 120000);
    const rawState = String(data?.metadata?.state || data?.state || '');

    if (/FAILED$/.test(rawState)) {
      return { state: 'failed', results: [], error: data?.error?.message || 'Batch failed' };
    }
    if (/CANCELLED$/.test(rawState)) return { state: 'cancelled', results: [] };
    if (/EXPIRED$/.test(rawState)) return { state: 'expired', results: [] };
    if (data?.done && data?.error) {
      return { state: 'failed', results: [], error: data.error.message };
    }
    if (!/SUCCEEDED$/.test(rawState)) return { state: 'running', results: [] };

    const container = [data?.response, data?.metadata?.output, data?.output, data?.dest]
      .map((c) => c?.inlinedResponses || c?.inlined_responses)
      .find(Boolean);
    const list: any[] | undefined = Array.isArray(container)
      ? container
      : container?.inlinedResponses || container?.inlined_responses;

    if (!list) {
      this.logger.error(`Unknown batch result shape: ${JSON.stringify(data).slice(0, 500)}`);
      return { state: 'failed', results: [], error: 'Batch results were in an unknown format' };
    }

    return {
      state: 'succeeded',
      results: list.map((entry, index) => {
        // Position is trusted only when every request has exactly one result
        const key =
          entry?.metadata?.key ||
          entry?.key ||
          (list.length === keys.length ? keys[index] : `unknown-${index}`);
        if (entry?.error) return { key, error: entry.error.message || 'Generation failed' };
        return { key, ...this.readImage(entry?.response || entry?.output) };
      }),
    };
  }

  private readImage(response: any): { data?: Buffer; error?: string } {
    const parts: any[] = response?.candidates?.[0]?.content?.parts || [];
    const inline = parts.map((p) => p?.inlineData || p?.inline_data).find((d) => d?.data);
    if (inline) return { data: Buffer.from(inline.data, 'base64') };
    const reason =
      response?.promptFeedback?.blockReason ||
      response?.candidates?.[0]?.finishReason ||
      'no image returned';
    return { error: `No image generated (${reason})` };
  }
}
