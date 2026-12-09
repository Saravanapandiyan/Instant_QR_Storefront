"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var AuthService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
exports.toPublicUser = toPublicUser;
const common_1 = require("@nestjs/common");
const jwt_1 = require("@nestjs/jwt");
const bcrypt = __importStar(require("bcrypt"));
const crypto_1 = require("crypto");
const common_2 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const sessions_service_1 = require("../common/sessions/sessions.service");
const password_version_1 = require("../common/sessions/password-version");
const pin_util_1 = require("../staff/pin.util");
function toPublicUser(user) {
    const { passwordHash: _hash, ...rest } = user;
    if (!Array.isArray(rest.staffProfiles))
        return rest;
    return {
        ...rest,
        staffProfiles: rest.staffProfiles.map(({ pinCode, ...sp }) => ({ ...sp, hasPin: Boolean(pinCode) })),
    };
}
const FAILED_LIMIT = 8;
const FAILED_WINDOW_MS = 15 * 60 * 1000;
const failedLogins = new Map();
let AuthService = class AuthService {
    static { AuthService_1 = this; }
    prisma;
    jwtService;
    sessions;
    constructor(prisma, jwtService, sessions) {
        this.prisma = prisma;
        this.jwtService = jwtService;
        this.sessions = sessions;
    }
    async register(dto) {
        const existing = await this.prisma.user.findUnique({
            where: { email: dto.email.toLowerCase() },
        });
        if (existing) {
            throw new common_1.ConflictException('An account with this email already exists');
        }
        const passwordHash = await bcrypt.hash(dto.password, 10);
        const user = await this.prisma.user.create({
            data: {
                email: dto.email.toLowerCase(),
                passwordHash,
                name: dto.name,
                countryCode: dto.countryCode,
                phone: dto.phone,
                role: 'ADMIN',
            },
        });
        const accessToken = this.generateToken(user.id, user.email, user.role, user.passwordHash);
        const sanitizedUser = toPublicUser(user);
        return {
            user: sanitizedUser,
            accessToken,
        };
    }
    async login(dto) {
        const rawIdentifier = (dto.email || '').trim();
        const cleanDigits = rawIdentifier.replace(/\D/g, '');
        const isEmail = rawIdentifier.includes('@');
        let user = null;
        if (isEmail) {
            user = await this.prisma.user.findUnique({
                where: { email: rawIdentifier.toLowerCase() },
                include: {
                    staffProfiles: {
                        include: {
                            restaurant: {
                                select: { id: true, name: true, slug: true },
                            },
                        },
                    },
                },
            });
        }
        if (!user && cleanDigits.length >= 7) {
            const candidates = await this.prisma.user.findMany({
                where: {
                    phone: { endsWith: cleanDigits.slice(-7) },
                    isDeleted: false,
                },
                take: 20,
                include: {
                    staffProfiles: {
                        include: {
                            restaurant: {
                                select: { id: true, name: true, slug: true },
                            },
                        },
                    },
                },
            });
            const matches = candidates.filter((u) => {
                if (!u.phone)
                    return false;
                const uDigits = u.phone.replace(/\D/g, '');
                const withCode = `${(u.countryCode || '').replace(/\D/g, '')}${uDigits}`;
                return uDigits === cleanDigits || withCode === cleanDigits;
            });
            user = matches.length === 1 ? matches[0] : null;
        }
        if (!user && !isEmail) {
            user = await this.prisma.user.findUnique({
                where: { email: rawIdentifier.toLowerCase() },
                include: {
                    staffProfiles: {
                        include: {
                            restaurant: {
                                select: { id: true, name: true, slug: true },
                            },
                        },
                    },
                },
            });
        }
        if (!user || user.isDeleted) {
            throw new common_1.UnauthorizedException('Invalid email, mobile number, or password / PIN');
        }
        const failKey = user.id;
        const failed = failedLogins.get(failKey);
        if (failed && failed.count >= FAILED_LIMIT && failed.until > Date.now()) {
            throw new common_1.HttpException('Too many wrong attempts. Please wait 15 minutes and try again.', common_1.HttpStatus.TOO_MANY_REQUESTS);
        }
        if (user.role === 'STAFF' && user.staffProfiles.length > 0) {
            const hasActiveProfile = user.staffProfiles.some((sp) => sp.isActive);
            if (!hasActiveProfile) {
                throw new common_1.ForbiddenException('Your staff account has been deactivated. Please contact your restaurant administrator.');
            }
        }
        const trimmedInput = (dto.password || '').trim();
        let isPasswordValid = false;
        if (user.passwordHash) {
            isPasswordValid = await bcrypt.compare(trimmedInput, user.passwordHash);
        }
        const pinAllowed = user.role === 'STAFF' && !user.isPlatformAdmin && /^\d{4,6}$/.test(trimmedInput);
        if (!isPasswordValid && pinAllowed && user.staffProfiles?.length > 0) {
            const ownsRestaurant = await this.prisma.restaurant.count({ where: { ownerId: user.id, isDeleted: false } });
            if (ownsRestaurant === 0) {
                for (const sp of user.staffProfiles) {
                    if (!sp.isActive || !sp.pinCode)
                        continue;
                    if (await (0, pin_util_1.checkPin)(trimmedInput, sp.pinCode)) {
                        isPasswordValid = true;
                        if (!(0, pin_util_1.isPinHash)(sp.pinCode)) {
                            await this.prisma.staffMember.update({
                                where: { id: sp.id },
                                data: { pinCode: await bcrypt.hash(trimmedInput, 10) },
                            });
                        }
                        break;
                    }
                }
            }
        }
        if (!isPasswordValid) {
            const now = Date.now();
            const prev = failedLogins.get(failKey);
            const count = prev && prev.until > now ? prev.count + 1 : 1;
            failedLogins.set(failKey, { count, until: now + FAILED_WINDOW_MS });
            if (failedLogins.size > 10_000) {
                for (const [k, v] of failedLogins)
                    if (v.until <= now)
                        failedLogins.delete(k);
            }
            throw new common_1.UnauthorizedException('Invalid email, mobile number, or password / PIN');
        }
        failedLogins.delete(failKey);
        const accessToken = this.generateToken(user.id, user.email, user.role, user.passwordHash);
        const sanitizedUser = toPublicUser(user);
        return {
            user: sanitizedUser,
            accessToken,
        };
    }
    static QR_LOGIN_TTL_MS = 2 * 60 * 1000;
    hashHandoff(token) {
        return (0, crypto_1.createHash)('sha256').update(token).digest('hex');
    }
    async createQrLogin(userId, ip) {
        const now = new Date();
        await this.prisma.loginHandoff.deleteMany({
            where: { OR: [{ expiresAt: { lt: new Date(now.getTime() - 60 * 60 * 1000) } }, { userId, usedAt: null }] },
        });
        const token = (0, crypto_1.randomBytes)(32).toString('base64url');
        const expiresAt = new Date(now.getTime() + AuthService_1.QR_LOGIN_TTL_MS);
        await this.prisma.loginHandoff.create({
            data: { userId, tokenHash: this.hashHandoff(token), expiresAt, createdIp: ip || null },
        });
        return { token, expiresAt };
    }
    async redeemQrLogin(token, ip) {
        const tokenHash = this.hashHandoff(token);
        const claimed = await this.prisma.loginHandoff.updateMany({
            where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
            data: { usedAt: new Date(), usedIp: ip || null },
        });
        if (claimed.count !== 1) {
            throw new common_1.UnauthorizedException('This QR code has expired or was already used. Create a new one and scan again.');
        }
        const handoff = await this.prisma.loginHandoff.findUnique({ where: { tokenHash } });
        const user = handoff
            ? await this.prisma.user.findUnique({
                where: { id: handoff.userId },
                include: {
                    staffProfiles: {
                        include: { restaurant: { select: { id: true, name: true, slug: true } } },
                    },
                },
            })
            : null;
        if (!user || user.isDeleted) {
            throw new common_1.UnauthorizedException('This account is no longer available.');
        }
        if (user.role === 'STAFF' && user.staffProfiles.length > 0 && !user.staffProfiles.some((sp) => sp.isActive)) {
            throw new common_1.ForbiddenException('Your staff account has been deactivated. Please contact your restaurant administrator.');
        }
        const sanitizedUser = toPublicUser(user);
        return { user: sanitizedUser, accessToken: this.generateToken(user.id, user.email, user.role, user.passwordHash) };
    }
    generateToken(userId, email, role, passwordHash) {
        const payload = passwordHash ? { sub: userId, email, role, pv: (0, password_version_1.passwordVersion)(passwordHash) } : { sub: userId, email, role };
        return this.jwtService.sign(payload);
    }
    async updateProfile(userId, dto) {
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
            throw new common_1.UnauthorizedException('User not found');
        }
        if (dto.email && dto.email.toLowerCase() !== user.email) {
            const emailTaken = await this.prisma.user.findUnique({
                where: { email: dto.email.toLowerCase() },
            });
            if (emailTaken && emailTaken.id !== userId) {
                throw new common_1.ConflictException('This email is already in use by another account');
            }
        }
        const updatedUser = await this.prisma.user.update({
            where: { id: userId },
            data: {
                ...(dto.name ? { name: dto.name.trim() } : {}),
                ...(dto.email ? { email: dto.email.toLowerCase().trim() } : {}),
                ...(dto.countryCode !== undefined ? { countryCode: dto.countryCode?.trim() || null } : {}),
                ...(dto.phone !== undefined ? { phone: dto.phone?.trim() || null } : {}),
            },
        });
        const sanitizedUser = toPublicUser(updatedUser);
        return sanitizedUser;
    }
    async changePassword(userId, currentPass, newPass) {
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
            throw new common_1.UnauthorizedException('User not found');
        }
        const isMatch = await bcrypt.compare(currentPass, user.passwordHash);
        if (!isMatch) {
            throw new common_1.BadRequestException('Current password does not match');
        }
        const newPasswordHash = await bcrypt.hash(newPass, 10);
        const updated = await this.prisma.user.update({
            where: { id: userId },
            data: { passwordHash: newPasswordHash },
        });
        this.sessions?.disconnectUser(userId);
        return {
            message: 'Password updated successfully',
            accessToken: this.generateToken(updated.id, updated.email, updated.role, updated.passwordHash),
        };
    }
    async getAdminStatus() {
        const count = await this.prisma.user.count({
            where: {
                role: 'SUPER_ADMIN',
                isDeleted: false,
            },
        });
        return {
            hasSuperAdmin: count > 0,
            totalSuperAdmins: count,
        };
    }
    async bootstrapSuperAdmin(dto) {
        const existingSuperAdminCount = await this.prisma.user.count({
            where: {
                role: 'SUPER_ADMIN',
                isDeleted: false,
            },
        });
        if (existingSuperAdminCount > 0) {
            const configuredSecret = (process.env.ADMIN_SETUP_SECRET || '').trim();
            const given = (dto.setupKey || '').trim();
            const valid = configuredSecret.length >= 16 &&
                given.length === configuredSecret.length &&
                (0, crypto_1.timingSafeEqual)(Buffer.from(given), Buffer.from(configuredSecret));
            if (!valid) {
                throw new common_1.ForbiddenException('Platform bootstrap is locked because a Super Admin account already exists. Provide a valid ADMIN_SETUP_SECRET key to create additional administrators.');
            }
        }
        const existingUser = await this.prisma.user.findUnique({
            where: { email: dto.email.toLowerCase().trim() },
        });
        if (existingUser) {
            throw new common_1.ConflictException('An account with this email address already exists');
        }
        const passwordHash = await bcrypt.hash(dto.password, 10);
        const user = await this.prisma.user.create({
            data: {
                email: dto.email.toLowerCase().trim(),
                passwordHash,
                name: dto.name.trim(),
                countryCode: dto.countryCode?.trim() || '+91',
                phone: dto.phone?.trim() || null,
                role: 'SUPER_ADMIN',
                isPlatformAdmin: true,
            },
        });
        const accessToken = this.generateToken(user.id, user.email, user.role, user.passwordHash);
        const sanitizedUser = toPublicUser(user);
        return {
            user: sanitizedUser,
            accessToken,
        };
    }
    async adminLogin(dto) {
        const user = await this.prisma.user.findUnique({
            where: { email: dto.email.toLowerCase().trim() },
        });
        if (!user || user.isDeleted) {
            throw new common_1.UnauthorizedException('Invalid email or password');
        }
        const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
        if (!isPasswordValid) {
            throw new common_1.UnauthorizedException('Invalid email or password');
        }
        if (user.role !== 'SUPER_ADMIN' && !user.isPlatformAdmin) {
            throw new common_1.ForbiddenException('Access denied. This portal is strictly restricted to Platform Super Administrators.');
        }
        const accessToken = this.generateToken(user.id, user.email, user.role, user.passwordHash);
        const sanitizedUser = toPublicUser(user);
        return {
            user: sanitizedUser,
            accessToken,
        };
    }
};
exports.AuthService = AuthService;
exports.AuthService = AuthService = AuthService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_2.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        jwt_1.JwtService,
        sessions_service_1.SessionsService])
], AuthService);
//# sourceMappingURL=auth.service.js.map