import { Optional, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { hasMenuPage } from '../../common/access/restaurant-access.service';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AiImageConfig, AiImageConfigService } from './ai-image-config.service';
import { advisoryLock, TX_OPTIONS } from './db.util';
import { ImageCreditsService } from './image-credits.service';
import { ImageRouterService, utcMonthStart } from './router.service';
import { ACTIVE_JOBS, ACTIVE_TASKS, buildDishPrompt, englishOf } from './task.types';
import { DishVisualsService } from './dish-visuals.service';
import { AiImageWorkerService } from './worker.service';

export interface QueueResult {
  jobId: string | null;
  queued: number;
  skipped: { productId: string; name: string; reason: string }[];
  message: string;
}

const UNAVAILABLE = 'AI image generation is not available right now';

/** Owner-facing requests: access checks, queueing, progress, retry and cancel */
/** Dishes with the same name and category are generated once */
function dishKey(name: string, category?: string | null): string {
  return `${name.trim()}|${category || ''}`.toLowerCase();
}

/** Same rule as RestaurantAccessService 'menu.catalog' for staff */
function canEditSharedMenu(permissions: unknown, assignedBranches: unknown): boolean {
  const list = Array.isArray(assignedBranches) ? (assignedBranches as string[]) : [];
  const everyOutlet = list.length === 0 || list.includes('ALL');
  return everyOutlet && hasMenuPage(permissions as Record<string, any> | null);
}

@Injectable()
export class AiImageJobService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: AiImageConfigService,
    private readonly credits: ImageCreditsService,
    private readonly router: ImageRouterService,
    private readonly worker: AiImageWorkerService,
    @Optional() private readonly visuals?: DishVisualsService,
  ) {}

  // ---------------------------------------------------------------- access

  /** Owner, super admin, or active staff allowed to edit the menu */
  async assertMenuAccess(userId: string, restaurantId: string) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      include: { staffMembers: { where: { userId, isActive: true } } },
    });
    if (!restaurant || restaurant.isDeleted) {
      throw new NotFoundException('Restaurant not found.');
    }
    if (restaurant.ownerId === userId) return restaurant;

    // Dish photos are shared by every outlet: the Digital Menu page plus access to every outlet
    const staff = restaurant.staffMembers[0];
    if (staff && canEditSharedMenu(staff.permissions, staff.assignedBranches)) return restaurant;

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (user && !user.isDeleted && (user.role === 'SUPER_ADMIN' || user.isPlatformAdmin)) return restaurant;

    throw new ForbiddenException('You do not have permission to edit this menu.');
  }

  private async accessibleRestaurantIds(userId: string): Promise<string[]> {
    const [owned, staff] = await Promise.all([
      this.prisma.restaurant.findMany({ where: { ownerId: userId }, select: { id: true } }),
      this.prisma.staffMember.findMany({ where: { userId, isActive: true } }),
    ]);
    const editable = staff.filter((s) => canEditSharedMenu(s.permissions, s.assignedBranches));
    return [...new Set([...owned.map((r) => r.id), ...editable.map((s) => s.restaurantId)])];
  }

  // ---------------------------------------------------------------- limits

  /** Images counted this UTC month: queued and successful ones; failed ones are released */
  private usedThisMonth(db: Prisma.TransactionClient, ownerId: string): Promise<number> {
    return db.aiImageTask.count({
      where: {
        ownerId,
        leaderId: null,
        createdAt: { gte: utcMonthStart(new Date()) },
        status: { notIn: ['FAILED', 'CANCELLED', 'SKIPPED'] },
      },
    });
  }

  /** The provider new tasks start with, or null when generation is unavailable */
  private async primaryProvider(config: AiImageConfig): Promise<string | null> {
    if (!config.enabled) return null;
    const snapshot = await this.router.snapshot(config);
    return config.priority.find((id) => snapshot.get(id)?.usable) ?? null;
  }

  async getOptions(userId: string, restaurantId?: string) {
    const config = await this.configService.get();
    const restaurant = restaurantId ? await this.assertMenuAccess(userId, restaurantId) : null;
    const used = await this.usedThisMonth(this.prisma, restaurant?.ownerId || userId);
    return {
      enabled: Boolean(await this.primaryProvider(config)),
      maxPerRequest: config.maxPerRequest,
      monthlyLimit: config.monthlyPerOwner,
      remainingThisMonth:
        config.monthlyPerOwner === 0 ? null : Math.max(0, config.monthlyPerOwner - used),
      creditsPerImage: config.creditsPerImage,
      // Quick Setup has no restaurant yet; it starts with the signup credits
      creditBalance: restaurant ? restaurant.creditBalance : 100,
    };
  }

  // ---------------------------------------------------------------- queue

  /** English visual descriptions for the dishes of one request, keyed like the generation groups */
  private async describeDishes(restaurantId: string, productIds: string[]): Promise<Map<string, string>> {
    if (!this.visuals || productIds.length === 0) return new Map();
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, restaurantId, isDeleted: false },
      include: { category: { select: { name: true, translations: true } } },
    });
    const unique = new Map<string, (typeof products)[number]>();
    for (const p of products) unique.set(dishKey(p.name, p.category?.name), p);
    return this.visuals.describe(
      [...unique].map(([key, p]) => ({
        key,
        name: p.name,
        englishName: englishOf(p.translations).name,
        category: englishOf(p.category?.translations).name || p.category?.name,
        description: englishOf(p.translations).description || p.description || undefined,
      })),
    );
  }

  /**
   * Reserves quota and credits and stores one task per dish. Returns immediately;
   * the worker generates in the background. The same idempotency key returns the first result.
   */
  async queue(
    userId: string,
    restaurantId: string,
    productIds: string[],
    idempotencyKey?: string,
  ): Promise<QueueResult> {
    const restaurant = await this.assertMenuAccess(userId, restaurantId);
    const config = await this.configService.get();
    const provider = await this.primaryProvider(config);
    const ownerId = restaurant.ownerId;

    // A repeated request returns its first result without new work
    if (idempotencyKey) {
      const existing = await this.prisma.aiImageJob.findUnique({
        where: { restaurantId_idempotencyKey: { restaurantId, idempotencyKey } },
      });
      if (existing) return existing.queueResult as unknown as QueueResult;
    }

    // One text request describes what each dish looks like; done before the transaction because it
    // calls an outside service. Dishes it could not describe use the name-based prompt.
    const visuals = provider ? await this.describeDishes(restaurantId, [...new Set(productIds)]) : new Map<string, string>();

    const result = await this.prisma.$transaction(async (tx) => {
      // Serialises one owner's requests, so limits and balances cannot be exceeded
      await advisoryLock(tx, `ai-queue:${ownerId}`);
      if (idempotencyKey) {
        const existing = await tx.aiImageJob.findUnique({
          where: { restaurantId_idempotencyKey: { restaurantId, idempotencyKey } },
        });
        if (existing) return existing.queueResult as unknown as QueueResult;
      }
      return this.createJob(tx, config, provider, ownerId, restaurantId, [...new Set(productIds)], idempotencyKey, visuals);
    }, TX_OPTIONS);

    if (result.jobId) this.worker.kick();
    return result;
  }

  private async createJob(
    tx: Prisma.TransactionClient,
    config: AiImageConfig,
    provider: string | null,
    ownerId: string,
    restaurantId: string,
    productIds: string[],
    idempotencyKey?: string,
    visuals: Map<string, string> = new Map(),
  ): Promise<QueueResult> {
    const products = await tx.product.findMany({
      where: { id: { in: productIds }, restaurantId, isDeleted: false },
      include: { category: { select: { name: true, translations: true } } },
    });
    const skipped: QueueResult['skipped'] = [];
    const skip = (list: { id: string; name: string }[], reason: string) =>
      skipped.push(...list.map((p) => ({ productId: p.id, name: p.name, reason })));

    if (!provider) {
      skip(products, UNAVAILABLE);
      return this.queueResult(null, 0, skipped);
    }

    const busy = new Set(
      (
        await tx.aiImageTask.findMany({
          where: { activeKey: { in: products.map((p) => p.id) } },
          select: { activeKey: true },
        })
      ).map((t) => t.activeKey),
    );

    // Same dish name and category: generate once, apply to all
    const groups = new Map<string, typeof products>();
    for (const product of products) {
      if (busy.has(product.id)) {
        skip([product], 'An AI photo is already pending');
        continue;
      }
      const key = dishKey(product.name, product.category?.name);
      groups.set(key, [...(groups.get(key) || []), product]);
    }

    let list = [...groups.values()];
    const limitTo = (max: number, reason: string) => {
      list.slice(max).forEach((group) => skip(group, reason));
      list = list.slice(0, max);
    };
    limitTo(config.maxPerRequest, `Limit of ${config.maxPerRequest} images per request`);
    if (config.monthlyPerOwner > 0) {
      const used = await this.usedThisMonth(tx, ownerId);
      limitTo(Math.max(0, config.monthlyPerOwner - used), 'Monthly image limit reached');
    }
    if (config.creditsPerImage > 0) {
      const restaurant = await tx.restaurant.findUnique({
        where: { id: restaurantId },
        select: { creditBalance: true },
      });
      const balance = Math.max(0, restaurant?.creditBalance ?? 0);
      limitTo(Math.floor(balance / config.creditsPerImage), 'Not enough credits');
    }
    if (list.length === 0) return this.queueResult(null, 0, skipped);

    const jobId = randomUUID();
    await tx.aiImageJob.create({
      data: { id: jobId, ownerId, restaurantId, idempotencyKey, creditsPerImage: config.creditsPerImage },
    });
    const deadlineAt = new Date(Date.now() + config.maxProcessingHours * 3600_000);
    let queued = 0;

    for (const group of list) {
      const leaderId = randomUUID();
      // The balance can change under us (orders also spend credits)
      if (!(await this.credits.reserve(tx, restaurantId, leaderId, config.creditsPerImage))) {
        skip(group, 'Not enough credits');
        continue;
      }
      for (const [index, product] of group.entries()) {
        const isLeader = index === 0;
        await tx.aiImageTask.create({
          data: {
            id: isLeader ? leaderId : randomUUID(),
            jobId,
            ownerId,
            restaurantId,
            productId: product.id,
            name: product.name,
            previousImageUrl: product.imageUrl,
            prompt: buildDishPrompt(
              group[0].name,
              group[0].category?.name,
              group[0].description || undefined,
              {
                name: englishOf(group[0].translations).name,
                description: englishOf(group[0].translations).description,
                category: englishOf(group[0].category?.translations).name,
              },
              visuals.get(dishKey(group[0].name, group[0].category?.name)),
            ),
            leaderId: isLeader ? null : leaderId,
            status: isLeader ? 'QUEUED' : 'PENDING',
            selectedProvider: provider,
            activeKey: product.id,
            deadlineAt,
            creditsReserved: isLeader ? config.creditsPerImage : 0,
            creditState: isLeader && config.creditsPerImage > 0 ? 'RESERVED' : 'NONE',
          },
        });
        queued++;
      }
    }

    if (queued === 0) {
      await tx.aiImageJob.delete({ where: { id: jobId } });
      return this.queueResult(null, 0, skipped);
    }
    const result = this.queueResult(jobId, queued, skipped);
    await tx.aiImageJob.update({
      where: { id: jobId },
      data: { total: queued, queueResult: result as any },
    });
    return result;
  }

  private queueResult(
    jobId: string | null,
    queued: number,
    skipped: QueueResult['skipped'],
  ): QueueResult {
    const reasons = [...new Set(skipped.map((s) => s.reason))].join('; ');
    const parts = [];
    if (queued > 0) {
      parts.push(
        `${queued} AI photo${queued === 1 ? '' : 's'} queued. They appear automatically; this can take up to 24 hours.`,
      );
    }
    if (skipped.length > 0) parts.push(`${skipped.length} not queued: ${reasons}.`);
    return { jobId, queued, skipped, message: parts.join(' ') };
  }

  // ---------------------------------------------------------------- owner views

  async list(userId: string, restaurantId?: string) {
    let ids: string[];
    if (restaurantId) {
      await this.assertMenuAccess(userId, restaurantId);
      ids = [restaurantId];
    } else {
      ids = await this.accessibleRestaurantIds(userId);
    }

    const jobs = await this.prisma.aiImageJob.findMany({
      where: {
        restaurantId: { in: ids },
        createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
      },
      include: { tasks: { select: { productId: true, status: true, previousImageUrl: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const restaurants = await this.prisma.restaurant.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    const names = new Map(restaurants.map((r) => [r.id, r.name]));

    const summaries = jobs.map((job) => {
      const active = job.tasks.filter((t) => ACTIVE_TASKS.includes(t.status));
      return {
        id: job.id,
        restaurantId: job.restaurantId,
        restaurantName: names.get(job.restaurantId) || '',
        status: job.status,
        total: job.total,
        pending: active.length,
        done: job.completed,
        failed: job.failed,
        skipped: job.skipped,
        // Provider details are for the admin; owners get a plain message
        error: job.failed > 0 ? 'Some photos could not be generated.' : null,
        unread: !ACTIVE_JOBS.includes(job.status) && !job.seenAt,
        createdAt: job.createdAt,
        completedAt: job.completedAt,
        pendingProductIds: active.map((t) => t.productId),
      };
    });

    const pendingProductIds = summaries.flatMap((s) => s.pendingProductIds);

    // Failed or cancelled dishes that are idle and still show the same photo
    const lost = new Map<string, string | null>();
    for (const job of [...jobs].reverse()) {
      for (const task of job.tasks) {
        if (task.status === 'FAILED' || task.status === 'CANCELLED') {
          lost.set(task.productId, task.previousImageUrl);
        }
      }
    }
    pendingProductIds.forEach((id) => lost.delete(id));
    const products = await this.prisma.product.findMany({
      where: { id: { in: [...lost.keys()] }, isDeleted: false },
      select: { id: true, imageUrl: true },
    });

    return {
      jobs: summaries,
      pendingProductIds,
      retryableProductIds: products
        .filter((p) => (p.imageUrl || null) === (lost.get(p.id) || null))
        .map((p) => p.id),
      unread: summaries.filter((s) => s.unread).length,
    };
  }

  async markSeen(userId: string) {
    const ids = await this.accessibleRestaurantIds(userId);
    await this.prisma.aiImageJob.updateMany({
      where: { restaurantId: { in: ids }, seenAt: null, status: { notIn: ACTIVE_JOBS } },
      data: { seenAt: new Date() },
    });
    return { success: true };
  }

  async retry(userId: string, restaurantId: string): Promise<QueueResult> {
    const { retryableProductIds } = await this.list(userId, restaurantId);
    return this.queue(userId, restaurantId, retryableProductIds);
  }

  /** Cancels every unfinished photo of a job and refunds it; late results are discarded */
  async cancel(userId: string, jobId: string) {
    const job = await this.prisma.aiImageJob.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundException('Request not found.');
    await this.assertMenuAccess(userId, job.restaurantId);
    const leaders = await this.prisma.aiImageTask.findMany({
      where: { jobId, leaderId: null, status: { in: ACTIVE_TASKS } },
    });
    let cancelled = 0;
    for (const task of leaders) {
      if (await this.worker.finalize(task.id, 'CANCELLED', 'cancelled', 'Cancelled by the owner')) {
        cancelled++;
      }
    }
    return { success: true, cancelled };
  }
}
