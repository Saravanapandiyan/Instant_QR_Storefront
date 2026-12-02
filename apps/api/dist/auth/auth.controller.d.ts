import { RedeemQrLoginDto } from './dto/qr-login.dto';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { BootstrapSuperAdminDto } from './dto/bootstrap-super-admin.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
export declare class AuthController {
    private readonly authService;
    constructor(authService: AuthService);
    register(dto: RegisterDto): Promise<{
        user: {
            id: string;
            email: string;
            name: string;
            countryCode: string | null;
            phone: string | null;
            role: import("@prisma/client").$Enums.Role;
            isPlatformAdmin: boolean;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
        };
        accessToken: string;
    }>;
    login(dto: LoginDto): Promise<{
        user: {
            staffProfiles: ({
                restaurant: {
                    id: string;
                    name: string;
                    slug: string;
                };
            } & {
                id: string;
                role: string;
                createdAt: Date;
                updatedAt: Date;
                isActive: boolean;
                restaurantId: string;
                userId: string;
                assignedBranches: import("@prisma/client/runtime/library").JsonValue;
                permissions: import("@prisma/client/runtime/library").JsonValue;
                pinCode: string | null;
            })[];
            id: string;
            email: string;
            name: string;
            countryCode: string | null;
            phone: string | null;
            role: import("@prisma/client").$Enums.Role;
            isPlatformAdmin: boolean;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
        };
        accessToken: string;
    }>;
    createQrLogin(user: any, req: any): Promise<{
        token: string;
        expiresAt: Date;
    }>;
    redeemQrLogin(dto: RedeemQrLoginDto, req: any): Promise<{
        user: {
            staffProfiles: ({
                restaurant: {
                    id: string;
                    name: string;
                    slug: string;
                };
            } & {
                id: string;
                role: string;
                createdAt: Date;
                updatedAt: Date;
                isActive: boolean;
                restaurantId: string;
                userId: string;
                assignedBranches: import("@prisma/client/runtime/library").JsonValue;
                permissions: import("@prisma/client/runtime/library").JsonValue;
                pinCode: string | null;
            })[];
            id: string;
            email: string;
            name: string;
            countryCode: string | null;
            phone: string | null;
            role: import("@prisma/client").$Enums.Role;
            isPlatformAdmin: boolean;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
        };
        accessToken: string;
    }>;
    getProfile(user: any): any;
    updateProfile(user: any, dto: UpdateProfileDto): Promise<{
        id: string;
        email: string;
        name: string;
        countryCode: string | null;
        phone: string | null;
        role: import("@prisma/client").$Enums.Role;
        isPlatformAdmin: boolean;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
    }>;
    changePassword(user: any, dto: ChangePasswordDto): Promise<{
        message: string;
    }>;
    getAdminStatus(): Promise<{
        hasSuperAdmin: boolean;
        totalSuperAdmins: number;
    }>;
    bootstrapSuperAdmin(dto: BootstrapSuperAdminDto): Promise<{
        user: {
            id: string;
            email: string;
            name: string;
            countryCode: string | null;
            phone: string | null;
            role: import("@prisma/client").$Enums.Role;
            isPlatformAdmin: boolean;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
        };
        accessToken: string;
    }>;
    adminLogin(dto: LoginDto): Promise<{
        user: {
            id: string;
            email: string;
            name: string;
            countryCode: string | null;
            phone: string | null;
            role: import("@prisma/client").$Enums.Role;
            isPlatformAdmin: boolean;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
        };
        accessToken: string;
    }>;
}
