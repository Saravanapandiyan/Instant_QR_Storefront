import { PrismaService } from '../prisma/prisma.service';
import { SessionsService } from '../common/sessions/sessions.service';
import { Role } from '@prisma/client';
export declare class AdminUsersQuery {
    search?: string;
    role?: string;
    status?: 'ALL' | 'ACTIVE' | 'DEACTIVATED';
    restaurantId?: string;
}
export declare class CreateAdminUserDto {
    name: string;
    email: string;
    password: string;
    countryCode?: string;
    phone?: string;
    role: Role;
    restaurantId?: string;
    pinCode?: string;
}
export declare class UpdateAdminUserDto {
    name?: string;
    email?: string;
    countryCode?: string;
    phone?: string;
    role?: Role;
    password?: string;
    pinCode?: string;
}
export declare class UpdateUserRoleDto {
    role: Role;
}
export declare class UpdateUserStatusDto {
    isActive: boolean;
}
export declare class AdminUsersService {
    private readonly prisma;
    private readonly sessions?;
    constructor(prisma: PrismaService, sessions?: SessionsService | undefined);
    getUsers(query: AdminUsersQuery): Promise<{
        counts: {
            total: number;
            owners: number;
            staff: number;
            superAdmins: number;
        };
        users: {
            id: string;
            name: string;
            email: string;
            phone: string | null;
            rawPhone: string | null;
            countryCode: string | null;
            role: import("@prisma/client").$Enums.Role;
            isPlatformAdmin: boolean;
            isActive: boolean;
            createdAt: Date;
            updatedAt: Date;
            restaurants: {
                id: string;
                slug: string;
                name: string;
                isActive: boolean;
            }[];
            staffProfiles: (Omit<{
                restaurant: {
                    id: string;
                    slug: string;
                    name: string;
                };
                id: string;
                isActive: boolean;
                role: string;
                pinCode: string | null;
            }, "pinCode"> & {
                hasPin: boolean;
            })[];
        }[];
    }>;
    getUserById(id: string): Promise<{
        staffProfiles: (Omit<{
            restaurant: {
                id: string;
                slug: string;
                name: string;
            };
            id: string;
            isActive: boolean;
            permissions: import("@prisma/client/runtime/library").JsonValue;
            role: string;
            assignedBranches: import("@prisma/client/runtime/library").JsonValue;
            pinCode: string | null;
        }, "pinCode"> & {
            hasPin: boolean;
        })[];
        isActive: boolean;
        formattedPhone: string | null;
        id: string;
        name: string;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        role: import("@prisma/client").$Enums.Role;
        phone: string | null;
        countryCode: string | null;
        email: string;
        isPlatformAdmin: boolean;
        restaurants: {
            id: string;
            slug: string;
            name: string;
            isActive: boolean;
            branches: {
                id: string;
                slug: string;
                name: string;
                isActive: boolean;
            }[];
        }[];
    }>;
    createUser(dto: CreateAdminUserDto): Promise<{
        staffProfiles: (Omit<{
            restaurant: {
                id: string;
                slug: string;
                name: string;
            };
            id: string;
            isActive: boolean;
            permissions: import("@prisma/client/runtime/library").JsonValue;
            role: string;
            assignedBranches: import("@prisma/client/runtime/library").JsonValue;
            pinCode: string | null;
        }, "pinCode"> & {
            hasPin: boolean;
        })[];
        isActive: boolean;
        formattedPhone: string | null;
        id: string;
        name: string;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        role: import("@prisma/client").$Enums.Role;
        phone: string | null;
        countryCode: string | null;
        email: string;
        isPlatformAdmin: boolean;
        restaurants: {
            id: string;
            slug: string;
            name: string;
            isActive: boolean;
            branches: {
                id: string;
                slug: string;
                name: string;
                isActive: boolean;
            }[];
        }[];
    }>;
    updateUser(id: string, dto: UpdateAdminUserDto, currentAdminId: string): Promise<{
        staffProfiles: (Omit<{
            restaurant: {
                id: string;
                slug: string;
                name: string;
            };
            id: string;
            isActive: boolean;
            permissions: import("@prisma/client/runtime/library").JsonValue;
            role: string;
            assignedBranches: import("@prisma/client/runtime/library").JsonValue;
            pinCode: string | null;
        }, "pinCode"> & {
            hasPin: boolean;
        })[];
        isActive: boolean;
        formattedPhone: string | null;
        id: string;
        name: string;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        role: import("@prisma/client").$Enums.Role;
        phone: string | null;
        countryCode: string | null;
        email: string;
        isPlatformAdmin: boolean;
        restaurants: {
            id: string;
            slug: string;
            name: string;
            isActive: boolean;
            branches: {
                id: string;
                slug: string;
                name: string;
                isActive: boolean;
            }[];
        }[];
    }>;
    deleteUser(id: string, currentAdminId: string): Promise<{
        success: boolean;
        message: string;
    }>;
    updateUserRole(id: string, newRole: Role, currentAdminId: string): Promise<{
        message: string;
        user: {
            id: string;
            name: string;
            updatedAt: Date;
            isDeleted: boolean;
            role: import("@prisma/client").$Enums.Role;
            email: string;
            isPlatformAdmin: boolean;
        };
    }>;
    updateUserStatus(id: string, isActive: boolean, currentAdminId: string): Promise<{
        message: string;
        user: {
            isActive: boolean;
            id: string;
            name: string;
            updatedAt: Date;
            isDeleted: boolean;
            role: import("@prisma/client").$Enums.Role;
            email: string;
        };
    }>;
}
