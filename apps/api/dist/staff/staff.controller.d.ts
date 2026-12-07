import { StaffService } from './staff.service';
import { CreateStaffDto } from './dto/create-staff.dto';
import { UpdateStaffDto } from './dto/update-staff.dto';
export declare class StaffController {
    private readonly staffService;
    constructor(staffService: StaffService);
    findByRestaurant(restaurantId: string, user: any): Promise<(Omit<{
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
    create(restaurantId: string, dto: CreateStaffDto, user: any): Promise<Omit<{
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
    update(id: string, dto: UpdateStaffDto, user: any): Promise<Omit<{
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
    toggleActive(id: string, user: any): Promise<Omit<{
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
    remove(id: string, user: any): Promise<{
        message: string;
    }>;
}
