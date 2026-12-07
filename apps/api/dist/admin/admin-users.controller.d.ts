import { AdminUsersService, AdminUsersQuery, CreateAdminUserDto, UpdateAdminUserDto, UpdateUserRoleDto, UpdateUserStatusDto } from './admin-users.service';
export declare class AdminUsersController {
    private readonly usersService;
    constructor(usersService: AdminUsersService);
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
    createUser(body: CreateAdminUserDto): Promise<{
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
    updateUser(id: string, body: UpdateAdminUserDto, req: any): Promise<{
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
    deleteUser(id: string, req: any): Promise<{
        success: boolean;
        message: string;
    }>;
    updateUserRole(id: string, body: UpdateUserRoleDto, req: any): Promise<{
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
    updateUserStatus(id: string, body: UpdateUserStatusDto, req: any): Promise<{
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
