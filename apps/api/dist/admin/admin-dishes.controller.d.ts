import { AdminDishesService, AdminDishesQuery, CreateAdminDishDto, UpdateAdminDishDto } from './admin-dishes.service';
export declare class AdminDishesController {
    private readonly dishesService;
    constructor(dishesService: AdminDishesService);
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
            translations: import("@prisma/client/runtime/library").JsonValue | null;
            sortOrder: number;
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
        categoryId: string;
        imageUrl: string | null;
        imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
    }>;
    createDish(body: CreateAdminDishDto): Promise<{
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
            translations: import("@prisma/client/runtime/library").JsonValue | null;
            sortOrder: number;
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
        categoryId: string;
        imageUrl: string | null;
        imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
    }>;
    updateDish(id: string, body: UpdateAdminDishDto): Promise<{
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
            translations: import("@prisma/client/runtime/library").JsonValue | null;
            sortOrder: number;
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
        categoryId: string;
        imageUrl: string | null;
        imageCredit: import("@prisma/client/runtime/library").JsonValue | null;
        translations: import("@prisma/client/runtime/library").JsonValue | null;
    }>;
    toggleStock(id: string, body: {
        inStock: boolean;
        branchId?: string;
    }): Promise<{
        success: boolean;
        dishId: string;
        inStock: boolean;
        message: string;
    }>;
    deleteDish(id: string, req: any): Promise<{
        success: boolean;
        message: string;
    }>;
}
