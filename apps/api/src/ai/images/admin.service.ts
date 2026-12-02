import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { validateGeneratedImage } from '../../common/storage/dish-image.util';
import { AiImageConfigService, AiImageConfigUpdate } from './ai-image-config.service';
import { ProviderRegistry } from './providers/registry';
import { ProviderError } from './providers/provider.types';
import { ImageRouterService, utcMonthStart } from './router.service';
import { ACTIVE_TASKS, buildDishPrompt } from './task.types';
import { DishVisualsService } from './dish-visuals.service';

export const SAMPLE_DISHES = [
  { name: 'Aattukal Soup', category: 'Soups', description: 'South Indian goat trotter soup with pepper' },
  { name: 'Pongal', category: 'Breakfast', description: 'South Indian rice and lentil porridge with ghee and pepper' },
  { name: 'Poori', category: 'Breakfast', description: 'Puffed deep-fried wheat bread with potato masala' },
  { name: 'Dosa', category: 'Breakfast', description: 'Crisp South Indian crepe with chutney and sambar' },
  { name: 'Biryani', category: 'Rice', description: 'Fragrant Indian spiced rice with meat, served with raita' },
];

/** Super admin operations: settings, connection tests, samples and statistics */
@Injectable()
export class AiImageAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly configService: AiImageConfigService,
    private readonly router: ImageRouterService,
    private readonly registry: ProviderRegistry,
    @Optional() private readonly visuals?: DishVisualsService,
  ) {}

  async overview() {
    const config = await this.configService.get();
    const snapshot = await this.router.snapshot(config);
    const view = this.configService.toPublic(config);
    const usage = await this.usage();

    const providers = view.providers.map((provider) => {
      const { state, usable } = snapshot.get(provider.id)!;
      return {
        ...provider,
        usable,
        validated: state.validatedVersion === state.credentialVersion,
        validatedAt: state.validatedAt,
        health: {
          breaker: state.breaker,
          errorKind: state.errorKind,
          reason: state.reason,
          openUntil: state.openUntil,
        },
        usage: usage.providers.find((u) => u.id === provider.id)!,
      };
    });

    const jobs = await this.prisma.aiImageJob.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { tasks: { select: { status: true, provider: true, error: true } } },
    });
    const restaurants = await this.prisma.restaurant.findMany({
      where: { id: { in: jobs.map((j) => j.restaurantId) } },
      select: { id: true, name: true },
    });
    const names = new Map(restaurants.map((r) => [r.id, r.name]));

    return {
      config: { ...view, providers },
      available: config.enabled && providers.some((p) => p.usable),
      totals: usage.totals,
      recentJobs: jobs.map((j) => ({
        id: j.id,
        restaurantName: names.get(j.restaurantId) || 'Deleted restaurant',
        status: j.status,
        total: j.total,
        completed: j.completed,
        failed: j.failed,
        pending: j.tasks.filter((t) => ACTIVE_TASKS.includes(t.status)).length,
        byProvider: this.registry
          .all()
          .map((p) => ({
            id: p.id,
            images: j.tasks.filter((t) => t.status === 'COMPLETED' && t.provider === p.id).length,
          }))
          .filter((p) => p.images > 0),
        error: j.tasks.find((t) => t.error)?.error || null,
        createdAt: j.createdAt,
      })),
    };
  }

  async update(dto: AiImageConfigUpdate, userId: string) {
    await this.configService.update(dto, userId);
    return this.overview();
  }

  /** This month's figures per provider, from every recorded provider call */
  async usage(since = utcMonthStart(new Date())) {
    const attempts = await this.prisma.aiImageAttempt.findMany({
      where: { startedAt: { gte: since } },
      select: {
        provider: true, mode: true, outcome: true, isRetry: true, isFallback: true,
        durationMs: true, costUsd: true, costConfirmed: true,
      },
    });
    const config = await this.configService.get();
    const generated = attempts.filter((a) => a.outcome === 'SUCCESS' && a.mode !== 'test');
    const totalImages = generated.length;

    const providers = this.registry.all().map(({ id }) => {
      const mine = attempts.filter((a) => a.provider === id);
      const success = mine.filter((a) => a.outcome === 'SUCCESS' && a.mode !== 'test');
      const timed = success.filter((a) => a.durationMs !== null);
      const cost = mine.reduce((sum, a) => sum + a.costUsd, 0);
      const settings = config.providers[id];
      return {
        id,
        requests: mine.length,
        successful: success.length,
        failed: mine.filter((a) => a.outcome === 'FAILED').length,
        unknown: mine.filter((a) => a.outcome === 'UNKNOWN').length,
        retries: mine.filter((a) => a.isRetry).length,
        fallbacks: success.filter((a) => a.isFallback).length,
        averageMs: timed.length
          ? Math.round(timed.reduce((sum, a) => sum + a.durationMs!, 0) / timed.length)
          : null,
        costUsd: cost,
        costPerImageUsd: success.length ? cost / success.length : null,
        costIsEstimate: !mine.some((a) => a.costConfirmed),
        share: totalImages ? success.length / totalImages : 0,
        remainingThisMonth: settings.monthlyLimit ? Math.max(0, settings.monthlyLimit - mine.length) : null,
        remainingBudgetUsd: settings.monthlyCostLimitUsd
          ? Math.max(0, settings.monthlyCostLimitUsd - cost)
          : null,
      };
    });

    return {
      since,
      providers,
      totals: {
        successful: totalImages,
        failed: attempts.filter((a) => a.outcome === 'FAILED' && a.mode !== 'test').length,
        requests: attempts.length,
        retries: attempts.filter((a) => a.isRetry).length,
        fallbacks: generated.filter((a) => a.isFallback).length,
        costUsd: attempts.reduce((sum, a) => sum + a.costUsd, 0),
      },
    };
  }

  private async target(id: string) {
    const provider = this.registry.get(id);
    if (!provider) throw new NotFoundException('Unknown provider.');
    const config = await this.configService.get();
    const settings = config.providers[id];
    const state = await this.prisma.aiImageProviderState.upsert({
      where: { provider: id },
      create: { provider: id },
      update: {},
    });
    return { provider, settings, state, config };
  }

  /** Validates the saved credentials; required before a provider can be enabled */
  async test(id: string) {
    const { provider, settings, state, config } = await this.target(id);
    if (!this.configService.hasCredentials(provider, settings)) {
      return { success: false, message: `Save the ${provider.label} credentials first.` };
    }
    // Gemini's check is free; a generating check is counted as an estimated cost
    const generates = provider.mode(settings) === 'sync' && id !== 'gemini';
    const attempt = await this.prisma.aiImageAttempt.create({
      data: {
        provider: id,
        model: settings.model,
        mode: 'test',
        costUsd: generates ? provider.estimateCostUsd({ ...settings, options: { ...settings.options, steps: 1 } }, 'sync') : 0,
        credentialVersion: state.credentialVersion,
      },
    });
    const started = Date.now();
    try {
      await provider.validate(this.configService.context(provider, settings));
    } catch (err: any) {
      const error = err instanceof ProviderError ? err : new ProviderError(String(err.message), 'temporary');
      await this.prisma.aiImageAttempt.update({
        where: { id: attempt.id },
        data: {
          outcome: 'FAILED', errorKind: error.kind, error: error.message,
          durationMs: Date.now() - started, finishedAt: new Date(),
          ...(error.billable === 'no' ? { costUsd: 0 } : {}),
        },
      });
      if (error.kind === 'auth' || error.kind === 'config') {
        await this.prisma.aiImageProviderState.update({ where: { provider: id }, data: { validatedVersion: null } });
      }
      await this.router.recordFailure(config, id, state.credentialVersion, error);
      return { success: false, message: error.message, errorKind: error.kind };
    }
    await this.prisma.aiImageAttempt.update({
      where: { id: attempt.id },
      data: { outcome: 'SUCCESS', durationMs: Date.now() - started, finishedAt: new Date() },
    });
    await this.router.recordSuccess(id, state.credentialVersion);
    await this.prisma.aiImageProviderState.update({
      where: { provider: id },
      data: { validatedVersion: state.credentialVersion, validatedAt: new Date() },
    });
    return { success: true, message: 'Connection works. The provider can be enabled.' };
  }

  async reset(id: string) {
    const { state } = await this.target(id);
    await this.router.recordSuccess(id, state.credentialVersion);
    return { success: true };
  }

  /** Generates the five comparison dishes with identical prompts on one provider */
  async samples(id: string) {
    const { provider, settings, state } = await this.target(id);
    if (state.validatedVersion !== state.credentialVersion) {
      throw new BadRequestException('Run "Test connection" successfully first.');
    }
    const context = this.configService.context(provider, settings);
    // Same prompt pipeline as owners' requests, so the samples show the real result
    const visuals = this.visuals
      ? await this.visuals.describe(SAMPLE_DISHES.map((d) => ({ key: d.name, name: d.name, category: d.category, description: d.description })))
      : new Map<string, string>();
    const results = [];
    for (const dish of SAMPLE_DISHES) {
      const prompt = buildDishPrompt(dish.name, dish.category, dish.description, {}, visuals.get(dish.name));
      const cost = provider.estimateCostUsd(settings, 'sync');
      const attempt = await this.prisma.aiImageAttempt.create({
        data: {
          provider: id, model: settings.model, mode: 'sample', costUsd: cost,
          credentialVersion: state.credentialVersion,
        },
      });
      const started = Date.now();
      try {
        const image = await provider.generate({ key: dish.name, prompt }, context);
        const resized = await validateGeneratedImage(image.data);
        const file = `ai-samples/${id}-${dish.name.toLowerCase().replace(/\W+/g, '-')}.webp`;
        await this.storage.writeAtomic(file, resized);
        const durationMs = Date.now() - started;
        await this.prisma.aiImageAttempt.update({
          where: { id: attempt.id },
          data: { outcome: 'SUCCESS', durationMs, finishedAt: new Date() },
        });
        results.push({ dish: dish.name, prompt, imageUrl: `${file}?t=${Date.now()}`, durationMs, estimatedCostUsd: cost, error: null });
      } catch (err: any) {
        const error = err instanceof ProviderError ? err : new ProviderError(String(err.message), 'invalid_image', { billable: 'yes' });
        const durationMs = Date.now() - started;
        await this.prisma.aiImageAttempt.update({
          where: { id: attempt.id },
          data: {
            outcome: error.billable === 'unknown' ? 'UNKNOWN' : 'FAILED', errorKind: error.kind,
            error: error.message, durationMs, finishedAt: new Date(),
            ...(error.billable === 'no' ? { costUsd: 0 } : {}),
          },
        });
        results.push({ dish: dish.name, prompt, imageUrl: null, durationMs, estimatedCostUsd: 0, error: error.message });
        if (error.providerWide) break;
      }
    }
    return { provider: id, model: settings.model, results };
  }
}
