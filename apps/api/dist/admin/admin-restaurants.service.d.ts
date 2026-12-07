import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { CreditsService } from '../credits/credits.service';
export declare class AdminRestaurantsQuery {
    search?: string;
    status?: 'ALL' | 'ACTIVE' | 'PENDING_REVIEW' | 'SUSPENDED';
    planTier?: 'ALL' | 'FREE' | 'PAID';
}
export declare class AdminRestaurantsService {
    private readonly prisma;
    private readonly authService;
    private readonly creditsService;
    private readonly jwtService;
    private readonly logger;
    constructor(prisma: PrismaService, authService: AuthService, creditsService: CreditsService, jwtService: JwtService);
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
            planTier: "PAID" | "FREE";
            isActive: boolean;
            status: string;
            createdAt: Date;
            owner: {
                id: string;
                name: string;
                role: import("@prisma/client").$Enums.Role;
                phone: string | null;
                countryCode: string | null;
                email: string;
            };
            branchesCount: number;
            productsCount: number;
            categoriesCount: number;
            ordersCount: number;
            branches: {
                id: string;
                slug: string;
                name: string;
                isActive: boolean;
                address: string | null;
                phone: string | null;
            }[];
        }[];
    }>;
    getRestaurantById(id: string): Promise<{
        status: string;
        owner: {
            id: string;
            name: string;
            createdAt: Date;
            phone: string | null;
            countryCode: string | null;
            email: string;
        };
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
    updateRestaurantStatus(id: string, isActive: boolean): Promise<{
        id: string;
        name: string;
        slug: string;
        isActive: boolean;
        status: string;
        message: string;
    }>;
    adjustRestaurantCredits(restaurantId: string, delta: number, reason: string, notes: string | undefined, adminUserId: string): Promise<{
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
    impersonateRestaurant(restaurantId: string, adminUserId: string): Promise<{
        accessToken: string;
        expiresIn: number;
        user: {
            id: string;
            name: string;
            role: import("@prisma/client").$Enums.Role;
            email: string;
        };
        restaurant: {
            id: string;
            name: string;
            slug: string;
        };
    }>;
}
