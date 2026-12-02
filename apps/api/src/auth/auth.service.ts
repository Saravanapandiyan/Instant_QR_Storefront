import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { BootstrapSuperAdminDto } from './dto/bootstrap-super-admin.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  // 1. Register a new Restaurant Owner
  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });

    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    // Encrypt password using bcrypt (10 salt rounds)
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

    const accessToken = this.generateToken(user.id, user.email, user.role);

    const { passwordHash: _, ...sanitizedUser } = user;
    return {
      user: sanitizedUser,
      accessToken,
    };
  }

  // 2. Login an existing user (by email or registered mobile number)
  async login(dto: LoginDto) {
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

    // If not found by email or identifier looks like a phone number, search by phone
    if (!user && cleanDigits.length >= 7) {
      const candidates = await this.prisma.user.findMany({
        where: {
          phone: { not: null },
        },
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

      user =
        candidates.find((u) => {
          if (!u.phone) return false;
          const uDigits = u.phone.replace(/\D/g, '');
          return (
            uDigits === cleanDigits ||
            uDigits.endsWith(cleanDigits) ||
            cleanDigits.endsWith(uDigits)
          );
        }) || null;
    }

    // Fallback: try direct email match even if no '@' symbol was provided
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

    if (!user) {
      throw new UnauthorizedException('Invalid email, mobile number, or password / PIN');
    }

    // If staff user and all staff profiles are inactive, reject
    if (user.role === 'STAFF' && user.staffProfiles.length > 0) {
      const hasActiveProfile = user.staffProfiles.some((sp) => sp.isActive);
      if (!hasActiveProfile) {
        throw new ForbiddenException(
          'Your staff account has been deactivated. Please contact your restaurant administrator.',
        );
      }
    }

    // Compare raw password with stored hash OR 4-digit PIN for staff
    const trimmedInput = (dto.password || '').trim();
    let isPasswordValid = false;

    if (user.passwordHash) {
      isPasswordValid = await bcrypt.compare(trimmedInput, user.passwordHash);
    }

    // If password hash comparison failed, check if input matches any active staffProfile's pinCode
    if (!isPasswordValid && user.staffProfiles?.length > 0) {
      const matchingStaff = user.staffProfiles.find(
        (sp) => sp.isActive && sp.pinCode && sp.pinCode.trim() === trimmedInput,
      );
      if (matchingStaff) {
        isPasswordValid = true;
        // Keep user.passwordHash in sync so future standard bcrypt compares succeed
        const syncedHash = await bcrypt.hash(trimmedInput, 10);
        await this.prisma.user.update({
          where: { id: user.id },
          data: { passwordHash: syncedHash },
        });
      }
    }

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email, mobile number, or password / PIN');
    }

    const accessToken = this.generateToken(user.id, user.email, user.role);

    const { passwordHash: _, ...sanitizedUser } = user;
    return {
      user: sanitizedUser,
      accessToken,
    };
  }

  // ---------------------------------------------------------------- QR sign-in for another device

  /** A one-time code stays valid this long */
  static readonly QR_LOGIN_TTL_MS = 2 * 60 * 1000;

  private hashHandoff(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  /**
   * Creates a short-lived, single-use code for the signed-in user.
   * Only a hash is stored, so a database leak does not reveal usable codes.
   */
  async createQrLogin(userId: string, ip?: string) {
    const now = new Date();
    // Housekeeping, and only the newest code of a user stays valid
    await this.prisma.loginHandoff.deleteMany({
      where: { OR: [{ expiresAt: { lt: new Date(now.getTime() - 60 * 60 * 1000) } }, { userId, usedAt: null }] },
    });
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(now.getTime() + AuthService.QR_LOGIN_TTL_MS);
    await this.prisma.loginHandoff.create({
      data: { userId, tokenHash: this.hashHandoff(token), expiresAt, createdIp: ip || null },
    });
    return { token, expiresAt };
  }

  /** Exchanges a code for a normal session. The code can be used once. */
  async redeemQrLogin(token: string, ip?: string) {
    const tokenHash = this.hashHandoff(token);
    // One atomic update decides who gets to use the code
    const claimed = await this.prisma.loginHandoff.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date(), usedIp: ip || null },
    });
    if (claimed.count !== 1) {
      throw new UnauthorizedException('This QR code has expired or was already used. Create a new one and scan again.');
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
    if (!user || (user as any).isDeleted) {
      throw new UnauthorizedException('This account is no longer available.');
    }
    if (user.role === 'STAFF' && user.staffProfiles.length > 0 && !user.staffProfiles.some((sp) => sp.isActive)) {
      throw new ForbiddenException(
        'Your staff account has been deactivated. Please contact your restaurant administrator.',
      );
    }
    const { passwordHash: _, ...sanitizedUser } = user;
    return { user: sanitizedUser, accessToken: this.generateToken(user.id, user.email, user.role) };
  }

  // Helper: Sign JWT token
  generateToken(userId: string, email: string, role: string): string {
    const payload = { sub: userId, email, role };
    return this.jwtService.sign(payload);
  }

  // 3. Update logged-in user profile details (name, email, countryCode, phone)
  async updateProfile(userId: string, dto: { name?: string; email?: string; countryCode?: string; phone?: string }) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    if (dto.email && dto.email.toLowerCase() !== user.email) {
      const emailTaken = await this.prisma.user.findUnique({
        where: { email: dto.email.toLowerCase() },
      });
      if (emailTaken && emailTaken.id !== userId) {
        throw new ConflictException('This email is already in use by another account');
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

    const { passwordHash: _, ...sanitizedUser } = updatedUser;
    return sanitizedUser;
  }

  // 4. Change user password with current password verification
  async changePassword(userId: string, currentPass: string, newPass: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const isMatch = await bcrypt.compare(currentPass, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Current password does not match');
    }

    const newPasswordHash = await bcrypt.hash(newPass, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newPasswordHash },
    });

    return { message: 'Password updated successfully' };
  }

  // 5. Get platform Super Admin status (public check for bootstrap availability)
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

  // 6. Bootstrap Initial Super Admin (or create with setup key if already initialized)
  async bootstrapSuperAdmin(dto: BootstrapSuperAdminDto) {
    const existingSuperAdminCount = await this.prisma.user.count({
      where: {
        role: 'SUPER_ADMIN',
        isDeleted: false,
      },
    });

    // If Super Admin already exists, enforce secret setupKey check
    if (existingSuperAdminCount > 0) {
      const configuredSecret = process.env.ADMIN_SETUP_SECRET || 'instant-qr-admin-secret-2026';
      if (!dto.setupKey || dto.setupKey !== configuredSecret) {
        throw new ForbiddenException(
          'Platform bootstrap is locked because a Super Admin account already exists. Provide a valid ADMIN_SETUP_SECRET key to create additional administrators.',
        );
      }
    }

    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
    });

    if (existingUser) {
      throw new ConflictException('An account with this email address already exists');
    }

    // Encrypt password using bcrypt (10 rounds)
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

    const accessToken = this.generateToken(user.id, user.email, user.role);
    const { passwordHash: _, ...sanitizedUser } = user;

    return {
      user: sanitizedUser,
      accessToken,
    };
  }

  // 7. Dedicated Super Admin Login (strictly rejects non-super-admins)
  async adminLogin(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
    });

    if (!user || user.isDeleted) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    // Check that user is a Super Admin
    if (user.role !== 'SUPER_ADMIN' && !user.isPlatformAdmin) {
      throw new ForbiddenException(
        'Access denied. This portal is strictly restricted to Platform Super Administrators.',
      );
    }

    const accessToken = this.generateToken(user.id, user.email, user.role);
    const { passwordHash: _, ...sanitizedUser } = user;

    return {
      user: sanitizedUser,
      accessToken,
    };
  }
}
