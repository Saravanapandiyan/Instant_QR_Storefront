import sharp from 'sharp';
import { GeminiApiError, GeminiBatchClient } from './gemini-batch.client';
import { cleanDishName } from './image-search.service';
import { classifyCloudflareError, CloudflareImageProvider, msUntilNextUtcMidnight } from './providers/cloudflare.provider';
import { toProviderError } from './providers/gemini.provider';
import { redact } from './providers/provider.types';
import { isPrivateAddress, isStockPhotoUrl, validateGeneratedImage } from '../../common/storage/dish-image.util';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const context = {
  model: '@cf/black-forest-labs/flux-1-schnell',
  credentials: { accountId: 'a'.repeat(32), apiToken: 'secret-token-1234567890' },
  options: { steps: 4 },
  timeoutMs: 1000,
};

afterEach(() => jest.restoreAllMocks());

describe('Cloudflare adapter', () => {
  const provider = new CloudflareImageProvider();

  it('sends only prompt and steps and decodes the image', async () => {
    const spy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(json({ success: true, result: { image: Buffer.from('img').toString('base64') } }));
    const image = await provider.generate({ key: '1', prompt: 'x'.repeat(3000) }, context);
    expect(image.data.toString()).toBe('img');
    const [url, init] = spy.mock.calls[0] as any;
    expect(url).toContain(`/accounts/${'a'.repeat(32)}/ai/run/@cf/black-forest-labs/flux-1-schnell`);
    const body = JSON.parse(init.body);
    expect(Object.keys(body)).toEqual(['prompt', 'steps']);
    expect(body.prompt).toHaveLength(2048);
  });

  it.each([
    [429, 3036, 'quota'],
    [429, 3040, 'rate_limit'],
    [408, 3007, 'timeout'],
    [408, 3008, 'timeout'],
    [400, 5007, 'config'],
    [410, 5028, 'config'],
    [403, 5035, 'config'],
    [401, 10000, 'auth'],
    [500, undefined, 'temporary'],
    [413, 3006, 'rejected'],
  ])('classifies HTTP %s code %s as %s', (status, code, kind) => {
    expect(classifyCloudflareError(status as number, code as number, 'm').kind).toBe(kind);
  });

  it('reports empty responses, timeouts and bad account IDs without leaking the token', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json({ success: true, result: {} }));
    await expect(provider.generate({ key: '1', prompt: 'p' }, context)).rejects.toMatchObject({
      kind: 'invalid_image',
    });
    jest.spyOn(globalThis, 'fetch').mockRejectedValueOnce(Object.assign(new Error('t'), { name: 'TimeoutError' }));
    await expect(provider.generate({ key: '1', prompt: 'p' }, context)).rejects.toMatchObject({
      kind: 'timeout',
      details: { billable: 'unknown' },
    });
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        json({ success: false, errors: [{ code: 1, message: `bad ${context.credentials.apiToken}` }] }, 401),
      );
    await expect(provider.generate({ key: '1', prompt: 'p' }, context)).rejects.toThrow('bad [hidden]');
    await expect(
      provider.generate({ key: '1', prompt: 'p' }, { ...context, credentials: { accountId: '../x', apiToken: 't' } }),
    ).rejects.toMatchObject({ kind: 'config' });
  });

  it('estimates cost from the configured neuron rates', () => {
    expect(provider.estimateCostUsd(provider.defaults())).toBeCloseTo((57.6 * 0.011) / 1000, 10);
  });
});

describe('Gemini adapter and helpers', () => {
  it('classifies errors', () => {
    const kind = (status: number | undefined, message: string, permanent = false) =>
      toProviderError(new GeminiApiError(message, permanent, status)).kind;
    expect(kind(403, 'denied', true)).toBe('auth');
    expect(kind(400, 'API key not valid', true)).toBe('auth');
    expect(kind(400, 'bad field', true)).toBe('config');
    expect(kind(429, 'You exceeded your quota')).toBe('quota');
    expect(kind(429, 'Slow down')).toBe('rate_limit');
    expect(kind(503, 'busy')).toBe('temporary');
  });

  it('reads batch results by key or position, including item errors', async () => {
    const image = { candidates: [{ content: { parts: [{ inlineData: { data: 'aGk=' } }] } }] };
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      json({
        metadata: { state: 'BATCH_STATE_SUCCEEDED' },
        done: true,
        response: {
          inlinedResponses: {
            inlinedResponses: [{ response: image, metadata: { key: 'b' } }, { error: { message: 'blocked' } }],
          },
        },
      }),
    );
    const status = await new GeminiBatchClient().getStatus('k', 'batches/1', ['a', 'z']);
    expect(status.results[0]).toMatchObject({ key: 'b', data: Buffer.from('hi') });
    expect(status.results[1]).toEqual({ key: 'z', error: 'blocked' });
  });

  it('validates generated images and stores 480x320 WebP', async () => {
    const png = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: '#a40' } })
      .png()
      .toBuffer();
    const meta = await sharp(await validateGeneratedImage(png)).metadata();
    expect(meta).toMatchObject({ width: 480, height: 320, format: 'webp' });
    await expect(validateGeneratedImage(Buffer.alloc(500, 1))).rejects.toThrow();
  });

  it('redacts secrets, cleans dish names and guards image URLs', () => {
    expect(redact('url?key=abc123 Bearer tok.en', {})).toBe('url?key=[hidden] Bearer [hidden]');
    expect(cleanDishName('Idli (2 Pcs)')).toBe('Idli');
    for (const ip of ['127.0.0.1', '10.0.0.5', '169.254.169.254', '::1', '::ffff:127.0.0.1']) {
      expect(isPrivateAddress(ip)).toBe(true);
    }
    expect(isStockPhotoUrl('https://images.unsplash.com.evil.test/a')).toBe(false);
  });
});

describe('Cloudflare daily free allowance', () => {
  it('is a quota that waits until just after the 00:00 UTC reset', () => {
    const now = new Date('2026-12-03T07:13:55Z');
    const err = classifyCloudflareError(
      429,
      undefined,
      'AiError: you have used up your daily free allocation of 10,000 neurons, please upgrade',
      now,
    );
    expect(err.kind).toBe('quota');
    const resumeAt = now.getTime() + (err.details.retryAfterMs ?? 0);
    expect(new Date(resumeAt).toISOString()).toBe('2026-12-04T00:02:00.000Z');
    expect(msUntilNextUtcMidnight(new Date('2026-12-03T23:59:00Z'))).toBe(3 * 60 * 1000);
  });

  it('still treats a plain 429 as a short rate limit', () => {
    expect(classifyCloudflareError(429, undefined, 'Too many requests').kind).toBe('rate_limit');
  });
});
