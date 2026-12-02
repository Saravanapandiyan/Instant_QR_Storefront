import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { decryptSecret, encryptSecret } from '../../common/crypto/secret.util';
import { advisoryLock } from './db.util';
import { ProviderRegistry } from './providers/registry';
import {
  Credentials,
  ImageProvider,
  ProviderContext,
  ProviderId,
  ProviderSettings,
} from './providers/provider.types';

export interface AiImageConfig {
  enabled: boolean;
  maxPerRequest: number;
  monthlyPerOwner: number; // 0 = unlimited
  creditsPerImage: number;
  priority: ProviderId[];
  fallbackEnabled: boolean;
  retryBaseSeconds: number;
  retryMaxSeconds: number;
  maxProcessingHours: number;
  breakerFailures: number;
  breakerCooldownSeconds: number;
  quotaProbeMinutes: number;
  providers: Record<ProviderId, ProviderSettings>;
}

export const MAX_IMAGES_PER_REQUEST = 30;

/** [minimum, maximum] for the general numeric settings */
export const GENERAL_LIMITS = {
  maxPerRequest: [1, MAX_IMAGES_PER_REQUEST],
  monthlyPerOwner: [0, 100000],
  creditsPerImage: [0, 1000],
  retryBaseSeconds: [1, 600],
  retryMaxSeconds: [1, 3600],
  maxProcessingHours: [1, 72],
  breakerFailures: [1, 100],
  breakerCooldownSeconds: [5, 3600],
  quotaProbeMinutes: [1, 1440],
} as const;

const PROVIDER_LIMITS = {
  concurrency: [1, 20],
  requestsPerMinute: [1, 720],
  dailyLimit: [0, 1000000],
  monthlyLimit: [0, 10000000],
  monthlyCostLimitUsd: [0, 100000],
  maxRetries: [0, 10],
  timeoutSeconds: [5, 300],
} as const;

export interface ProviderSettingsUpdate
  extends Partial<Omit<ProviderSettings, 'credentials' | 'options'>> {
  options?: Record<string, string | number>;
  /** '' removes a saved value; omitted fields are kept */
  credentials?: Record<string, string>;
}

export type AiImageConfigUpdate = Partial<Omit<AiImageConfig, 'providers'>> & {
  providers?: Record<ProviderId, ProviderSettingsUpdate>;
};

const KEY = 'AI_IMAGE_CONFIG';

@Injectable()
export class AiImageConfigService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: ProviderRegistry,
  ) {}

  private merge(stored: Partial<AiImageConfig>): AiImageConfig {
    const providers: AiImageConfig['providers'] = {};
    for (const provider of this.registry.all()) {
      const defaults = provider.defaults();
      const saved = stored.providers?.[provider.id];
      providers[provider.id] = {
        ...defaults,
        ...saved,
        options: { ...defaults.options, ...saved?.options },
        credentials: { ...saved?.credentials },
      };
    }
    const ids = this.registry.all().map((p) => p.id);
    const priority = (stored.priority || []).filter((id) => ids.includes(id));
    return {
      enabled: false,
      maxPerRequest: 20,
      monthlyPerOwner: 100,
      creditsPerImage: 0,
      fallbackEnabled: true,
      retryBaseSeconds: 5,
      retryMaxSeconds: 300,
      maxProcessingHours: 49,
      breakerFailures: 3,
      breakerCooldownSeconds: 60,
      quotaProbeMinutes: 60,
      ...stored,
      priority: [...priority, ...ids.filter((id) => !priority.includes(id))],
      providers,
    };
  }

  async get(db: Pick<PrismaService, 'platformSetting'> = this.prisma): Promise<AiImageConfig> {
    const setting = await db.platformSetting.findUnique({ where: { key: KEY } });
    return this.merge((setting?.value as any) || {});
  }

  /**
   * Decrypted credentials. A saved secret that cannot be read yields nothing for that field:
   * it never silently falls back to the server's environment key.
   */
  credentials(provider: ImageProvider, settings: ProviderSettings): Credentials {
    const result: Credentials = {};
    for (const field of provider.credentialFields) {
      const saved = settings.credentials[field.key];
      const value = saved
        ? field.secret
          ? decryptSecret(saved)
          : saved
        : field.env
          ? process.env[field.env]
          : '';
      if (value) result[field.key] = value;
    }
    return result;
  }

  hasCredentials(provider: ImageProvider, settings: ProviderSettings): boolean {
    const credentials = this.credentials(provider, settings);
    return provider.credentialFields.every((f) => credentials[f.key]);
  }

  context(provider: ImageProvider, settings: ProviderSettings): ProviderContext {
    return {
      model: settings.model,
      credentials: this.credentials(provider, settings),
      options: settings.options,
      timeoutMs: settings.timeoutSeconds * 1000,
    };
  }

  /** Settings safe to send to the admin browser: secrets are reduced to a hint */
  toPublic(config: AiImageConfig) {
    const providers = this.registry.all().map((provider) => {
      const settings = config.providers[provider.id];
      const { credentials: _hidden, ...rest } = settings;
      return {
        id: provider.id,
        label: provider.label,
        models: provider.models,
        optionFields: provider.optionFields,
        validationNote: provider.validationNote,
        mode: provider.mode(settings),
        estimatedCostUsd: provider.estimateCostUsd(settings, provider.mode(settings)),
        ...rest,
        credentials: provider.credentialFields.map((field) => {
          const saved = settings.credentials[field.key];
          const readable = saved ? (field.secret ? decryptSecret(saved) : saved) : null;
          return {
            key: field.key,
            label: field.label,
            help: field.help,
            secret: field.secret,
            source: saved
              ? readable
                ? 'admin'
                : 'unreadable'
              : field.env && process.env[field.env]
                ? 'env'
                : null,
            // Only admin-saved values are hinted; environment values are never echoed
            hint: readable ? (field.secret ? `••••${readable.slice(-4)}` : readable) : '',
          };
        }),
      };
    });
    const { providers: _all, ...general } = config;
    return { ...general, providers };
  }

  /** Validates and saves admin changes. Concurrent saves are serialised. */
  async update(dto: AiImageConfigUpdate, userId: string): Promise<AiImageConfig> {
    return this.prisma.$transaction(async (tx) => {
      await advisoryLock(tx, 'ai-image-config');
      const config = await this.get(tx as any);

      const number = (value: unknown, label: string, [min, max]: readonly number[], integer = true) => {
        const n = value as number;
        if (typeof n !== 'number' || !Number.isFinite(n) || (integer && !Number.isInteger(n)) || n < min || n > max) {
          throw new BadRequestException(`${label} must be ${integer ? 'a whole number' : 'a number'} from ${min} to ${max}.`);
        }
        return n;
      };

      for (const [key, range] of Object.entries(GENERAL_LIMITS)) {
        const value = (dto as any)[key];
        if (value !== undefined) (config as any)[key] = number(value, key, range);
      }
      if (dto.enabled !== undefined) config.enabled = dto.enabled === true;
      if (dto.fallbackEnabled !== undefined) config.fallbackEnabled = dto.fallbackEnabled === true;
      if (dto.priority !== undefined) {
        const ids = this.registry.all().map((p) => p.id);
        if (!Array.isArray(dto.priority) || dto.priority.some((id) => !ids.includes(id)) || new Set(dto.priority).size !== ids.length) {
          throw new BadRequestException('Priority must list every provider exactly once.');
        }
        config.priority = dto.priority;
      }

      for (const [id, change] of Object.entries(dto.providers || {})) {
        const provider = this.registry.get(id);
        if (!provider) throw new BadRequestException(`Unknown provider "${id}".`);
        const settings = config.providers[id];
        let credentialsChanged = false;

        for (const [key, range] of Object.entries(PROVIDER_LIMITS)) {
          const value = (change as any)[key];
          if (value !== undefined) {
            (settings as any)[key] = number(value, `${provider.label} ${key}`, range, key !== 'monthlyCostLimitUsd');
          }
        }
        if (change.model !== undefined && change.model !== settings.model) {
          if (!provider.modelPattern.test(change.model)) {
            throw new BadRequestException(`"${change.model}" is not a supported ${provider.label} model.`);
          }
          settings.model = change.model;
          credentialsChanged = true;
        }
        for (const [key, value] of Object.entries(change.options || {})) {
          const field = provider.optionFields.find((f) => f.key === key);
          if (!field) throw new BadRequestException(`Unknown option "${key}".`);
          if (field.type === 'select') {
            if (!field.choices!.includes(String(value))) {
              throw new BadRequestException(`${field.label} is not a valid choice.`);
            }
            settings.options[key] = String(value);
          } else {
            settings.options[key] = number(value, field.label, [field.min!, field.max!], false);
          }
        }
        for (const [key, raw] of Object.entries(change.credentials || {})) {
          const field = provider.credentialFields.find((f) => f.key === key);
          if (!field) throw new BadRequestException(`Unknown credential "${key}".`);
          const value = String(raw || '').trim();
          if (value && !field.pattern.test(value)) {
            // The value itself is never echoed back
            throw new BadRequestException(`That does not look like a valid ${provider.label} ${field.label}.`);
          }
          if (value) settings.credentials[key] = field.secret ? encryptSecret(value) : value;
          else delete settings.credentials[key];
          credentialsChanged = true;
        }

        const state = await tx.aiImageProviderState.upsert({
          where: { provider: id },
          create: { provider: id },
          update: {},
        });
        let version = state.credentialVersion;
        if (credentialsChanged) {
          // New key or model: test again before use, and forget old failures
          version += 1;
          settings.enabled = false;
          await tx.aiImageProviderState.update({
            where: { provider: id },
            data: {
              credentialVersion: version,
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
        if (change.enabled !== undefined) {
          settings.enabled = change.enabled === true;
          if (settings.enabled && state.validatedVersion !== version) {
            throw new BadRequestException(`Run "Test connection" for ${provider.label} successfully before enabling it.`);
          }
        }
      }

      const value = config as any;
      await tx.platformSetting.upsert({
        where: { key: KEY },
        create: { key: KEY, description: 'AI dish photo providers and limits', isSecret: true, value, updatedBy: userId },
        update: { value, isSecret: true, updatedBy: userId },
      });
      return config;
    });
  }
}
