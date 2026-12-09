import 'multer';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { RestaurantAccessService } from '../common/access/restaurant-access.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
import { assertClientLogoUrl, deleteStoredFileIfUnused } from '../common/storage/file-usage';
import { CreateRestaurantDto } from './dto/create-restaurant.dto';
import { UpdateRestaurantDto } from './dto/update-restaurant.dto';

@Injectable()
export class RestaurantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
    private readonly access: RestaurantAccessService,
  ) {}

  // Helper 1: Convert text into a clean URL slug (e.g. "Ananda Pure Veg" -> "ananda-pure-veg")
  private slugify(text: string): string {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  // Helper 2: Generate guaranteed unique slug by appending -1, -2 if taken
  private async generateUniqueSlug(name: string): Promise<string> {
    const baseSlug = this.slugify(name) || 'restaurant';
    let slug = baseSlug;
    let counter = 1;

    while (await this.prisma.restaurant.findUnique({ where: { slug } })) {
      slug = `${baseSlug}-${counter}`;
      counter++;
    }

    return slug;
  }

  // 1. Create a new Restaurant Concept (with optional uploaded logo file)
  async create(
    createDto: CreateRestaurantDto,
    ownerId: string,
    file?: Express.Multer.File,
  ) {
    let slug: string;

    if (createDto.slug) {
      slug = this.slugify(createDto.slug);
      const existing = await this.prisma.restaurant.findUnique({
        where: { slug },
      });

      if (existing) {
        throw new ConflictException(
          `Restaurant with slug "${slug}" already exists`,
        );
      }
    } else {
      slug = await this.generateUniqueSlug(createDto.name);
    }

    assertClientLogoUrl(createDto.logoUrl);
    let logoUrl = createDto.logoUrl;
    if (file) {
      logoUrl = await this.storageService.uploadFile(file, 'restaurants');
    }

    return this.prisma.restaurant.create({
      data: {
        name: createDto.name,
        slug,
        description: createDto.description,
        logoUrl,
        defaultCurrency: createDto.defaultCurrency || 'INR',
        paymentConfig: { serviceType: createDto.serviceType || 'DINE_IN' },
        ownerId,
      },
      include: {
        branches: true,
        _count: {
          select: { branches: true, categories: true, products: true },
        },
      },
    });
  }

  // 2. List all restaurants owned by or accessible by current user (Owner or Staff)
  async findMine(userId: string) {
    // 1. Fetch restaurants owned by the user
    const ownedRestaurants = await this.prisma.restaurant.findMany({
      where: { ownerId: userId, isDeleted: false },
      include: {
        branches: {
          where: { isDeleted: false },
        },
        _count: {
          select: { branches: true, categories: true, products: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // 2. Fetch restaurants where user is an active staff member
    const staffMemberships = await this.prisma.staffMember.findMany({
      where: { userId, isActive: true },
      include: {
        restaurant: {
          include: {
            branches: { where: { isDeleted: false } },
            _count: {
              select: { branches: true, categories: true, products: true },
            },
          },
        },
      },
    });

    // Merge without duplicates
    const ownedIds = new Set(ownedRestaurants.map((r) => r.id));
    const staffRestaurants = staffMemberships
      .filter((sm) => !ownedIds.has(sm.restaurant.id) && !sm.restaurant.isDeleted)
      .map((sm) => {
        const assigned = Array.isArray(sm.assignedBranches)
          ? (sm.assignedBranches as string[])
          : [];
        const isAllBranches = assigned.includes('ALL') || assigned.length === 0;

        const filteredBranches = isAllBranches
          ? sm.restaurant.branches
          : sm.restaurant.branches.filter((b) => assigned.includes(b.id));

        return {
          ...sm.restaurant,
          branches: filteredBranches,
          _staffRole: sm.role,
          _staffPermissions: sm.permissions,
          _assignedBranches: isAllBranches ? ['ALL'] : assigned,
        };
      });

    return [...ownedRestaurants, ...staffRestaurants];
  }

  // 3. Find one restaurant by ID with its branches and categories
  async findOne(id: string) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id },
      include: {
        branches: { where: { isDeleted: false } },
        categories: { where: { isDeleted: false } },
        _count: {
          select: { branches: true, categories: true, products: true },
        },
      },
    });

    if (!restaurant || restaurant.isDeleted) {
      throw new NotFoundException(`Restaurant with ID "${id}" not found`);
    }

    return restaurant;
  }

  // 4. Update restaurant concept (with optional new logo file)
  async update(
    id: string,
    updateDto: UpdateRestaurantDto,
    ownerId: string,
    file?: Express.Multer.File,
  ) {
    const restaurant = await this.findOne(id);

    // The owner changes everything. Staff with "Edit restaurant" (Restaurants page) may change the
    // details, logo and look. Staff who may edit outlets may only change the look (themeConfig).
    // Deleting a restaurant stays owner-only (see remove).
    const access = await this.access.get(ownerId, id);
    const onlyLook = Object.keys(updateDto).every((k) => k === 'themeConfig') && !file;
    const canEdit =
      this.access.allows(access, 'restaurants.edit') ||
      (onlyLook && this.access.allows(access, 'branches.edit'));
    if (!access.isOwner && !access.isSuperAdmin && !canEdit) {
      throw new ForbiddenException('Only the restaurant owner can change these settings');
    }

    const { serviceType, ...fields } = updateDto;
    const dataToUpdate: any = { ...fields };

    // serviceType lives inside paymentConfig, so merge it without losing payment settings
    if (serviceType) {
      dataToUpdate.paymentConfig = {
        ...((restaurant.paymentConfig as any) || {}),
        serviceType,
      };
    }

    if (updateDto.slug) {
      const slug = this.slugify(updateDto.slug);
      const existing = await this.prisma.restaurant.findUnique({
        where: { slug },
      });
      if (existing && existing.id !== id) {
        throw new ConflictException(
          `Restaurant with slug "${slug}" is already in use`,
        );
      }
      dataToUpdate.slug = slug;
    }

    assertClientLogoUrl(updateDto.logoUrl, restaurant.logoUrl);
    // Store the new file first: a rejected upload keeps the old logo
    if (file) {
      dataToUpdate.logoUrl = await this.storageService.uploadFile(file, 'restaurants');
    }

    const updated = await this.prisma.restaurant.update({
      where: { id },
      data: dataToUpdate,
      include: {
        branches: true,
        _count: {
          select: { branches: true, categories: true, products: true },
        },
      },
    });

    // The replaced logo goes only after the new one is saved, and only if nothing else shows it
    if (restaurant.logoUrl && dataToUpdate.logoUrl !== undefined && dataToUpdate.logoUrl !== restaurant.logoUrl) {
      await deleteStoredFileIfUnused(this.prisma, this.storageService, restaurant.logoUrl).catch(() => undefined);
    }
    return updated;
  }

  // 5. Delete restaurant
  /**
   * Only the owner. Kept in the database (hidden, storefront closed) instead of erased, so orders,
   * credits and history survive a mistaken delete.
   */
  async remove(id: string, ownerId: string) {
    await this.findOne(id);
    await this.access.assert(ownerId, id, 'owner');
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.branch.updateMany({
        where: { restaurantId: id, isDeleted: false },
        data: { isDeleted: true, deletedAt: now, deletedBy: ownerId },
      });
      return tx.restaurant.update({
        where: { id },
        data: { isDeleted: true, isActive: false, deletedAt: now, deletedBy: ownerId },
        select: { id: true, name: true, isDeleted: true },
      });
    });
  }

  /** A restaurant as its members see it */
  async findOneFor(id: string, userId: string) {
    await this.access.assert(userId, id, 'member');
    return this.findOne(id);
  }
}
