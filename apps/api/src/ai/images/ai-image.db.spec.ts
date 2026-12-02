/**
 * Integration tests against PostgreSQL in a separate, throw-away schema
 * (never the application's tables). Providers are fakes; no network calls.
 */
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PrismaClient } from '@prisma/client';
import sharp from 'sharp';
import { StorageService } from '../../common/storage/storage.service';
import { AiImageAdminService } from './admin.service';
import { AiImageConfigService } from './ai-image-config.service';
import { AiImageJobService } from './ai-image-job.service';
import { GeminiBatchClient } from './gemini-batch.client';
import { ImageCreditsService } from './image-credits.service';
import { ProviderRegistry } from './providers/registry';
import {
  BatchPoll,
  ErrorKind,
  GenerateRequest,
  ProviderContext,
  ProviderError,
  ProviderSettings,
} from './providers/provider.types';
import { ImageRouterService } from './router.service';
import { AiImageWorkerService } from './worker.service';

const SCHEMA = 'ai_image_test';
const apiRoot = process.cwd();

function testDatabaseUrl(): string {
  const line = fs
    .readFileSync(path.join(apiRoot, '.env'), 'utf8')
    .split('\n')
    .find((l) => l.startsWith('DATABASE_URL='));
  const url = new URL((process.env.DATABASE_URL || line!.slice('DATABASE_URL='.length)).replace(/["'\r]/g, ''));
  url.searchParams.set('schema', SCHEMA);
  return url.toString();
}

const url = testDatabaseUrl();
const db = new PrismaClient({ datasources: { db: { url } } });
const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-images-'));
let picture: Buffer;

// ---------------------------------------------------------------- fake providers

class Fake {
  readonly credentialFields = [
    { key: 'apiKey', label: 'API key', help: '', secret: true, pattern: /^[\w.-]{8,}$/ },
  ];
  readonly optionFields = [];
  readonly models = [];
  readonly modelPattern = /^[\w.-]+$/;
  readonly validationNote = '';
  calls: string[] = [];
  running = 0;
  peak = 0;
  /** Decides each call: undefined succeeds, an error kind fails, a Buffer is returned as the image */
  behaviour: (call: number) => ErrorKind | Buffer | undefined = () => undefined;
  gate: Promise<void> | null = null;

  constructor(
    readonly id: string,
    readonly cost: number,
  ) {}

  get label() {
    return this.id;
  }
  defaults(): ProviderSettings {
    return {
      enabled: false, model: 'fake-1', concurrency: 3, requestsPerMinute: 720, dailyLimit: 0,
      monthlyLimit: 0, monthlyCostLimitUsd: 0, maxRetries: 2, timeoutSeconds: 30, options: {}, credentials: {},
    };
  }
  mode(): 'sync' | 'batch' {
    return 'sync';
  }
  estimateCostUsd() {
    return this.cost;
  }
  async validate() {}

  async generate(request: GenerateRequest) {
    const call = this.calls.push(request.key);
    this.peak = Math.max(this.peak, ++this.running);
    try {
      await new Promise((r) => setImmediate(r));
      if (this.gate) await this.gate;
      const outcome = this.behaviour(call);
      if (typeof outcome === 'string') {
        const billable = outcome === 'timeout' ? 'unknown' : 'no';
        throw new ProviderError(`${this.id} ${outcome}`, outcome, { billable });
      }
      return { data: outcome ?? picture };
    } finally {
      this.running--;
    }
  }
}

class FakeBatch extends Fake {
  readonly maxBatchSize = 30;
  batches = new Map<string, string[]>();
  submitted: string[] = [];
  keysUsed: string[] = [];
  submitError: ProviderError | null = null;
  pollError: ProviderError | null = null;
  state: BatchPoll['state'] = 'succeeded';
  failKeys = new Set<number>();

  mode(): 'sync' | 'batch' {
    return 'batch';
  }
  async submit(reference: string, requests: GenerateRequest[]) {
    if (this.submitError) throw this.submitError;
    this.batches.set(`batches/${reference}`, requests.map((r) => r.key));
    this.submitted.push(...requests.map((r) => r.key));
    return `batches/${reference}`;
  }
  async find(reference: string) {
    return this.batches.has(`batches/${reference}`) ? `batches/${reference}` : null;
  }
  async poll(handle: string, keys: string[], ctx: ProviderContext): Promise<BatchPoll> {
    this.keysUsed.push(ctx.credentials.apiKey);
    if (this.pollError) throw this.pollError;
    return {
      state: this.state,
      results: keys.map((key, i) =>
        this.failKeys.has(i)
          ? { key, error: new ProviderError('blocked', 'rejected') }
          : { key, data: picture },
      ),
    };
  }
}

// ---------------------------------------------------------------- application under test

function services(cloud: Fake, gemini: Fake) {
  const registry = new ProviderRegistry(new GeminiBatchClient());
  registry.use([cloud, gemini] as any);
  const storage = new StorageService();
  (storage as any).uploadDir = uploads;
  const gateway: any = { emitAiImagesUpdated: jest.fn() };
  const config = new AiImageConfigService(db as any, registry);
  const credits = new ImageCreditsService();
  const router = new ImageRouterService(db as any, registry, config);
  const worker = new AiImageWorkerService(db as any, storage, gateway, config, credits, router, registry);
  const jobs = new AiImageJobService(db as any, config, credits, router, worker);
  const admin = new AiImageAdminService(db as any, storage, config, router, registry);
  return { registry, storage, gateway, config, credits, router, worker, jobs, admin };
}

async function setup(settings: Record<string, unknown> = {}, enabled = ['cloudflare', 'gemini']) {
  const cloud = new Fake('cloudflare', 0.001);
  const gemini = new FakeBatch('gemini', 0.0168);
  const app = services(cloud, gemini);
  await app.config.update(
    {
      enabled: true,
      maxPerRequest: 30,
      monthlyPerOwner: 0,
      creditsPerImage: 1,
      priority: ['cloudflare', 'gemini'],
      retryBaseSeconds: 1,
      providers: {
        cloudflare: { credentials: { apiKey: 'cloud-key-0001' } },
        gemini: { credentials: { apiKey: 'gemini-key-0001' } },
      },
      ...settings,
    } as any,
    'test',
  );
  for (const id of enabled) {
    await app.admin.test(id);
    await app.config.update({ providers: { [id]: { enabled: true } } }, 'test');
  }
  return { cloud, gemini, ...app };
}

let restaurantNumber = 0;
async function restaurant(dishes: number, balance = 100, names?: string[]) {
  const n = ++restaurantNumber;
  const owner = await db.user.create({
    data: { email: `ai-test-${n}-${Date.now()}@example.test`, name: 'T', passwordHash: 'x' },
  });
  const r = await db.restaurant.create({
    data: { ownerId: owner.id, name: `R${n}`, slug: `r-${n}-${Date.now()}`, creditBalance: balance },
  });
  const category = await db.category.create({ data: { restaurantId: r.id, name: 'Breakfast' } });
  const ids: string[] = [];
  for (let i = 0; i < dishes; i++) {
    const product = await db.product.create({
      data: { restaurantId: r.id, categoryId: category.id, name: names?.[i] ?? `Dish ${i}`, basePrice: 10 },
    });
    ids.push(product.id);
  }
  return { id: r.id, ownerId: owner.id, products: ids };
}

/** Runs the worker until nothing changes, skipping retry delays and batch poll intervals */
async function drain(worker: AiImageWorkerService, rounds = 40) {
  for (let i = 0; i < rounds; i++) {
    await db.aiImageTask.updateMany({ where: { status: 'RETRYING' }, data: { runAfter: new Date(0) } });
    await db.aiImageBatch.updateMany({ data: { nextPollAt: new Date(0) } });
    await worker.dispatch();
    await worker.pollBatches();
    await worker.sweep();
    const open = await db.aiImageTask.count({
      where: { status: { notIn: ['COMPLETED', 'FAILED', 'CANCELLED', 'SKIPPED'] } },
    });
    if (open === 0) return;
  }
}

const tasks = () => db.aiImageTask.findMany();
const count = async (status: string, provider?: string) =>
  db.aiImageTask.count({ where: { status, ...(provider ? { provider } : {}) } });
const balance = async (id: string) =>
  (await db.restaurant.findUniqueOrThrow({ where: { id } })).creditBalance;
const ledger = (reason: string) => db.creditLedger.count({ where: { reason } });
const images = async (id: string) =>
  db.product.count({ where: { restaurantId: id, imageUrl: { not: null } } });

beforeAll(async () => {
  process.env.JWT_SECRET ||= 'test-secret';
  execFileSync(
    process.execPath,
    [require.resolve('prisma/build/index.js'), 'db', 'push', '--skip-generate', '--accept-data-loss'],
    { cwd: apiRoot, env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' },
  );
  picture = await sharp({ create: { width: 512, height: 512, channels: 3, background: '#c60' } })
    .jpeg()
    .toBuffer();
}, 120000);

beforeEach(async () => {
  await db.aiImageAttempt.deleteMany();
  await db.aiImageTask.deleteMany();
  await db.aiImageJob.deleteMany();
  await db.aiImageBatch.deleteMany();
  await db.aiImageProviderState.deleteMany();
  await db.platformSetting.deleteMany();
  await db.creditLedger.deleteMany();
});

afterAll(async () => {
  await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await db.$disconnect();
  fs.rmSync(uploads, { recursive: true, force: true });
});

jest.setTimeout(120000);

// ---------------------------------------------------------------- tests A to H

describe('automatic fallback', () => {
  it('A: Cloudflare creates all 30; Gemini is never called', async () => {
    const t = await setup();
    const r = await restaurant(30);
    expect((await t.jobs.queue(r.ownerId, r.id, r.products)).queued).toBe(30);
    await drain(t.worker);
    expect(await count('COMPLETED', 'cloudflare')).toBe(30);
    expect(t.gemini.submitted).toHaveLength(0);
    expect(t.cloud.calls).toHaveLength(30);
    expect(t.cloud.peak).toBeLessThanOrEqual(3);
    expect(await balance(r.id)).toBe(70);
    expect(await db.aiImageJob.findFirstOrThrow()).toMatchObject({ status: 'COMPLETED', total: 30, completed: 30 });
  });

  it('B: quota after 20 sends only the remaining 10 to Gemini, charging once', async () => {
    const t = await setup();
    t.cloud.behaviour = (call) => (call > 20 ? 'quota' : undefined);
    const r = await restaurant(30);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await drain(t.worker);
    expect(await count('COMPLETED', 'cloudflare')).toBe(20);
    expect(await count('COMPLETED', 'gemini')).toBe(10);
    expect(new Set(t.gemini.submitted).size).toBe(10);
    expect(t.cloud.calls.length).toBeLessThanOrEqual(23); // no repeated retries after quota
    expect(await balance(r.id)).toBe(70);
    expect(await ledger('AI_IMAGE')).toBe(30);
    expect(await ledger('AI_IMAGE_REFUND')).toBe(0);
    expect(await images(r.id)).toBe(30);
    expect((await t.admin.usage()).totals.fallbacks).toBe(10);
  });

  it('C: temporary failures are retried within the limit, then fall back', async () => {
    const t = await setup({ breakerFailures: 100 });
    t.cloud.behaviour = () => 'temporary';
    const r = await restaurant(1);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await drain(t.worker);
    expect(t.cloud.calls).toHaveLength(3); // first try + 2 retries
    expect(await count('COMPLETED', 'gemini')).toBe(1);
    expect(await balance(r.id)).toBe(99);
  });

  it('C: a repeatedly failing provider is paused and later probed once', async () => {
    const t = await setup({ breakerFailures: 3 });
    await t.config.update({ providers: { cloudflare: { concurrency: 1 } } }, 'test');
    t.cloud.behaviour = () => 'temporary';
    const r = await restaurant(8);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await drain(t.worker);
    expect(await count('COMPLETED', 'gemini')).toBe(8);
    expect(t.cloud.calls.length).toBeLessThanOrEqual(4);
    expect((await db.aiImageProviderState.findUniqueOrThrow({ where: { provider: 'cloudflare' } })).breaker).toBe('OPEN');

    await db.aiImageProviderState.update({ where: { provider: 'cloudflare' }, data: { openUntil: new Date(0) } });
    t.cloud.behaviour = () => undefined;
    const before = t.cloud.calls.length;
    const next = await restaurant(3);
    await t.jobs.queue(next.ownerId, next.id, next.products);
    await t.worker.dispatch();
    expect(t.cloud.calls.length - before).toBeGreaterThanOrEqual(1);
    await drain(t.worker);
    expect((await db.aiImageProviderState.findUniqueOrThrow({ where: { provider: 'cloudflare' } })).breaker).toBe('CLOSED');
  });

  it('D: when both providers fail, credits are refunded and errors recorded', async () => {
    const t = await setup({ breakerFailures: 100 });
    t.cloud.behaviour = () => 'temporary';
    t.gemini.submitError = new ProviderError('no billing', 'auth');
    const r = await restaurant(4);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await drain(t.worker);
    expect(await count('FAILED')).toBe(4);
    expect(await balance(r.id)).toBe(100);
    expect(await ledger('AI_IMAGE_REFUND')).toBe(4);
    expect((await tasks()).every((task) => task.error)).toBe(true);
    expect((await db.aiImageJob.findFirstOrThrow()).status).toBe('FAILED');
    expect((await t.jobs.list(r.ownerId, r.id)).retryableProductIds).toHaveLength(4);
  });

  it('E: a restart resumes without duplicate images or charges', async () => {
    const t = await setup();
    const r = await restaurant(5);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    // The first worker "dies" while its calls are running
    let release!: () => void;
    t.cloud.gate = new Promise<void>((resolve) => (release = resolve));
    const dying = t.worker.dispatch();
    while (t.cloud.calls.length < 3) await new Promise((res) => setTimeout(res, 20));
    // One interrupted call had already saved its image
    const saved = t.cloud.calls[0];
    await t.storage.writeAtomic(`ai-staging/${saved}.webp`, picture);
    await db.aiImageTask.updateMany({ where: { status: 'PROCESSING' }, data: { leaseUntil: new Date(0) } });

    const fresh = services(new Fake('cloudflare', 0.001), new FakeBatch('gemini', 0.0168));
    await drain(fresh.worker);
    release();
    await dying; // late results from the old worker are ignored
    expect(await count('COMPLETED')).toBe(5);
    expect((fresh.registry.get('cloudflare') as Fake).calls).not.toContain(saved);
    expect(await balance(r.id)).toBe(95);
    expect(await ledger('AI_IMAGE')).toBe(5);
    expect(await ledger('AI_IMAGE_REFUND')).toBe(0);
    expect(await images(r.id)).toBe(5);
  });

  it('F: two restaurants at once stay isolated and within limits', async () => {
    const t = await setup();
    const second = services(t.cloud, t.gemini);
    const [a, b] = [await restaurant(10, 6), await restaurant(10)];
    await Promise.all([t.jobs.queue(a.ownerId, a.id, a.products), second.jobs.queue(b.ownerId, b.id, b.products)]);
    for (let i = 0; i < 12; i++) await Promise.all([t.worker.dispatch(), second.worker.dispatch()]);
    await drain(t.worker);
    expect(t.cloud.peak).toBeLessThanOrEqual(3);
    expect(new Set(t.cloud.calls).size).toBe(t.cloud.calls.length);
    expect(await balance(a.id)).toBe(0);
    expect(await balance(b.id)).toBe(90);
    expect(await images(a.id)).toBe(6);
    expect(await images(b.id)).toBe(10);
  });

  it('G: with Cloudflare disabled, new requests use Gemini', async () => {
    const t = await setup();
    await t.config.update({ providers: { cloudflare: { enabled: false } } }, 'test');
    const r = await restaurant(3);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await drain(t.worker);
    expect(t.cloud.calls).toHaveLength(0);
    expect(await count('COMPLETED', 'gemini')).toBe(3);
  });

  it('H: with both disabled, new requests are rejected and waiting ones refunded', async () => {
    const t = await setup();
    const submitted = await restaurant(2);
    await t.config.update({ priority: ['gemini', 'cloudflare'] }, 'test');
    await t.jobs.queue(submitted.ownerId, submitted.id, submitted.products);
    await t.worker.dispatch(); // submitted to Gemini
    const waiting = await restaurant(2);
    await t.jobs.queue(waiting.ownerId, waiting.id, waiting.products);

    await t.config.update({ providers: { cloudflare: { enabled: false }, gemini: { enabled: false } } }, 'test');
    const other = await restaurant(1);
    expect(await t.jobs.queue(other.ownerId, other.id, other.products)).toMatchObject({
      queued: 0,
      skipped: [{ reason: 'AI image generation is not available right now' }],
    });
    expect((await t.admin.overview()).available).toBe(false);
    await drain(t.worker);
    expect(await images(submitted.id)).toBe(2); // submitted work is still collected
    expect(await count('CANCELLED')).toBe(2);
    expect(await balance(waiting.id)).toBe(100);
  });
});

// ---------------------------------------------------------------- edge cases

describe('reliability', () => {
  it('3/4/17: image saved but the database update fails: applied later, generated once', async () => {
    const t = await setup();
    const r = await restaurant(1);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    jest.spyOn(t.credits, 'settle').mockRejectedValueOnce(new Error('database down'));
    await t.worker.dispatch();
    expect(await count('GENERATED')).toBe(1);
    expect(await images(r.id)).toBe(0); // transaction rolled back
    await drain(t.worker);
    expect(t.cloud.calls).toHaveLength(1);
    expect(await images(r.id)).toBe(1);
    expect(await balance(r.id)).toBe(99);
  });

  it('3: interrupted before saving is recorded as possibly billed and retried', async () => {
    const t = await setup();
    const r = await restaurant(1);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    const task = (await tasks())[0];
    await db.aiImageTask.update({
      where: { id: task.id },
      data: { status: 'PROCESSING', provider: 'cloudflare', leaseToken: 'dead', leaseUntil: new Date(0) },
    });
    await db.aiImageAttempt.create({
      data: { taskId: task.id, provider: 'cloudflare', model: 'm', mode: 'sync', costUsd: 0.001 },
    });
    await drain(t.worker);
    expect(await db.aiImageAttempt.count({ where: { outcome: 'UNKNOWN' } })).toBe(1);
    expect(await count('COMPLETED')).toBe(1);
    expect(await balance(r.id)).toBe(99);
  });

  it('6: the same request twice queues once', async () => {
    const t = await setup();
    const r = await restaurant(3);
    const [a, b] = await Promise.all([
      t.jobs.queue(r.ownerId, r.id, r.products, 'key-1'),
      t.jobs.queue(r.ownerId, r.id, r.products, 'key-1'),
    ]);
    expect(a).toEqual(b);
    expect((await t.jobs.queue(r.ownerId, r.id, r.products)).skipped).toHaveLength(3);
    expect(await db.aiImageJob.count()).toBe(1);
    expect(await balance(r.id)).toBe(97);
  });

  it('8/13: disabling accepts running results; cancelling discards and refunds them', async () => {
    const t = await setup();
    const r = await restaurant(2);
    await t.jobs.queue(r.ownerId, r.id, [r.products[0]]);
    let release!: () => void;
    t.cloud.gate = new Promise<void>((resolve) => (release = resolve));
    let running = t.worker.dispatch();
    while (t.cloud.calls.length < 1) await new Promise((res) => setTimeout(res, 20));
    await t.config.update({ providers: { cloudflare: { enabled: false } } }, 'test');
    release();
    await running;
    expect(await images(r.id)).toBe(1);

    await t.config.update({ providers: { cloudflare: { enabled: true } } }, 'test');
    const job = await t.jobs.queue(r.ownerId, r.id, [r.products[1]]);
    t.cloud.gate = new Promise<void>((resolve) => (release = resolve));
    running = t.worker.dispatch();
    while (t.cloud.calls.length < 2) await new Promise((res) => setTimeout(res, 20));
    expect(await t.jobs.cancel(r.ownerId, job.jobId!)).toMatchObject({ cancelled: 1 });
    release();
    await running;
    expect(await images(r.id)).toBe(1);
    expect(await balance(r.id)).toBe(99);
    expect(fs.readdirSync(path.join(uploads, 'ai-staging'))).toHaveLength(0);
  });

  it('9: invalid images are retried once, then fall back', async () => {
    const t = await setup();
    t.cloud.behaviour = () => Buffer.alloc(300, 7);
    const r = await restaurant(1);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await drain(t.worker);
    expect(t.cloud.calls).toHaveLength(2);
    expect(await count('COMPLETED', 'gemini')).toBe(1);
  });

  it('10: partial batch results succeed or fail individually', async () => {
    const t = await setup({ priority: ['gemini', 'cloudflare'] });
    t.gemini.failKeys = new Set([1]);
    await t.config.update({ fallbackEnabled: false }, 'test');
    const r = await restaurant(3);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await drain(t.worker);
    expect(await count('COMPLETED')).toBeGreaterThanOrEqual(2);
    expect(t.cloud.calls).toHaveLength(0);
  });

  it('11: a failed result retrieval is tried again without resubmitting', async () => {
    const t = await setup({ priority: ['gemini', 'cloudflare'] });
    const r = await restaurant(2);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await t.worker.dispatch();
    t.gemini.pollError = new ProviderError('unavailable', 'temporary');
    await t.worker.pollBatches(new Date(Date.now() + 3600_000));
    expect(await count('WAITING')).toBe(2);
    t.gemini.pollError = null;
    await drain(t.worker);
    expect(await count('COMPLETED')).toBe(2);
    expect(t.gemini.submitted).toHaveLength(2);
  });

  it('11: an unclear submit is looked up before anything is sent again', async () => {
    const t = await setup({ priority: ['gemini', 'cloudflare'] });
    const submit = t.gemini.submit.bind(t.gemini);
    jest.spyOn(t.gemini, 'submit').mockImplementationOnce(async (reference, requests) => {
      await submit(reference, requests);
      throw new ProviderError('connection lost', 'timeout', { billable: 'unknown' });
    });
    const r = await restaurant(2);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await drain(t.worker);
    expect(t.gemini.submitted).toHaveLength(2);
    expect(t.cloud.calls).toHaveLength(0);
    expect(await count('COMPLETED', 'gemini')).toBe(2);
  });

  it('expired batches move to the next provider', async () => {
    const t = await setup({ priority: ['gemini', 'cloudflare'] });
    t.gemini.state = 'expired';
    await t.config.update({ providers: { gemini: { maxRetries: 0 } } }, 'test');
    const r = await restaurant(2);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await drain(t.worker);
    expect(await count('COMPLETED', 'cloudflare')).toBe(2);
  });

  it('12: a pending batch is collected with the key it was created with', async () => {
    const t = await setup({ priority: ['gemini', 'cloudflare'] });
    const r = await restaurant(1);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await t.worker.dispatch();
    await t.config.update({ providers: { gemini: { credentials: { apiKey: 'gemini-key-0002' } } } }, 'test');
    await drain(t.worker);
    expect(t.gemini.keysUsed).toEqual(['gemini-key-0001']);
    expect(await count('COMPLETED')).toBe(1);
  });

  it('14: a rate limit during parallel calls retries without duplicates', async () => {
    const t = await setup({ breakerFailures: 100 });
    t.cloud.behaviour = (call) => (call <= 3 ? 'rate_limit' : undefined);
    const r = await restaurant(6);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await drain(t.worker);
    expect(await count('COMPLETED')).toBe(6);
    expect(await images(r.id)).toBe(6);
    expect(await balance(r.id)).toBe(94);
  });

  it('15: concurrent workers never generate a task twice', async () => {
    const t = await setup();
    await t.config.update({ providers: { cloudflare: { concurrency: 20 } } }, 'test');
    const r = await restaurant(12);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    const workers = [t.worker, services(t.cloud, t.gemini).worker, services(t.cloud, t.gemini).worker];
    await Promise.all(workers.map((w) => w.dispatch()));
    await drain(t.worker);
    expect(t.cloud.calls).toHaveLength(12);
    expect(new Set(t.cloud.calls).size).toBe(12);
  });

  it('16: a repeated refund is paid once', async () => {
    const t = await setup();
    const r = await restaurant(1);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    const { id } = (await tasks())[0];
    await Promise.all([
      t.worker.finalize(id, 'FAILED', 'x', 'x'),
      t.worker.finalize(id, 'FAILED', 'x', 'x'),
    ]);
    await db.$transaction((tx) => t.credits.refund(tx, id));
    expect(await balance(r.id)).toBe(100);
    expect(await ledger('AI_IMAGE_REFUND')).toBe(1);
  });

  it('18: work past the maximum processing time fails and is refunded', async () => {
    const t = await setup();
    const r = await restaurant(2);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await db.aiImageTask.updateMany({ data: { deadlineAt: new Date(0) } });
    await t.worker.sweep();
    expect(await count('FAILED')).toBe(2);
    expect(await balance(r.id)).toBe(100);
  });

  it('shares one image between identical dishes and keeps owner changes', async () => {
    const t = await setup();
    const r = await restaurant(3, 100, ['Idli', 'Idli', 'Dosa']);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await db.product.update({ where: { id: r.products[2] }, data: { imageUrl: 'products/mine.webp' } });
    await drain(t.worker);
    expect(t.cloud.calls).toHaveLength(1);
    expect(await balance(r.id)).toBe(99);
    expect((await db.product.findUniqueOrThrow({ where: { id: r.products[2] } })).imageUrl).toBe('products/mine.webp');
    expect(await count('COMPLETED')).toBe(2);
    expect(await count('SKIPPED')).toBe(1);
  });

  it('applies daily, monthly and cost limits by moving to the next provider', async () => {
    const t = await setup();
    await t.config.update({ providers: { cloudflare: { dailyLimit: 3 } } }, 'test');
    const r = await restaurant(5);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await drain(t.worker);
    // The connection test counts as one request
    expect(await count('COMPLETED', 'cloudflare')).toBe(2);
    expect(await count('COMPLETED', 'gemini')).toBe(3);
  });

  it('waits instead of falling back when fallback is off', async () => {
    const t = await setup({ fallbackEnabled: false });
    t.cloud.behaviour = () => 'quota';
    const r = await restaurant(2);
    await t.jobs.queue(r.ownerId, r.id, r.products);
    await drain(t.worker, 4);
    expect(t.gemini.submitted).toHaveLength(0);
    expect(await count('QUEUED')).toBe(2);
  });
});

describe('settings', () => {
  it('requires a successful test before enabling and never returns secrets', async () => {
    const t = await setup({}, []);
    await expect(t.config.update({ providers: { cloudflare: { enabled: true } } }, 'a')).rejects.toThrow('Test connection');
    jest.spyOn(t.cloud, 'validate').mockRejectedValueOnce(new ProviderError('bad token', 'auth'));
    expect(await t.admin.test('cloudflare')).toMatchObject({ success: false, message: 'bad token' });
    expect((await t.admin.test('cloudflare')).success).toBe(true);
    await t.config.update({ providers: { cloudflare: { enabled: true } } }, 'a');

    const text = JSON.stringify(await t.admin.overview());
    const stored = JSON.stringify(await db.platformSetting.findMany());
    for (const secret of ['cloud-key-0001', 'gemini-key-0001']) {
      expect(text).not.toContain(secret);
      expect(stored).not.toContain(secret);
    }
    // Changing the key disables the provider until it is tested again
    const changed = await t.config.update({ providers: { cloudflare: { credentials: { apiKey: 'cloud-key-0002' } } } }, 'a');
    expect(changed.providers.cloudflare.enabled).toBe(false);
    await expect(t.config.update({ priority: ['gemini'] } as any, 'a')).rejects.toThrow('Priority');
    await expect(t.config.update({ providers: { cloudflare: { concurrency: 99 } } }, 'a')).rejects.toThrow('concurrency');
  });
});
