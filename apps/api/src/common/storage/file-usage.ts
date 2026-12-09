import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import type { StorageService } from './storage.service';

/** 'restaurants/x.png' and '/uploads/restaurants/x.png' are the same stored file */
function storedVariants(stored: string): string[] {
  const relative = stored.replace(/^\/+/, '').replace(/^uploads\//, '');
  return [relative, `/uploads/${relative}`, `uploads/${relative}`, `/${relative}`];
}

/**
 * Deletes a stored file only when no restaurant, outlet or dish still shows it.
 * A path copied from another restaurant can therefore never be used to delete that restaurant's picture.
 */
export async function deleteStoredFileIfUnused(
  prisma: PrismaService,
  storage: StorageService,
  stored: string | null | undefined,
): Promise<void> {
  if (!stored || /^https?:\/\//i.test(stored)) return;
  const variants = storedVariants(stored);
  const [restaurants, branches, products] = await Promise.all([
    prisma.restaurant.count({ where: { logoUrl: { in: variants } } }),
    prisma.branch.count({ where: { logoUrl: { in: variants } } }),
    prisma.product.count({ where: { imageUrl: { in: variants } } }),
  ]);
  if (restaurants + branches + products > 0) return;
  await storage.deleteFile(stored);
}

/**
 * A logo address typed by the client: a web address, empty, or the one already saved.
 * Paths of files stored on this server are set only by uploading, never by sending their name.
 */
export function assertClientLogoUrl(value: unknown, current?: string | null): void {
  if (value === undefined || value === null || value === '') return;
  if (typeof value !== 'string') throw new BadRequestException('Logo URL is not valid');
  if (current && value === current) return;
  if (/^https?:\/\/\S+$/i.test(value)) return;
  throw new BadRequestException('Logo URL is not valid. Upload the logo as a file instead.');
}
