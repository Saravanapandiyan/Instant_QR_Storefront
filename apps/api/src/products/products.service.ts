import 'multer';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { deleteStoredFileIfUnused } from '../common/storage/file-usage';
import { StorageService } from '../common/storage/storage.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { Prisma } from '@prisma/client';
import { isStockPhotoUrl } from '../common/storage/dish-image.util';
import { AiImageJobService, QueueResult } from '../ai/images/ai-image-job.service';
import { ImageSearchService, PhotoCredit } from '../ai/images/image-search.service';
import { RestaurantAccessService } from '../common/access/restaurant-access.service';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
    private readonly imageJobs: AiImageJobService,
    private readonly imageSearch: ImageSearchService,
    private readonly access: RestaurantAccessService,
  ) {}

  // Accepts a stored product path or a web URL; web images other than stock photos are saved locally
  private async resolveImageUrl(imageUrl: string): Promise<string> {
    if (/^https?:\/\//.test(imageUrl)) {
      return this.storageService.persistDishImageUrl(imageUrl);
    }
    if (/^(\/uploads\/)?products\/[\w.-]+$/.test(imageUrl)) return imageUrl;
    throw new BadRequestException('Image URL is not valid');
  }

  // Credit is kept only for hotlinked stock photos; using one is reported to the provider
  private stockCredit(imageUrl: string | null | undefined, raw?: string): PhotoCredit | null {
    if (!raw || !imageUrl || !isStockPhotoUrl(imageUrl)) return null;
    try {
      const { source, name, link, downloadLocation } = JSON.parse(raw);
      if (typeof name !== 'string' || typeof link !== 'string') return null;
      const credit: PhotoCredit = {
        source: source === 'pexels' ? 'pexels' : 'unsplash',
        name,
        link,
        downloadLocation,
      };
      void this.imageSearch.trackDownload(credit);
      return credit;
    } catch {
      return null;
    }
  }

  // The dish is already saved, so a queueing problem is only reported
  private async queueAiImage(
    userId: string,
    restaurantId: string,
    productId: string,
  ): Promise<QueueResult> {
    try {
      return await this.imageJobs.queue(userId, restaurantId, [productId]);
    } catch (err: any) {
      return {
        jobId: null,
        queued: 0,
        skipped: [],
        message: `Dish saved, but the AI photo was not queued: ${err.message}`,
      };
    }
  }

  // 1. Create product under a restaurant concept and seed BranchProduct for all existing branches
  async create(createDto: CreateProductDto, file: Express.Multer.File | undefined, userId: string) {
    // Adding a dish changes the menu at every outlet
    await this.access.assert(userId, createDto.restaurantId, 'menu.catalog');

    // Verify restaurant exists
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: createDto.restaurantId, isDeleted: false },
    });
    if (!restaurant) {
      throw new NotFoundException('Restaurant not found');
    }

    // Verify category exists and belongs to this restaurant
    const category = await this.prisma.category.findUnique({
      where: { id: createDto.categoryId, isDeleted: false },
    });
    if (!category || category.restaurantId !== createDto.restaurantId) {
      throw new BadRequestException(
        'Category does not exist or does not belong to this restaurant',
      );
    }

    // Handle image file
    let imageUrl: string | undefined;
    if (file) {
      imageUrl = await this.storageService.uploadFile(file, 'products');
    } else if (createDto.imageUrl) {
      imageUrl = await this.resolveImageUrl(createDto.imageUrl);
    }
    const credit = file ? null : this.stockCredit(imageUrl, createDto.imageCredit);

    // Create the master product
    const product = await this.prisma.product.create({
      data: {
        restaurantId: createDto.restaurantId,
        categoryId: createDto.categoryId,
        name: createDto.name,
        description: createDto.description,
        basePrice: createDto.basePrice,
        imageUrl,
        imageCredit: credit ? { ...credit } : undefined,
      },
      include: {
        category: { select: { id: true, name: true } },
      },
    });

    // Auto-seed BranchProduct for all existing branches of this restaurant
    const branches = await this.prisma.branch.findMany({
      where: { restaurantId: createDto.restaurantId, isDeleted: false },
      select: { id: true },
    });

    if (branches.length > 0) {
      await this.prisma.branchProduct.createMany({
        data: branches.map((b) => ({
          branchId: b.id,
          productId: product.id,
          isAvailable: true,
          isEnabled: true,
        })),
        skipDuplicates: true,
      });
    }

    if (createDto.generateImage === 'true' && userId) {
      const aiImage = await this.queueAiImage(userId, product.restaurantId, product.id);
      return { ...product, aiImage };
    }
    return product;
  }

  // 2. Get all products for a restaurant (with optional search, category filter, and pagination)
  async findAllByRestaurant(
    userId: string,
    restaurantId: string,
    query: {
      categoryId?: string;
      search?: string;
      page?: number;
      limit?: number;
    } = {},
  ) {
    await this.access.assert(userId, restaurantId, 'member');
    const { categoryId, search, page, limit } = query;

    const where: any = {
      restaurantId,
      isDeleted: false,
    };

    if (categoryId) {
      where.categoryId = categoryId;
    }

    if (search && search.trim() !== '') {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (page && limit) {
      const pageNum = Number(page);
      const limitNum = Number(limit);
      const skip = (pageNum - 1) * limitNum;

      const [items, total] = await Promise.all([
        this.prisma.product.findMany({
          where,
          skip,
          take: limitNum,
          orderBy: { createdAt: 'desc' },
          include: {
            category: { select: { id: true, name: true } },
            branchProducts: true,
          },
        }),
        this.prisma.product.count({ where }),
      ]);

      return {
        data: items,
        meta: {
          total,
          page: pageNum,
          limit: limitNum,
          totalPages: Math.ceil(total / limitNum),
        },
      };
    }

    return this.prisma.product.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        category: { select: { id: true, name: true } },
        branchProducts: true,
      },
    });
  }

  /** A dish the user may see (any member of its restaurant) */
  async findOneFor(userId: string, id: string) {
    const product = await this.findOne(id);
    await this.access.assert(userId, product.restaurantId, 'member');
    return product;
  }

  // 3. Find one product by ID
  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id, isDeleted: false },
      include: {
        category: { select: { id: true, name: true } },
        branchProducts: true,
      },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return product;
  }

  // 4. Update product details (and optionally replace image)
  async update(
    id: string,
    updateDto: UpdateProductDto,
    file: Express.Multer.File | undefined,
    userId: string,
  ) {
    const product = await this.findOne(id);
    // Name, photo, category and base price are shared by every outlet
    await this.access.assert(userId, product.restaurantId, 'menu.catalog');

    if (updateDto.categoryId && updateDto.categoryId !== product.categoryId) {
      const category = await this.prisma.category.findUnique({
        where: { id: updateDto.categoryId, isDeleted: false },
      });
      if (!category || category.restaurantId !== product.restaurantId) {
        throw new BadRequestException(
          'New category does not belong to this restaurant',
        );
      }
    }

    // A dish never moves to another restaurant
    const { imageUrl: requested, imageCredit, generateImage, restaurantId: _ignored, ...fields } = updateDto;

    // undefined = keep the photo, null = remove it
    let imageUrl: string | null | undefined;
    if (file) {
      imageUrl = await this.storageService.uploadFile(file, 'products');
    } else if (requested === '') {
      imageUrl = null;
    } else if (requested !== undefined && requested !== product.imageUrl) {
      imageUrl = await this.resolveImageUrl(requested);
    }
    const credit = file ? null : this.stockCredit(imageUrl, imageCredit);

    const updated = await this.prisma.product.update({
      where: { id },
      data: {
        ...fields,
        ...(imageUrl !== undefined
          ? { imageUrl, imageCredit: credit ? { ...credit } : Prisma.DbNull }
          : {}),
      },
      include: {
        category: { select: { id: true, name: true } },
        branchProducts: true,
      },
    });

    // Remove the replaced file unless another dish still shows it
    if (imageUrl !== undefined && product.imageUrl && product.imageUrl !== imageUrl) {
      await deleteStoredFileIfUnused(this.prisma, this.storageService, product.imageUrl).catch(() => undefined);
    }

    if (generateImage === 'true' && userId) {
      const aiImage = await this.queueAiImage(userId, updated.restaurantId, updated.id);
      return { ...updated, aiImage };
    }
    return updated;
  }

  // 5. Soft-delete a product
  async remove(id: string, userId: string) {
    const product = await this.findOne(id);
    await this.access.assert(userId, product.restaurantId, 'menu.catalog');

    return this.prisma.product.update({
      where: { id },
      data: {
        isDeleted: true,
        deletedAt: new Date(),
        deletedBy: userId,
      },
    });
  }
}
