import { PrismaService } from '../prisma/prisma.service';
import { RestaurantAccessService } from '../common/access/restaurant-access.service';
import { UpdateBranchProductDto } from './dto/update-branch-product.dto';
export declare class BranchProductsService {
    private readonly prisma;
    private readonly access;
    constructor(prisma: PrismaService, access: RestaurantAccessService);
    getRestaurantMatrix(restaurantId: string, ownerId: string): Promise<{
        branches: {
            id: string;
            slug: string;
            name: string;
            logoUrl: string | null;
            isActive: boolean;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
            restaurantId: string;
            address: string | null;
            latitude: number | null;
            longitude: number | null;
            orderRadiusMeters: number;
            geofenceEnabled: boolean;
            phone: string | null;
            countryCode: string | null;
            currency: string;
        }[];
        categories: {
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
        }[];
        products: ({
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
    } & {
        id: string;
        slug: string;
        ownerId: string;
        name: string;
        description: string | null;
        logoUrl: string | null;
        defaultCurrency: string;
        creditBalance: number;
        lastOrderNumber: number;
        themeConfig: import("@prisma/client/runtime/library").JsonValue | null;
        paymentConfig: import("@prisma/client/runtime/library").JsonValue | null;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
    }>;
    toggleAvailability(branchId: string, productId: string, ownerId: string): Promise<{
        id: string;
        branchId: string;
        productId: string;
        isAvailable: boolean;
        priceOverride: import("@prisma/client/runtime/library").Decimal | null;
        isEnabled: boolean;
    }>;
    updateOverride(branchId: string, productId: string, dto: UpdateBranchProductDto, ownerId: string): Promise<{
        id: string;
        branchId: string;
        productId: string;
        isAvailable: boolean;
        priceOverride: import("@prisma/client/runtime/library").Decimal | null;
        isEnabled: boolean;
    }>;
    getBranchMenu(branchId: string): Promise<{
        branch: {
            id: string;
            name: string;
            slug: string;
            address: string | null;
            latitude: number | null;
            longitude: number | null;
            orderRadiusMeters: number;
            geofenceEnabled: boolean;
            phone: string | null;
            countryCode: string | null;
            logoUrl: string | null;
            currency: string;
        };
        restaurant: {
            id: string;
            name: string;
            slug: string;
            description: string | null;
            logoUrl: string | null;
            defaultCurrency: string;
            themeConfig: import("@prisma/client/runtime/library").JsonValue;
            paymentConfig: import("@prisma/client/runtime/library").JsonValue;
        };
        isCrossCurrency: boolean;
        categories: {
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
        }[];
        items: {
            id: string;
            name: string;
            description: string | null;
            translations: import("@prisma/client/runtime/library").JsonValue;
            basePrice: import("@prisma/client/runtime/library").Decimal;
            finalPrice: import("@prisma/client/runtime/library").Decimal | null;
            priceOverride: import("@prisma/client/runtime/library").Decimal | null;
            requiresLocalPrice: boolean;
            imageUrl: string | null;
            imageCredit: import("@prisma/client/runtime/library").JsonValue;
            categoryId: string;
            categoryName: string;
            categoryTranslations: import("@prisma/client/runtime/library").JsonValue;
            isAvailable: boolean;
            isEnabled: boolean;
        }[];
    }>;
}
