import { AdminRestaurantsService, AdminRestaurantsQuery } from './admin-restaurants.service';
export declare class AdminRestaurantsController {
    private readonly restaurantsService;
    constructor(restaurantsService: AdminRestaurantsService);
    getRestaurants(query: AdminRestaurantsQuery): Promise<{
        counts: {
            all: number;
            active: number;
            pendingReview: number;
            suspended: number;
            free: number;
            paid: number;
        };
        restaurants: {
            id: string;
            name: string;
            slug: string;
            description: string | null;
            logoUrl: string | null;
            defaultCurrency: string;
            creditBalance: number;
            planTier: "FREE" | "PAID";
            isActive: boolean;
            status: string;
            createdAt: Date;
            owner: {
                id: string;
                email: string;
                name: string;
                countryCode: string | null;
                phone: string | null;
                role: import("@prisma/client").$Enums.Role;
            };
            branchesCount: number;
            productsCount: number;
            categoriesCount: number;
            ordersCount: number;
            branches: {
                id: string;
                name: string;
                phone: string | null;
                slug: string;
                isActive: boolean;
                address: string | null;
            }[];
        }[];
    }>;
    getRestaurantById(id: string): Promise<{
        status: string;
        owner: {
            id: string;
            email: string;
            name: string;
            countryCode: string | null;
            phone: string | null;
            createdAt: Date;
        };
        branches: {
            id: string;
            name: string;
            countryCode: string | null;
            phone: string | null;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
            slug: string;
            logoUrl: string | null;
            isActive: boolean;
            restaurantId: string;
            address: string | null;
            latitude: number | null;
            longitude: number | null;
            orderRadiusMeters: number;
            geofenceEnabled: boolean;
            currency: string;
        }[];
        categories: {
            id: string;
            name: string;
            isActive: boolean;
            _count: {
                products: number;
            };
            sortOrder: number;
        }[];
        _count: {
            branches: number;
            categories: number;
            products: number;
        };
        id: string;
        name: string;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        ownerId: string;
        slug: string;
        description: string | null;
        logoUrl: string | null;
        defaultCurrency: string;
        creditBalance: number;
        themeConfig: import("@prisma/client/runtime/library").JsonValue | null;
        paymentConfig: import("@prisma/client/runtime/library").JsonValue | null;
        isActive: boolean;
    }>;
    updateRestaurantStatus(id: string, body: {
        isActive: boolean;
    }): Promise<{
        id: string;
        name: string;
        slug: string;
        isActive: boolean;
        status: string;
        message: string;
    }>;
    adjustRestaurantCredits(id: string, body: {
        delta: number;
        reason: string;
        notes?: string;
    }, req: any): Promise<{
        success: boolean;
        message: string;
        newBalance: number;
        entry: {
            id: string;
            createdAt: Date;
            restaurantId: string;
            reason: string;
            delta: number;
            refId: string | null;
            idempotencyKey: string | null;
            balanceAfter: number;
        };
    }>;
    impersonateRestaurant(id: string): Promise<{
        accessToken: string;
        user: {
            id: string;
            email: string;
            name: string;
            role: import("@prisma/client").$Enums.Role;
        };
        restaurant: {
            id: string;
            name: string;
            slug: string;
        };
    }>;
}
