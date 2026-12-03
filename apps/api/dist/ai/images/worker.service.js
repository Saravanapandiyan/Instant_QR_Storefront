"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var AiImageWorkerService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiImageWorkerService = void 0;
exports.backoffMs = backoffMs;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const crypto_1 = require("crypto");
const prisma_service_1 = require("../../prisma/prisma.service");
const storage_service_1 = require("../../common/storage/storage.service");
const dish_image_util_1 = require("../../common/storage/dish-image.util");
const secret_util_1 = require("../../common/crypto/secret.util");
const orders_gateway_1 = require("../../orders/orders.gateway");
const ai_image_config_service_1 = require("./ai-image-config.service");
const db_util_1 = require("./db.util");
const image_credits_service_1 = require("./image-credits.service");
const registry_1 = require("./providers/registry");
const provider_types_1 = require("./providers/provider.types");
const router_service_1 = require("./router.service");
const task_types_1 = require("./task.types");
const notifications_service_1 = require("../../notifications/notifications.service");
const DISPATCH_MS = 3000;
const CYCLE_MS = 30_000;
const BATCH_POLL_MS = 2 * 60 * 1000;
const BATCH_LOCK_MS = 5 * 60 * 1000;
const SAVE_MARGIN_MS = 2 * 60 * 1000;
const stagingPath = (taskId) => `ai-staging/${taskId}.webp`;
const finalPath = (taskId) => `products/ai-${taskId}.webp`;
const isSwitchedOn = (config) => config.enabled && Object.values(config.providers).some((p) => p.enabled);
function backoffMs(config, attempt, retryAfterMs = 0) {
    const ceiling = Math.min(config.retryMaxSeconds, config.retryBaseSeconds * 2 ** Math.max(0, attempt - 1));
    return Math.max(retryAfterMs, Math.round(Math.random() * ceiling * 1000));
}
let AiImageWorkerService = AiImageWorkerService_1 = class AiImageWorkerService {
    prisma;
    storage;
    gateway;
    configService;
    credits;
    router;
    registry;
    notifications;
    logger = new common_1.Logger(AiImageWorkerService_1.name);
    timers = [];
    cycling = false;
    constructor(prisma, storage, gateway, configService, credits, router, registry, notifications) {
        this.prisma = prisma;
        this.storage = storage;
        this.gateway = gateway;
        this.configService = configService;
        this.credits = credits;
        this.router = router;
        this.registry = registry;
        this.notifications = notifications;
    }
    onModuleInit() {
        const every = (ms, run) => {
            const timer = setInterval(() => void this.safely(run), ms);
            timer.unref?.();
            this.timers.push(timer);
        };
        every(DISPATCH_MS, () => this.dispatch());
        every(CYCLE_MS, async () => {
            if (this.cycling)
                return;
            this.cycling = true;
            try {
                await this.sweep();
                await this.pollBatches();
            }
            finally {
                this.cycling = false;
            }
        });
    }
    onModuleDestroy() {
        this.timers.forEach(clearInterval);
    }
    kick() {
        if (this.timers.length === 0)
            return;
        setImmediate(() => void this.safely(() => this.dispatch()));
    }
    async safely(run) {
        try {
            await run();
        }
        catch (err) {
            this.logger.warn(`AI image worker: ${err.message}`);
        }
    }
    async dispatch() {
        const config = await this.configService.get();
        if (!isSwitchedOn(config))
            return;
        const due = await this.prisma.aiImageTask.count({
            where: { status: { in: task_types_1.WAITING_FOR_PROVIDER }, runAfter: { lte: new Date() } },
        });
        if (due === 0)
            return;
        const plan = await this.prisma.$transaction(async (tx) => {
            await (0, db_util_1.advisoryLock)(tx, 'ai-image-route');
            const now = new Date();
            const calls = [];
            const batches = new Map();
            const batchIds = [];
            const unroutable = [];
            const obsolete = [];
            const tasks = await tx.aiImageTask.findMany({
                where: {
                    status: { in: task_types_1.WAITING_FOR_PROVIDER },
                    runAfter: { lte: now },
                    deadlineAt: { gt: now },
                },
                orderBy: [{ runAfter: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
                take: 200,
            });
            const snapshot = await this.router.snapshot(config, tx, now);
            for (const task of tasks) {
                const decision = this.router.choose(config, snapshot, task, now);
                if (decision.type === 'wait')
                    continue;
                if (decision.type === 'none') {
                    unroutable.push(task.id);
                    continue;
                }
                if (!(await this.hasRecipient(tx, task))) {
                    obsolete.push(task.id);
                    continue;
                }
                const info = snapshot.get(decision.provider);
                const settings = config.providers[decision.provider];
                const mode = info.provider.mode(settings);
                const cost = info.provider.estimateCostUsd(settings, mode);
                const token = (0, crypto_1.randomUUID)();
                const common = {
                    provider: decision.provider,
                    model: settings.model,
                    selectedProvider: task.selectedProvider ?? decision.provider,
                    attempts: { increment: 1 },
                    startedAt: task.startedAt ?? now,
                };
                if (mode === 'sync') {
                    await tx.aiImageTask.update({
                        where: { id: task.id },
                        data: {
                            ...common,
                            status: 'PROCESSING',
                            leaseToken: token,
                            leaseUntil: new Date(now.getTime() + settings.timeoutSeconds * 1000 + SAVE_MARGIN_MS),
                            batchId: null,
                        },
                    });
                }
                else {
                    let batch = batches.get(decision.provider);
                    const max = info.provider.maxBatchSize;
                    if (!batch || batch.size >= max) {
                        batch = { id: (0, crypto_1.randomUUID)(), size: 0 };
                        batches.set(decision.provider, batch);
                        batchIds.push(batch.id);
                        await tx.aiImageBatch.create({
                            data: {
                                id: batch.id,
                                provider: decision.provider,
                                model: settings.model,
                                credentials: (0, secret_util_1.encryptSecret)(JSON.stringify(this.configService.credentials(info.provider, settings))),
                                credentialVersion: info.state.credentialVersion,
                                leaseToken: token,
                                leaseUntil: new Date(now.getTime() + BATCH_LOCK_MS),
                            },
                        });
                    }
                    batch.size++;
                    await tx.aiImageTask.update({
                        where: { id: task.id },
                        data: { ...common, status: 'SUBMITTED', batchId: batch.id, leaseToken: null, leaseUntil: null },
                    });
                }
                const attempt = await tx.aiImageAttempt.create({
                    data: {
                        taskId: task.id,
                        provider: decision.provider,
                        model: settings.model,
                        mode,
                        costUsd: cost,
                        credentialVersion: info.state.credentialVersion,
                        isRetry: task.attempts > 0,
                        isFallback: Boolean(task.selectedProvider) && task.selectedProvider !== decision.provider,
                    },
                });
                if (mode === 'sync') {
                    calls.push({
                        task,
                        providerId: decision.provider,
                        token,
                        attemptId: attempt.id,
                        credentialVersion: info.state.credentialVersion,
                    });
                    info.inFlight++;
                }
                info.lastMinute++;
                info.today++;
                info.month++;
                info.monthCostUsd += cost;
                if (decision.probe) {
                    const probeUntil = new Date(now.getTime() + settings.timeoutSeconds * 1000 + SAVE_MARGIN_MS);
                    await tx.aiImageProviderState.update({
                        where: { provider: decision.provider },
                        data: { breaker: 'HALF_OPEN', probeTaskId: task.id, probeUntil },
                    });
                    info.state = { ...info.state, breaker: 'HALF_OPEN', probeUntil };
                }
            }
            return { calls, batchIds, unroutable, obsolete };
        }, db_util_1.TX_OPTIONS);
        for (const id of plan.unroutable) {
            await this.finalize(id, 'FAILED', 'unavailable', 'No image provider could create this photo');
        }
        for (const id of plan.obsolete) {
            await this.finalize(id, 'SKIPPED', 'skipped', 'Dish was changed or removed');
        }
        await Promise.all([
            ...plan.calls.map((call) => this.safely(() => this.runSync(config, call))),
            ...plan.batchIds.map((id) => this.safely(() => this.submitBatch(config, id))),
        ]);
        if (plan.calls.length > 0)
            this.kick();
    }
    async hasRecipient(db, leader) {
        const group = await db.aiImageTask.findMany({
            where: { OR: [{ id: leader.id }, { leaderId: leader.id }] },
        });
        for (const member of group) {
            const product = await db.product.findFirst({
                where: { id: member.productId, restaurantId: member.restaurantId, isDeleted: false },
            });
            if (product &&
                product.name === member.name &&
                (product.imageUrl || null) === (member.previousImageUrl || null)) {
                return true;
            }
        }
        return false;
    }
    async runSync(config, call) {
        const { task, providerId, token, attemptId } = call;
        const provider = this.registry.get(providerId);
        const settings = config.providers[providerId];
        const path = stagingPath(task.id);
        const guard = { id: task.id, status: 'PROCESSING', leaseToken: token };
        const started = Date.now();
        if (await this.storage.fileExists(path)) {
            await this.prisma.aiImageAttempt.delete({ where: { id: attemptId } });
            return this.markGenerated(guard, path, {});
        }
        let requestId;
        try {
            const image = await provider.generate({ key: task.id, prompt: task.prompt }, this.configService.context(provider, settings));
            requestId = image.requestId;
            await this.storage.writeAtomic(path, await this.checked(image.data));
        }
        catch (err) {
            const error = err instanceof provider_types_1.ProviderError
                ? err
                : new provider_types_1.ProviderError(`Could not save the image: ${err.message}`, 'temporary', { billable: 'yes' });
            return this.taskFailed(config, guard, attemptId, error, {
                credentialVersion: call.credentialVersion,
                affectsHealth: err instanceof provider_types_1.ProviderError,
                durationMs: Date.now() - started,
            });
        }
        const durationMs = Date.now() - started;
        await this.prisma.aiImageAttempt.update({
            where: { id: attemptId },
            data: { outcome: 'SUCCESS', durationMs, finishedAt: new Date() },
        });
        await this.router.recordSuccess(providerId, call.credentialVersion, [task.id]);
        await this.markGenerated(guard, path, {
            durationMs,
            providerRequestId: requestId,
            costUsd: { increment: provider.estimateCostUsd(settings, 'sync') },
        });
    }
    async checked(data) {
        try {
            return await (0, dish_image_util_1.validateGeneratedImage)(data);
        }
        catch (err) {
            throw new provider_types_1.ProviderError(`Invalid image: ${err.message}`, 'invalid_image', { billable: 'yes' });
        }
    }
    async markGenerated(guard, path, data) {
        const updated = await this.prisma.aiImageTask.updateMany({
            where: guard,
            data: { ...data, status: 'GENERATED', stagedPath: path, leaseToken: null, leaseUntil: null, error: null, errorKind: null },
        });
        if (updated.count === 1)
            return this.apply(guard.id);
        const task = await this.prisma.aiImageTask.findUnique({ where: { id: guard.id } });
        if (!task || !task_types_1.ACTIVE_TASKS.includes(task.status))
            await this.storage.deleteFile(path);
    }
    async taskFailed(config, guard, attemptId, error, info) {
        const task = await this.prisma.aiImageTask.findFirst({ where: guard });
        if (attemptId) {
            await this.prisma.aiImageAttempt.updateMany({
                where: { id: attemptId },
                data: {
                    outcome: error.billable === 'unknown' ? 'UNKNOWN' : 'FAILED',
                    errorKind: error.kind,
                    error: error.message,
                    durationMs: info.durationMs,
                    finishedAt: new Date(),
                    ...(error.billable === 'no' ? { costUsd: 0 } : {}),
                },
            });
        }
        const providerId = task?.provider;
        if (!task || !providerId)
            return;
        if (info.affectsHealth) {
            await this.router.recordFailure(config, providerId, info.credentialVersion, error);
        }
        const settings = config.providers[providerId];
        const exhausted = [...task.exhaustedProviders];
        let attempts = task.providerAttempts;
        let delay = 0;
        let status = 'QUEUED';
        if (!error.providerWide) {
            attempts += 1;
            const contentProblem = error.kind === 'invalid_image' || error.kind === 'rejected';
            const allowed = contentProblem ? Math.min(1, settings.maxRetries) : settings.maxRetries;
            if (attempts > allowed) {
                exhausted.push(providerId);
                attempts = 0;
            }
            else {
                status = 'RETRYING';
                delay = backoffMs(config, attempts, error.details.retryAfterMs);
            }
        }
        await this.prisma.aiImageTask.updateMany({
            where: guard,
            data: {
                status,
                providerAttempts: attempts,
                exhaustedProviders: exhausted,
                runAfter: new Date(Date.now() + delay),
                leaseToken: null,
                leaseUntil: null,
                batchId: null,
                errorKind: error.kind,
                error: error.message,
                ...(error.billable === 'no' ? {} : { costUsd: { increment: this.cost(providerId, settings) } }),
            },
        });
    }
    cost(providerId, settings) {
        const provider = this.registry.get(providerId);
        return provider.estimateCostUsd(settings, provider.mode(settings));
    }
    async submitBatch(config, batchId) {
        const batch = await this.prisma.aiImageBatch.findUniqueOrThrow({ where: { id: batchId } });
        const provider = this.registry.get(batch.provider);
        const tasks = await this.prisma.aiImageTask.findMany({
            where: { batchId, status: 'SUBMITTED' },
            orderBy: { id: 'asc' },
        });
        if (tasks.length === 0)
            return this.closeBatch(batch, 'DONE');
        try {
            const handle = await provider.submit(batch.id, tasks.map((t) => ({ key: t.id, prompt: t.prompt })), this.batchContext(config, batch));
            await this.batchAccepted(config, batch, handle);
        }
        catch (err) {
            const error = this.asProviderError(err);
            if (error.billable === 'unknown') {
                await this.router.recordFailure(config, batch.provider, batch.credentialVersion, error);
                await this.unlockBatch(batch, error.message);
            }
            else {
                await this.releaseBatch(config, batch, error);
            }
        }
    }
    async batchAccepted(config, batch, handle) {
        const now = new Date();
        await this.prisma.$transaction([
            this.prisma.aiImageBatch.update({
                where: { id: batch.id },
                data: {
                    status: 'SUBMITTED',
                    handle,
                    submittedAt: now,
                    leaseToken: null,
                    leaseUntil: null,
                    nextPollAt: new Date(now.getTime() + BATCH_POLL_MS),
                    error: null,
                },
            }),
            this.prisma.aiImageTask.updateMany({
                where: { batchId: batch.id, status: 'SUBMITTED' },
                data: {
                    status: 'WAITING',
                    providerRequestId: handle,
                    deadlineAt: new Date(now.getTime() + config.maxProcessingHours * 3600_000),
                },
            }),
        ]);
        const tasks = await this.prisma.aiImageTask.findMany({
            where: { batchId: batch.id },
            select: { id: true },
        });
        await this.router.recordSuccess(batch.provider, batch.credentialVersion, tasks.map((t) => t.id));
    }
    async pollBatches(now = new Date()) {
        const config = await this.configService.get();
        const free = { OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] };
        const due = await this.prisma.aiImageBatch.findMany({
            where: { status: { in: ['SUBMITTING', 'SUBMITTED'] }, nextPollAt: { lte: now }, ...free },
            take: 50,
        });
        for (const batch of due) {
            const token = (0, crypto_1.randomUUID)();
            const claimed = await this.prisma.aiImageBatch.updateMany({
                where: { id: batch.id, status: batch.status, ...free },
                data: { leaseToken: token, leaseUntil: new Date(Date.now() + BATCH_LOCK_MS) },
            });
            if (claimed.count !== 1)
                continue;
            await this.safely(() => this.pollBatch(config, { ...batch, leaseToken: token }));
        }
    }
    async pollBatch(config, batch) {
        const provider = this.registry.get(batch.provider);
        if (!provider || !(0, provider_types_1.isBatchProvider)(provider))
            return;
        const tasks = await this.prisma.aiImageTask.findMany({
            where: { batchId: batch.id, status: { in: ['SUBMITTED', 'WAITING'] } },
            orderBy: { id: 'asc' },
        });
        if (tasks.length === 0)
            return this.closeBatch(batch, 'DONE');
        const withKeys = async (action) => {
            try {
                return await action(this.batchContext(config, batch));
            }
            catch (err) {
                if (this.asProviderError(err).kind !== 'auth')
                    throw err;
                const settings = config.providers[batch.provider];
                return action({ ...this.configService.context(provider, settings), model: batch.model });
            }
        };
        try {
            if (batch.status === 'SUBMITTING') {
                const handle = await withKeys((context) => provider.find(batch.id, context));
                if (handle)
                    return this.batchAccepted(config, batch, handle);
                return this.releaseBatch(config, batch, new provider_types_1.ProviderError('The batch was not created', 'temporary'));
            }
            const keys = tasks.map((t) => t.id);
            const poll = await withKeys((context) => provider.poll(batch.handle, keys, context));
            if (poll.state === 'running')
                return this.unlockBatch(batch, null);
            if (poll.state !== 'succeeded') {
                return this.releaseBatch(config, batch, new provider_types_1.ProviderError(poll.error || `Batch ${poll.state}`, 'temporary', { billable: 'unknown' }));
            }
            const results = new Map(poll.results.map((r) => [r.key, r]));
            let unsaved = false;
            for (const task of tasks) {
                const result = results.get(task.id);
                const guard = { id: task.id, batchId: batch.id, status: { in: ['SUBMITTED', 'WAITING'] } };
                const attempt = await this.prisma.aiImageAttempt.findFirst({
                    where: { taskId: task.id, provider: batch.provider, outcome: 'STARTED' },
                    orderBy: { startedAt: 'desc' },
                });
                try {
                    if (!result?.data) {
                        throw (result?.error ??
                            new provider_types_1.ProviderError('No result returned for this dish', 'temporary', { billable: 'unknown' }));
                    }
                    const path = stagingPath(task.id);
                    await this.storage.writeAtomic(path, await this.checked(result.data));
                    const durationMs = Date.now() - (batch.submittedAt ?? batch.createdAt).getTime();
                    if (attempt) {
                        await this.prisma.aiImageAttempt.update({
                            where: { id: attempt.id },
                            data: { outcome: 'SUCCESS', durationMs, finishedAt: new Date() },
                        });
                    }
                    const cost = provider.estimateCostUsd(config.providers[batch.provider], 'batch');
                    await this.markGenerated(guard, path, { durationMs, costUsd: { increment: cost } });
                }
                catch (err) {
                    if (!(err instanceof provider_types_1.ProviderError)) {
                        unsaved = true;
                        this.logger.warn(`Could not save batch result: ${err.message}`);
                        continue;
                    }
                    await this.taskFailed(config, guard, attempt?.id ?? null, err, {
                        credentialVersion: batch.credentialVersion,
                        affectsHealth: false,
                    });
                }
            }
            return unsaved ? this.unlockBatch(batch, 'Some images could not be saved') : this.closeBatch(batch, 'DONE');
        }
        catch (err) {
            const error = this.asProviderError(err);
            if (error.kind === 'auth')
                return this.releaseBatch(config, batch, error);
            return this.unlockBatch(batch, error.message);
        }
    }
    asProviderError(err) {
        return err instanceof provider_types_1.ProviderError
            ? err
            : new provider_types_1.ProviderError(String(err?.message || err), 'temporary', { billable: 'unknown' });
    }
    batchContext(config, batch) {
        const settings = config.providers[batch.provider];
        return {
            model: batch.model,
            credentials: JSON.parse((0, secret_util_1.decryptSecret)(batch.credentials) || '{}'),
            options: settings.options,
            timeoutMs: Math.max(settings.timeoutSeconds, 120) * 1000,
        };
    }
    async unlockBatch(batch, error) {
        await this.prisma.aiImageBatch.updateMany({
            where: { id: batch.id, leaseToken: batch.leaseToken },
            data: { leaseToken: null, leaseUntil: null, nextPollAt: new Date(Date.now() + BATCH_POLL_MS), error },
        });
    }
    async closeBatch(batch, status, error = null) {
        await this.prisma.aiImageBatch.updateMany({
            where: { id: batch.id },
            data: { status, leaseToken: null, leaseUntil: null, error },
        });
    }
    async releaseBatch(config, batch, error) {
        await this.closeBatch(batch, 'FAILED', error.message);
        await this.router.recordFailure(config, batch.provider, batch.credentialVersion, error);
        const tasks = await this.prisma.aiImageTask.findMany({
            where: { batchId: batch.id, status: { in: ['SUBMITTED', 'WAITING'] } },
        });
        for (const task of tasks) {
            const attempt = await this.prisma.aiImageAttempt.findFirst({
                where: { taskId: task.id, provider: batch.provider, outcome: 'STARTED' },
            });
            await this.taskFailed(config, { id: task.id, batchId: batch.id }, attempt?.id ?? null, error, {
                credentialVersion: batch.credentialVersion,
                affectsHealth: false,
            });
        }
    }
    async sweep(now = new Date()) {
        const config = await this.configService.get();
        const expired = await this.prisma.aiImageTask.findMany({
            where: { status: { in: task_types_1.ACTIVE_TASKS }, leaderId: null, deadlineAt: { lt: now } },
        });
        for (const task of expired) {
            await this.finalize(task.id, 'FAILED', 'timeout', 'Exceeded the maximum processing time');
        }
        const stale = await this.prisma.aiImageTask.findMany({
            where: { status: 'PROCESSING', leaseUntil: { lt: now } },
        });
        for (const task of stale) {
            const guard = { id: task.id, status: 'PROCESSING', leaseToken: task.leaseToken };
            const attempt = await this.prisma.aiImageAttempt.findFirst({
                where: { taskId: task.id, outcome: 'STARTED' },
                orderBy: { startedAt: 'desc' },
            });
            const path = stagingPath(task.id);
            if (await this.storage.fileExists(path)) {
                if (attempt) {
                    await this.prisma.aiImageAttempt.update({
                        where: { id: attempt.id },
                        data: { outcome: 'SUCCESS', finishedAt: now },
                    });
                }
                await this.markGenerated(guard, path, {});
            }
            else {
                await this.taskFailed(config, guard, attempt?.id ?? null, new provider_types_1.ProviderError('The request was interrupted; it may already have been billed', 'timeout', {
                    billable: 'unknown',
                }), { credentialVersion: attempt?.credentialVersion ?? 0, affectsHealth: true });
            }
        }
        const generated = await this.prisma.aiImageTask.findMany({ where: { status: 'GENERATED' }, take: 100 });
        for (const task of generated)
            await this.safely(() => this.apply(task.id));
        if (!isSwitchedOn(config)) {
            const waiting = await this.prisma.aiImageTask.findMany({
                where: { status: { in: task_types_1.WAITING_FOR_PROVIDER } },
            });
            for (const task of waiting) {
                await this.finalize(task.id, 'CANCELLED', 'disabled', 'AI image generation was turned off');
            }
        }
    }
    async apply(taskId) {
        const leader = await this.prisma.aiImageTask.findUnique({ where: { id: taskId } });
        if (!leader || leader.status !== 'GENERATED' || !leader.stagedPath)
            return;
        if (!(await this.storage.fileExists(leader.stagedPath))) {
            await this.prisma.aiImageTask.updateMany({
                where: { id: taskId, status: 'GENERATED' },
                data: { status: 'QUEUED', stagedPath: null, runAfter: new Date() },
            });
            return;
        }
        const image = await this.storage.readStored(leader.stagedPath);
        const group = await this.prisma.aiImageTask.findMany({
            where: { OR: [{ id: taskId }, { leaderId: taskId, status: 'PENDING' }] },
        });
        for (const member of group)
            await this.storage.writeAtomic(finalPath(member.id), image);
        const outcome = await this.prisma.$transaction(async (tx) => {
            await (0, db_util_1.advisoryLock)(tx, `ai-job:${leader.jobId}`);
            const current = await tx.aiImageTask.findUnique({ where: { id: taskId } });
            if (current?.status !== 'GENERATED')
                return null;
            const unused = [];
            let delivered = 0;
            for (const member of group) {
                const target = finalPath(member.id);
                const product = await tx.product.findFirst({
                    where: { id: member.productId, restaurantId: member.restaurantId, isDeleted: false },
                });
                const restaurant = await tx.restaurant.findUnique({ where: { id: member.restaurantId } });
                let reason = '';
                if (!product || !restaurant || restaurant.isDeleted)
                    reason = 'Dish was deleted';
                else if (product.name !== member.name)
                    reason = 'Dish was renamed';
                else if (product.imageUrl !== target &&
                    (product.imageUrl || null) !== (member.previousImageUrl || null)) {
                    reason = 'Photo was changed while waiting';
                }
                else {
                    const updated = await tx.product.updateMany({
                        where: { id: product.id, imageUrl: product.imageUrl },
                        data: { imageUrl: target, imageCredit: client_1.Prisma.DbNull },
                    });
                    if (updated.count !== 1)
                        reason = 'Photo was changed while waiting';
                }
                if (reason)
                    unused.push(target);
                else
                    delivered++;
                await tx.aiImageTask.update({
                    where: { id: member.id },
                    data: {
                        status: reason ? 'SKIPPED' : 'COMPLETED',
                        imageUrl: reason ? null : target,
                        provider: leader.provider,
                        model: leader.model,
                        error: reason || null,
                        errorKind: reason ? 'skipped' : null,
                        activeKey: null,
                        completedAt: new Date(),
                    },
                });
            }
            if (delivered > 0)
                await this.credits.settle(tx, taskId);
            else
                await this.credits.refund(tx, taskId);
            return { unused, finished: await this.recompute(tx, leader.jobId) };
        }, db_util_1.TX_OPTIONS);
        if (!outcome)
            return;
        await this.storage.deleteFile(leader.stagedPath);
        for (const path of outcome.unused)
            await this.storage.deleteFile(path);
        this.notify(outcome.finished);
    }
    async finalize(taskId, status, errorKind, error) {
        const task = await this.prisma.aiImageTask.findUnique({ where: { id: taskId } });
        if (!task)
            return false;
        const finished = await this.prisma.$transaction(async (tx) => {
            await (0, db_util_1.advisoryLock)(tx, `ai-job:${task.jobId}`);
            const data = {
                status,
                activeKey: null,
                leaseToken: null,
                leaseUntil: null,
                completedAt: new Date(),
                errorKind,
                error,
            };
            const closed = await tx.aiImageTask.updateMany({
                where: { id: taskId, status: { in: task_types_1.ACTIVE_TASKS } },
                data,
            });
            if (closed.count !== 1)
                return undefined;
            await tx.aiImageTask.updateMany({
                where: { leaderId: taskId, status: { in: task_types_1.ACTIVE_TASKS } },
                data,
            });
            await this.credits.refund(tx, taskId);
            return this.recompute(tx, task.jobId);
        }, db_util_1.TX_OPTIONS);
        if (finished === undefined)
            return false;
        await this.storage.deleteFile(stagingPath(taskId));
        this.notify(finished);
        return true;
    }
    async recompute(tx, jobId) {
        const tasks = await tx.aiImageTask.findMany({ where: { jobId }, select: { status: true } });
        const count = (status) => tasks.filter((t) => t.status === status).length;
        const completed = count('COMPLETED');
        const failed = count('FAILED');
        const cancelled = count('CANCELLED');
        const active = tasks.filter((t) => task_types_1.ACTIVE_TASKS.includes(t.status));
        let status;
        if (active.length > 0) {
            status =
                completed > 0 || active.some((t) => !['PENDING', 'QUEUED'].includes(t.status))
                    ? 'SUBMITTED'
                    : 'PENDING';
        }
        else if (completed === tasks.length)
            status = 'COMPLETED';
        else if (completed > 0)
            status = 'PARTIAL';
        else if (cancelled === tasks.length)
            status = 'CANCELLED';
        else
            status = failed > 0 || cancelled > 0 ? 'FAILED' : 'COMPLETED';
        const job = await tx.aiImageJob.update({
            where: { id: jobId },
            data: {
                status,
                completed,
                failed: failed + cancelled,
                skipped: count('SKIPPED'),
                completedAt: active.length === 0 ? new Date() : null,
            },
        });
        return active.length === 0
            ? { restaurantId: job.restaurantId, done: completed, failed: failed }
            : null;
    }
    notify(summary) {
        if (summary) {
            this.gateway.emitAiImagesUpdated(summary.restaurantId, {
                done: summary.done,
                failed: summary.failed,
            });
            void this.notifications?.aiPhotosFinished(summary.restaurantId, summary.done, summary.failed).catch(() => undefined);
        }
    }
};
exports.AiImageWorkerService = AiImageWorkerService;
exports.AiImageWorkerService = AiImageWorkerService = AiImageWorkerService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(7, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        storage_service_1.StorageService,
        orders_gateway_1.OrdersGateway,
        ai_image_config_service_1.AiImageConfigService,
        image_credits_service_1.ImageCreditsService,
        router_service_1.ImageRouterService,
        registry_1.ProviderRegistry,
        notifications_service_1.NotificationsService])
], AiImageWorkerService);
//# sourceMappingURL=worker.service.js.map