import { AiImageProviderState, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AiImageConfig, AiImageConfigService } from './ai-image-config.service';
import { ProviderRegistry } from './providers/registry';
import { ImageProvider, ProviderError, ProviderId } from './providers/provider.types';
export interface ProviderSnapshot {
    provider: ImageProvider;
    state: AiImageProviderState;
    usable: boolean;
    inFlight: number;
    lastMinute: number;
    today: number;
    month: number;
    monthCostUsd: number;
}
export type Decision = {
    type: 'use';
    provider: ProviderId;
    probe: boolean;
} | {
    type: 'wait';
} | {
    type: 'none';
};
export declare function utcDayStart(now: Date): Date;
export declare function utcMonthStart(now: Date): Date;
export declare class ImageRouterService {
    private readonly prisma;
    private readonly registry;
    private readonly configService;
    private readonly logger;
    constructor(prisma: PrismaService, registry: ProviderRegistry, configService: AiImageConfigService);
    snapshot(config: AiImageConfig, db?: Prisma.TransactionClient, now?: Date): Promise<Map<ProviderId, ProviderSnapshot>>;
    choose(config: AiImageConfig, snapshot: Map<ProviderId, ProviderSnapshot>, task: {
        selectedProvider: string | null;
        exhaustedProviders: string[];
    }, now?: Date): Decision;
    recordSuccess(provider: ProviderId, credentialVersion: number, taskIds?: string[]): Promise<void>;
    recordFailure(config: AiImageConfig, provider: ProviderId, credentialVersion: number, error: ProviderError, now?: Date): Promise<void>;
}
