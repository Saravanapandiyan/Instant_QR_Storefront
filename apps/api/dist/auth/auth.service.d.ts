import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { BootstrapSuperAdminDto } from './dto/bootstrap-super-admin.dto';
export declare class AuthService {
    private readonly prisma;
    private readonly jwtService;
    constructor(prisma: PrismaService, jwtService: JwtService);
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
    static readonly QR_LOGIN_TTL_MS: number;
    private hashHandoff;
    createQrLogin(userId: string, ip?: string): Promise<{
        token: string;
        expiresAt: Date;
    }>;
    redeemQrLogin(token: string, ip?: string): Promise<{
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
    generateToken(userId: string, email: string, role: string): string;
    updateProfile(userId: string, dto: {
        name?: string;
        email?: string;
        countryCode?: string;
        phone?: string;
    }): Promise<{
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
    changePassword(userId: string, currentPass: string, newPass: string): Promise<{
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
