import { PrismaService } from '../../prisma/prisma.service';
export type AccessNeed = 'member' | 'owner' | 'menu' | 'menu.catalog' | `${string}.${string}`;
export interface RestaurantAccess {
    restaurantId: string;
    ownerId: string;
    isOwner: boolean;
    isSuperAdmin: boolean;
    permissions: Record<string, any> | null;
    branches: 'ALL' | string[];
}
interface UserLike {
    id: string;
    role?: string | null;
    isPlatformAdmin?: boolean | null;
}
export declare function hasMenuPage(perms: Record<string, any> | null | undefined): boolean;
export declare class RestaurantAccessService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    get(user: UserLike | string, restaurantId: string): Promise<RestaurantAccess>;
    allows(access: RestaurantAccess, need: AccessNeed, branchId?: string | null): boolean;
    allowsBranch(access: RestaurantAccess, branchId: string): boolean;
    assert(user: UserLike | string, restaurantId: string, need: AccessNeed, branchId?: string | null): Promise<RestaurantAccess>;
    assertBranch(user: UserLike | string, branchId: string, need: AccessNeed): Promise<{
        access: RestaurantAccess;
        restaurantId: string;
    }>;
    private loadUser;
}
export {};
