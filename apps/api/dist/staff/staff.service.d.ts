import { PrismaService } from '../prisma/prisma.service';
import { SessionsService } from '../common/sessions/sessions.service';
import { RestaurantAccessService } from '../common/access/restaurant-access.service';
import { CreateStaffDto } from './dto/create-staff.dto';
import { UpdateStaffDto } from './dto/update-staff.dto';
export declare class StaffService {
    private readonly prisma;
    private readonly access;
    private readonly sessions?;
    constructor(prisma: PrismaService, access: RestaurantAccessService, sessions?: SessionsService | undefined);
    private userId;
    private isOwnersOwnStaffAccount;
    private checkManagerLimits;
    private checkBranches;
    findByRestaurant(restaurantId: string, currentUserId: string): Promise<(Omit<{
        user: {
            id: string;
            name: string;
            role: import("@prisma/client").$Enums.Role;
            phone: string | null;
            countryCode: string | null;
            email: string;
        };
    } & {
        id: string;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
        restaurantId: string;
        permissions: import("@prisma/client/runtime/library").JsonValue;
        userId: string;
        role: string;
        assignedBranches: import("@prisma/client/runtime/library").JsonValue;
        pinCode: string | null;
    }, "pinCode"> & {
        hasPin: boolean;
    })[]>;
    create(restaurantId: string, dto: CreateStaffDto, currentUserId: string): Promise<Omit<{
        user: {
            id: string;
            name: string;
            role: import("@prisma/client").$Enums.Role;
            phone: string | null;
            countryCode: string | null;
            email: string;
        };
    } & {
        id: string;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
        restaurantId: string;
        permissions: import("@prisma/client/runtime/library").JsonValue;
        userId: string;
        role: string;
        assignedBranches: import("@prisma/client/runtime/library").JsonValue;
        pinCode: string | null;
    }, "pinCode"> & {
        hasPin: boolean;
    }>;
    update(id: string, dto: UpdateStaffDto, currentUserId: string): Promise<Omit<{
        user: {
            id: string;
            name: string;
            role: import("@prisma/client").$Enums.Role;
            phone: string | null;
            countryCode: string | null;
            email: string;
        };
    } & {
        id: string;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
        restaurantId: string;
        permissions: import("@prisma/client/runtime/library").JsonValue;
        userId: string;
        role: string;
        assignedBranches: import("@prisma/client/runtime/library").JsonValue;
        pinCode: string | null;
    }, "pinCode"> & {
        hasPin: boolean;
    }>;
    toggleActive(id: string, currentUserId: string): Promise<Omit<{
        user: {
            id: string;
            name: string;
            role: import("@prisma/client").$Enums.Role;
            phone: string | null;
            countryCode: string | null;
            email: string;
        };
    } & {
        id: string;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
        restaurantId: string;
        permissions: import("@prisma/client/runtime/library").JsonValue;
        userId: string;
        role: string;
        assignedBranches: import("@prisma/client/runtime/library").JsonValue;
        pinCode: string | null;
    }, "pinCode"> & {
        hasPin: boolean;
    }>;
    remove(id: string, currentUserId: string): Promise<{
        message: string;
    }>;
}
