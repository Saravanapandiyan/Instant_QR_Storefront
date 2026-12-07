import { PrismaService } from '../prisma/prisma.service';
export declare class AdminDishesQuery {
    restaurantId?: string;
    branchId?: string;
    categoryId?: string;
    search?: string;
}
export declare class CreateAdminDishDto {
    restaurantId: string;
    categoryId: string;
    name: string;
    description?: string;
    basePrice: number;
    imageUrl?: string;
}
export declare class UpdateAdminDishDto {
    name?: string;
    description?: string;
    basePrice?: number;
    imageUrl?: string;
    categoryId?: string;
}
export declare class AdminDishesService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    getDishes(query: AdminDishesQuery): Promise<{
        total: number;
        filteredCount: number;
        dishes: {
            id: string;
            name: string;
            description: string | null;
            basePrice: number;
            imageUrl: string | null;
            restaurantId: string;
            restaurant: {
                id: string;
                slug: string;
                name: string;
                defaultCurrency: string;
            };
            categoryId: string;
            category: {
                id: string;
                name: string;
            };
            inStock: boolean;
            branchProductsCount: number;
            createdAt: Date;
            updatedAt: Date;
        }[];
    }>;
    getDishById(id: string): Promise<{
        basePrice: number;
        restaurant: {
            id: string;
            slug: string;
            name: string;
            defaultCurrency: string;
        };
        category: {
            id: string;
            name: string;
            description: string | null;
            isActive: boolean;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
            restaurantId: string;
            sortOrder: number;
            translations: import("@prisma/client/runtime/library").JsonValue | null;
        };
        branchProducts: ({
            branch: {
                id: string;
                slug: string;
                name: string;
            };
        } & {
            id: string;
            branchId: string;
            productId: string;
            isAvailable: boolean;
            priceOverride: import("@prisma/client/runtime/library").Decimal | null;
            isEnabled: boolean;
        })[];
        id: string;
        name: string;
        description: string | null;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        restaurantId: string;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
        categoryId: string;
        imageUrl: string | null;
        imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
    }>;
    createDish(dto: CreateAdminDishDto): Promise<{
        basePrice: number;
        restaurant: {
            id: string;
            slug: string;
            name: string;
            defaultCurrency: string;
        };
        category: {
            id: string;
            name: string;
            description: string | null;
            isActive: boolean;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
            restaurantId: string;
            sortOrder: number;
            translations: import("@prisma/client/runtime/library").JsonValue | null;
        };
        branchProducts: ({
            branch: {
                id: string;
                slug: string;
                name: string;
            };
        } & {
            id: string;
            branchId: string;
            productId: string;
            isAvailable: boolean;
            priceOverride: import("@prisma/client/runtime/library").Decimal | null;
            isEnabled: boolean;
        })[];
        id: string;
        name: string;
        description: string | null;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        restaurantId: string;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
        categoryId: string;
        imageUrl: string | null;
        imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
    }>;
    updateDish(id: string, dto: UpdateAdminDishDto): Promise<{
        basePrice: number;
        restaurant: {
            id: string;
            slug: string;
            name: string;
            defaultCurrency: string;
        };
        category: {
            id: string;
            name: string;
            description: string | null;
            isActive: boolean;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
            restaurantId: string;
            sortOrder: number;
            translations: import("@prisma/client/runtime/library").JsonValue | null;
        };
        branchProducts: ({
            branch: {
                id: string;
                slug: string;
                name: string;
            };
        } & {
            id: string;
            branchId: string;
            productId: string;
            isAvailable: boolean;
            priceOverride: import("@prisma/client/runtime/library").Decimal | null;
            isEnabled: boolean;
        })[];
        id: string;
        name: string;
        description: string | null;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        restaurantId: string;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
        categoryId: string;
        imageUrl: string | null;
        imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
    }>;
    toggleStock(id: string, inStock: boolean, branchId?: string): Promise<{
        success: boolean;
        dishId: string;
        inStock: boolean;
        message: string;
    }>;
    deleteDish(id: string, adminUserId: string): Promise<{
        success: boolean;
        message: string;
    }>;
}
