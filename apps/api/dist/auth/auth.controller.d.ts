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
        user: Omit<{
            id: string;
            name: string;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
            role: import("@prisma/client").$Enums.Role;
            phone: string | null;
            countryCode: string | null;
            email: string;
            passwordHash: string;
            isPlatformAdmin: boolean;
        }, "passwordHash">;
        accessToken: string;
    }>;
    login(dto: LoginDto): Promise<{
        user: Omit<{
            staffProfiles: ({
                restaurant: {
                    id: string;
                    slug: string;
                    name: string;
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
            })[];
        } & {
            id: string;
            name: string;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
            role: import("@prisma/client").$Enums.Role;
            phone: string | null;
            countryCode: string | null;
            email: string;
            passwordHash: string;
            isPlatformAdmin: boolean;
        }, "passwordHash">;
        accessToken: string;
    }>;
    createQrLogin(user: any, req: any): Promise<{
        token: string;
        expiresAt: Date;
    }>;
    redeemQrLogin(dto: RedeemQrLoginDto, req: any): Promise<{
        user: Omit<{
            staffProfiles: ({
                restaurant: {
                    id: string;
                    slug: string;
                    name: string;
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
            })[];
        } & {
            id: string;
            name: string;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
            role: import("@prisma/client").$Enums.Role;
            phone: string | null;
            countryCode: string | null;
            email: string;
            passwordHash: string;
            isPlatformAdmin: boolean;
        }, "passwordHash">;
        accessToken: string;
    }>;
    getProfile(user: any): any;
    updateProfile(user: any, dto: UpdateProfileDto): Promise<Omit<{
        id: string;
        name: string;
        createdAt: Date;
        updatedAt: Date;
        isDeleted: boolean;
        deletedAt: Date | null;
        deletedBy: string | null;
        role: import("@prisma/client").$Enums.Role;
        phone: string | null;
        countryCode: string | null;
        email: string;
        passwordHash: string;
        isPlatformAdmin: boolean;
    }, "passwordHash">>;
    changePassword(user: any, dto: ChangePasswordDto): Promise<{
        message: string;
        accessToken: string;
    }>;
    getAdminStatus(): Promise<{
        hasSuperAdmin: boolean;
        totalSuperAdmins: number;
    }>;
    bootstrapSuperAdmin(dto: BootstrapSuperAdminDto): Promise<{
        user: Omit<{
            id: string;
            name: string;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
            role: import("@prisma/client").$Enums.Role;
            phone: string | null;
            countryCode: string | null;
            email: string;
            passwordHash: string;
            isPlatformAdmin: boolean;
        }, "passwordHash">;
        accessToken: string;
    }>;
    adminLogin(dto: LoginDto): Promise<{
        user: Omit<{
            id: string;
            name: string;
            createdAt: Date;
            updatedAt: Date;
            isDeleted: boolean;
            deletedAt: Date | null;
            deletedBy: string | null;
            role: import("@prisma/client").$Enums.Role;
            phone: string | null;
            countryCode: string | null;
            email: string;
            passwordHash: string;
            isPlatformAdmin: boolean;
        }, "passwordHash">;
        accessToken: string;
    }>;
}
