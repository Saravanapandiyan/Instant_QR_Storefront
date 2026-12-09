import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { SessionsService } from '../common/sessions/sessions.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { BootstrapSuperAdminDto } from './dto/bootstrap-super-admin.dto';
export declare function toPublicUser<T extends {
    passwordHash?: string;
    staffProfiles?: any[];
}>(user: T): Omit<T, "passwordHash">;
export declare class AuthService {
    private readonly prisma;
    private readonly jwtService;
    private readonly sessions?;
    constructor(prisma: PrismaService, jwtService: JwtService, sessions?: SessionsService | undefined);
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
    static readonly QR_LOGIN_TTL_MS: number;
    private hashHandoff;
    createQrLogin(userId: string, ip?: string): Promise<{
        token: string;
        expiresAt: Date;
    }>;
    redeemQrLogin(token: string, ip?: string): Promise<{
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
    generateToken(userId: string, email: string, role: string, passwordHash?: string | null): string;
    updateProfile(userId: string, dto: {
        name?: string;
        email?: string;
        countryCode?: string;
        phone?: string;
    }): Promise<Omit<{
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
    changePassword(userId: string, currentPass: string, newPass: string): Promise<{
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
