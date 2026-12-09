import type { PrismaService } from '../../prisma/prisma.service';
import type { StorageService } from './storage.service';
export declare function deleteStoredFileIfUnused(prisma: PrismaService, storage: StorageService, stored: string | null | undefined): Promise<void>;
export declare function assertClientLogoUrl(value: unknown, current?: string | null): void;
