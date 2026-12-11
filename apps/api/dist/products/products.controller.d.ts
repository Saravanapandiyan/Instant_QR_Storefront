import 'multer';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
export declare class ProductsController {
    private readonly productsService;
    constructor(productsService: ProductsService);
    create(user: any, createProductDto: CreateProductDto, file?: Express.Multer.File): Promise<({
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
        basePrice: import("@prisma/client/runtime/library").Decimal;
        imageUrl: string | null;
        imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
    }) | {
        aiImage: import("../ai/images/ai-image-job.service").QueueResult;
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
        basePrice: import("@prisma/client/runtime/library").Decimal;
        imageUrl: string | null;
        imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
    }>;
    findAllByRestaurant(user: any, restaurantId: string, categoryId?: string, search?: string, page?: number, limit?: number): Promise<({
        category: {
            id: string;
            name: string;
        };
        branchProducts: {
            id: string;
            branchId: string;
            productId: string;
            isAvailable: boolean;
            priceOverride: import("@prisma/client/runtime/library").Decimal | null;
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
        basePrice: import("@prisma/client/runtime/library").Decimal;
        imageUrl: string | null;
        imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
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
                priceOverride: import("@prisma/client/runtime/library").Decimal | null;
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
            basePrice: import("@prisma/client/runtime/library").Decimal;
            imageUrl: string | null;
            imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
            translations: import("@prisma/client/runtime/library").JsonValue | null;
        })[];
        meta: {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
        };
    }>;
    findOne(id: string, user: any): Promise<{
        category: {
            id: string;
            name: string;
        };
        branchProducts: {
            id: string;
            branchId: string;
            productId: string;
            isAvailable: boolean;
            priceOverride: import("@prisma/client/runtime/library").Decimal | null;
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
        basePrice: import("@prisma/client/runtime/library").Decimal;
        imageUrl: string | null;
        imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
    }>;
    update(id: string, updateProductDto: UpdateProductDto, user: any, file?: Express.Multer.File): Promise<({
        category: {
            id: string;
            name: string;
        };
        branchProducts: {
            id: string;
            branchId: string;
            productId: string;
            isAvailable: boolean;
            priceOverride: import("@prisma/client/runtime/library").Decimal | null;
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
        basePrice: import("@prisma/client/runtime/library").Decimal;
        imageUrl: string | null;
        imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
    }) | {
        aiImage: import("../ai/images/ai-image-job.service").QueueResult;
        category: {
            id: string;
            name: string;
        };
        branchProducts: {
            id: string;
            branchId: string;
            productId: string;
            isAvailable: boolean;
            priceOverride: import("@prisma/client/runtime/library").Decimal | null;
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
        basePrice: import("@prisma/client/runtime/library").Decimal;
        imageUrl: string | null;
        imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
    }>;
    remove(id: string, user: any): Promise<{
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
        basePrice: import("@prisma/client/runtime/library").Decimal;
        imageUrl: string | null;
        imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
    }>;
}
