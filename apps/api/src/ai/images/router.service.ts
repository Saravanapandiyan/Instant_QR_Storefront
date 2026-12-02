import { Injectable, Logger } from '@nestjs/common';
import { AiImageProviderState, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AiImageConfig, AiImageConfigService } from './ai-image-config.service';
import { ProviderRegistry } from './providers/registry';
import { ImageProvider, ProviderError, ProviderId } from './providers/provider.types';

export interface ProviderSnapshot {
  provider: ImageProvider;
  state: AiImageProviderState;
  /** Enabled, tested with the current credentials, and credentials readable */
  usable: boolean;
  inFlight: number;
  lastMinute: number;
  today: number;
  month: number;
  monthCostUsd: number;
}

export type Decision =
  | { type: 'use'; provider: ProviderId; probe: boolean }
  | { type: 'wait' }
  | { type: 'none' };

const MAX_COOLDOWN_MS = 60 * 60 * 1000;

export function utcDayStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function utcMonthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Chooses a provider for a task and keeps each provider's circuit breaker */
@Injectable()
export class ImageRouterService {
  private readonly logger = new Logger(ImageRouterService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: ProviderRegistry,
    private readonly configService: AiImageConfigService,
  ) {}

  /** Current limits and health. Call inside the admission lock before claiming tasks. */
  async snapshot(
    config: AiImageConfig,
    db: Prisma.TransactionClient = this.prisma,
    now = new Date(),
  ): Promise<Map<ProviderId, ProviderSnapshot>> {
    const result = new Map<ProviderId, ProviderSnapshot>();
    for (const provider of this.registry.all()) {
      const id = provider.id;
      const settings = config.providers[id];
      const state = await db.aiImageProviderState.upsert({
        where: { provider: id },
        create: { provider: id },
        update: {},
      });
      const inFlight = await db.aiImageTask.count({
        where: { provider: id, status: 'PROCESSING', leaseUntil: { gt: now } },
      });
      const lastMinute = await db.aiImageAttempt.count({
        where: { provider: id, startedAt: { gt: new Date(now.getTime() - 60_000) } },
      });
      const today = await db.aiImageAttempt.count({
        where: { provider: id, startedAt: { gte: utcDayStart(now) } },
      });
      const month = await db.aiImageAttempt.aggregate({
        where: { provider: id, startedAt: { gte: utcMonthStart(now) } },
        _count: true,
        _sum: { costUsd: true },
      });
      result.set(id, {
        provider,
        state,
        usable:
          settings.enabled &&
          state.validatedVersion === state.credentialVersion &&
          this.configService.hasCredentials(provider, settings),
        inFlight,
        lastMinute,
        today,
        month: month._count,
        monthCostUsd: month._sum.costUsd || 0,
      });
    }
    return result;
  }

  /**
   * "wait": a provider could serve the task later. "none": no provider can ever serve it,
   * so it should fail now.
   */
  choose(
    config: AiImageConfig,
    snapshot: Map<ProviderId, ProviderSnapshot>,
    task: { selectedProvider: string | null; exhaustedProviders: string[] },
    now = new Date(),
  ): Decision {
    let order = config.priority.filter((id) => snapshot.get(id)?.usable);
    if (!config.fallbackEnabled) {
      // Only the provider the task started with (or the first usable one)
      order = order.filter((id) => id === (task.selectedProvider || order[0]));
    }

    let blocked = false;
    for (const id of order) {
      if (task.exhaustedProviders.includes(id)) continue;
      const info = snapshot.get(id)!;
      const { state } = info;
      const settings = config.providers[id];

      // Bad credentials or model: unavailable until an admin fixes and retests
      if (state.breaker !== 'CLOSED' && (state.errorKind === 'auth' || state.errorKind === 'config')) {
        continue;
      }
      let probe = false;
      if (state.breaker !== 'CLOSED') {
        const cooling = state.openUntil && state.openUntil > now;
        const probing = state.probeUntil && state.probeUntil > now;
        if (cooling || probing) {
          blocked = true;
          continue;
        }
        probe = true; // let exactly one request find out whether it has recovered
      }

      const cost = info.provider.estimateCostUsd(settings, info.provider.mode(settings));
      if (
        (settings.dailyLimit > 0 && info.today >= settings.dailyLimit) ||
        (settings.monthlyLimit > 0 && info.month >= settings.monthlyLimit) ||
        (settings.monthlyCostLimitUsd > 0 && info.monthCostUsd + cost > settings.monthlyCostLimitUsd)
      ) {
        blocked = true;
        continue;
      }
      // Short-lived limits: wait for this provider rather than spending on the next one
      if (
        info.lastMinute >= settings.requestsPerMinute ||
        (info.provider.mode(settings) === 'sync' && info.inFlight >= settings.concurrency)
      ) {
        return { type: 'wait' };
      }
      return { type: 'use', provider: id, probe };
    }
    return blocked ? { type: 'wait' } : { type: 'none' };
  }

  /**
   * A success closes a paused provider only when it came from the probe request: a call
   * that started before the pause must not undo it. Without task IDs (admin test or
   * reset) the breaker is always closed.
   */
  async recordSuccess(
    provider: ProviderId,
    credentialVersion: number,
    taskIds?: string[],
  ): Promise<void> {
    await this.prisma.aiImageProviderState.updateMany({
      where: {
        provider,
        credentialVersion,
        ...(taskIds ? { OR: [{ breaker: 'CLOSED' }, { probeTaskId: { in: taskIds } }] } : {}),
      },
      data: {
        breaker: 'CLOSED',
        failures: 0,
        openCount: 0,
        openUntil: null,
        errorKind: null,
        reason: null,
        probeTaskId: null,
        probeUntil: null,
      },
    });
  }

  async recordFailure(
    config: AiImageConfig,
    provider: ProviderId,
    credentialVersion: number,
    error: ProviderError,
    now = new Date(),
  ): Promise<void> {
    // Content problems say nothing about the provider's health
    if (error.kind === 'rejected' || error.kind === 'invalid_image') {
      await this.prisma.aiImageProviderState.updateMany({
        where: { provider, credentialVersion },
        data: { probeTaskId: null, probeUntil: null },
      });
      return;
    }
    // Results obtained with replaced credentials are ignored
    const updated = await this.prisma.aiImageProviderState.updateMany({
      where: { provider, credentialVersion },
      data: { failures: { increment: 1 } },
    });
    if (updated.count !== 1) return;
    const state = await this.prisma.aiImageProviderState.findUniqueOrThrow({ where: { provider } });

    const wasProbe = state.breaker !== 'CLOSED';
    if (!error.providerWide && !wasProbe && state.failures < config.breakerFailures) return;

    let openUntil: Date | null = null;
    if (error.kind === 'quota') {
      // No quota reset time is assumed: try again after the configured interval
      openUntil = new Date(
        now.getTime() + Math.max(error.details.retryAfterMs || 0, config.quotaProbeMinutes * 60_000),
      );
    } else if (error.kind !== 'auth' && error.kind !== 'config') {
      const cooldown = config.breakerCooldownSeconds * 1000 * 2 ** state.openCount;
      openUntil = new Date(now.getTime() + Math.min(cooldown, MAX_COOLDOWN_MS));
    }
    await this.prisma.aiImageProviderState.update({
      where: { provider },
      data: {
        breaker: 'OPEN',
        openCount: wasProbe || state.openCount === 0 ? state.openCount + 1 : state.openCount,
        openUntil,
        errorKind: error.kind,
        reason: error.message,
        probeTaskId: null,
        probeUntil: null,
      },
    });
    this.logger.warn(`${provider} paused (${error.kind}): ${error.message}`);
  }
}
