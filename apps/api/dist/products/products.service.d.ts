import 'multer';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { Prisma } from '@prisma/client';
import { AiImageJobService, QueueResult } from '../ai/images/ai-image-job.service';
import { ImageSearchService } from '../ai/images/image-search.service';
import { RestaurantAccessService } from '../common/access/restaurant-access.service';
export declare class ProductsService {
    private readonly prisma;
    private readonly storageService;
    private readonly imageJobs;
    private readonly imageSearch;
    private readonly access;
    constructor(prisma: PrismaService, storageService: StorageService, imageJobs: AiImageJobService, imageSearch: ImageSearchService, access: RestaurantAccessService);
    private resolveImageUrl;
    private stockCredit;
    private queueAiImage;
    create(createDto: CreateProductDto, file: Express.Multer.File | undefined, userId: string): Promise<({
        category: {
            id: string;
            name: string;
        };
    } & {
        id: string;
        name: string;
        description: string | null;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        restaurantId: string;
        categoryId: string;
        basePrice: Prisma.Decimal;
        imageUrl: string | null;
        imageCredit: Prisma.JsonValue | null;
        translations: Prisma.JsonValue | null;
    }) | {
        aiImage: QueueResult;
        category: {
            id: string;
            name: string;
        };
        id: string;
        name: string;
        description: string | null;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        restaurantId: string;
        categoryId: string;
        basePrice: Prisma.Decimal;
        imageUrl: string | null;
        imageCredit: Prisma.JsonValue | null;
        translations: Prisma.JsonValue | null;
    }>;
    findAllByRestaurant(userId: string, restaurantId: string, query?: {
        categoryId?: string;
        search?: string;
        page?: number;
        limit?: number;
    }): Promise<({
        category: {
            id: string;
            name: string;
        };
        branchProducts: {
            id: string;
            branchId: string;
            productId: string;
            isAvailable: boolean;
            priceOverride: Prisma.Decimal | null;
            isEnabled: boolean;
        }[];
    } & {
        id: string;
        name: string;
        description: string | null;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        restaurantId: string;
        categoryId: string;
        basePrice: Prisma.Decimal;
        imageUrl: string | null;
        imageCredit: Prisma.JsonValue | null;
        translations: Prisma.JsonValue | null;
    })[] | {
        data: ({
            category: {
                id: string;
                name: string;
            };
            branchProducts: {
                id: string;
                branchId: string;
                productId: string;
                isAvailable: boolean;
                priceOverride: Prisma.Decimal | null;
                isEnabled: boolean;
            }[];
        } & {
            id: string;
            name: string;
            description: string | null;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
            restaurantId: string;
            categoryId: string;
            basePrice: Prisma.Decimal;
            imageUrl: string | null;
            imageCredit: Prisma.JsonValue | null;
            translations: Prisma.JsonValue | null;
        })[];
        meta: {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    findOneFor(userId: string, id: string): Promise<{
        category: {
            id: string;
            name: string;
        };
        branchProducts: {
            id: string;
            branchId: string;
            productId: string;
            isAvailable: boolean;
            priceOverride: Prisma.Decimal | null;
            isEnabled: boolean;
        }[];
    } & {
        id: string;
        name: string;
        description: string | null;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        restaurantId: string;
        categoryId: string;
        basePrice: Prisma.Decimal;
        imageUrl: string | null;
        imageCredit: Prisma.JsonValue | null;
        translations: Prisma.JsonValue | null;
    }>;
    findOne(id: string): Promise<{
        category: {
            id: string;
            name: string;
        };
        branchProducts: {
            id: string;
            branchId: string;
            productId: string;
            isAvailable: boolean;
            priceOverride: Prisma.Decimal | null;
            isEnabled: boolean;
        }[];
    } & {
        id: string;
        name: string;
        description: string | null;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        restaurantId: string;
        categoryId: string;
        basePrice: Prisma.Decimal;
        imageUrl: string | null;
        imageCredit: Prisma.JsonValue | null;
        translations: Prisma.JsonValue | null;
    }>;
    update(id: string, updateDto: UpdateProductDto, file: Express.Multer.File | undefined, userId: string): Promise<({
        category: {
            id: string;
            name: string;
        };
        branchProducts: {
            id: string;
            branchId: string;
            productId: string;
            isAvailable: boolean;
            priceOverride: Prisma.Decimal | null;
            isEnabled: boolean;
        }[];
    } & {
        id: string;
        name: string;
        description: string | null;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        restaurantId: string;
        categoryId: string;
        basePrice: Prisma.Decimal;
        imageUrl: string | null;
        imageCredit: Prisma.JsonValue | null;
        translations: Prisma.JsonValue | null;
    }) | {
        aiImage: QueueResult;
        category: {
            id: string;
            name: string;
        };
        branchProducts: {
            id: string;
            branchId: string;
            productId: string;
            isAvailable: boolean;
            priceOverride: Prisma.Decimal | null;
            isEnabled: boolean;
        }[];
        id: string;
        name: string;
        description: string | null;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        restaurantId: string;
        categoryId: string;
        basePrice: Prisma.Decimal;
        imageUrl: string | null;
        imageCredit: Prisma.JsonValue | null;
        translations: Prisma.JsonValue | null;
    }>;
    remove(id: string, userId: string): Promise<{
        id: string;
        name: string;
        description: string | null;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        restaurantId: string;
        categoryId: string;
        basePrice: Prisma.Decimal;
        imageUrl: string | null;
        imageCredit: Prisma.JsonValue | null;
        translations: Prisma.JsonValue | null;
    }>;
}
