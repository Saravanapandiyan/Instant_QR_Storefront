import { permissionsForRole } from './role-presets';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { SessionsService } from '../common/sessions/sessions.service';
import { RestaurantAccessService, type RestaurantAccess } from '../common/access/restaurant-access.service';
import { CreateStaffDto } from './dto/create-staff.dto';
import { UpdateStaffDto } from './dto/update-staff.dto';
import { hashPin } from './pin.util';

const USER_FIELDS = {
  id: true,
  name: true,
  email: true,
  phone: true,
  countryCode: true,
  role: true,
} as const;

/** Staff rows as the apps see them: never the PIN itself, only whether one is set */
function toPublicStaff<T extends { pinCode?: string | null }>(row: T) {
  const { pinCode, ...rest } = row;
  return { ...rest, hasPin: Boolean(pinCode) };
}

/** Every permission flag that is on in `wanted` must also be on in `own` */
function withinOwn(wanted: Record<string, any>, own: Record<string, any>): boolean {
  for (const [module, actions] of Object.entries(wanted || {})) {
    if (!actions || typeof actions !== 'object') continue;
    for (const [action, on] of Object.entries(actions)) {
      if (on === true && own?.[module]?.[action] !== true) return false;
    }
  }
  return true;
}

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: RestaurantAccessService,
    @Optional() private readonly sessions?: SessionsService,
  ) {}

  private userId(raw: any): string {
    return typeof raw === 'object' && raw !== null ? raw.id : String(raw);
  }

  /**
   * True when this login belongs only to this owner's team: not a platform admin, owns no
   * restaurant, and works only at restaurants of the same owner. Only then may the owner set its
   * password, email or PIN, or add it to another of their restaurants.
   */
  private async isOwnersOwnStaffAccount(userId: string, ownerId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        isPlatformAdmin: true,
        isDeleted: true,
        staffProfiles: { select: { restaurant: { select: { ownerId: true } } } },
      },
    });
    if (!user || user.isDeleted) return false;
    if (user.role === 'SUPER_ADMIN' || user.isPlatformAdmin) return false;
    const owns = await this.prisma.restaurant.count({ where: { ownerId: userId } });
    if (owns > 0) return false;
    return user.staffProfiles.every((sp) => sp.restaurant.ownerId === ownerId);
  }

  /**
   * Managers (staff with "manage staff") may not edit themselves, and may only give out
   * permissions and outlets they have themselves.
   */
  private checkManagerLimits(
    actor: RestaurantAccess,
    actorId: string,
    targetUserId: string | null,
    permissions?: Record<string, any>,
    branches?: string[],
  ) {
    if (actor.isOwner || actor.isSuperAdmin) return;
    if (targetUserId && targetUserId === actorId) {
      throw new ForbiddenException('Ask the restaurant owner to change your own access.');
    }
    if (permissions && !withinOwn(permissions, actor.permissions || {})) {
      throw new ForbiddenException('You can only give permissions you have yourself.');
    }
    if (branches && actor.branches !== 'ALL') {
      const wantsAll = branches.length === 0 || branches.includes('ALL');
      if (wantsAll || branches.some((b) => !(actor.branches as string[]).includes(b))) {
        throw new ForbiddenException('You can only assign outlets you work at yourself.');
      }
    }
  }

  /** Outlet ids must belong to this restaurant */
  private async checkBranches(restaurantId: string, branches?: string[]) {
    if (!branches) return;
    const ids = branches.filter((b) => b !== 'ALL');
    if (!ids.length) return;
    const found = await this.prisma.branch.count({ where: { id: { in: ids }, restaurantId, isDeleted: false } });
    if (found !== new Set(ids).size) throw new BadRequestException('One of the chosen outlets does not belong to this restaurant');
  }

  // 1. Get all staff members for a restaurant
  async findByRestaurant(restaurantId: string, currentUserId: string) {
    await this.access.assert(this.userId(currentUserId), restaurantId, 'staff.view');

    const staffMembers = await this.prisma.staffMember.findMany({
      where: { restaurantId },
      include: { user: { select: USER_FIELDS } },
      orderBy: { createdAt: 'desc' },
    });

    return staffMembers.map(toPublicStaff);
  }

  // 2. Create a new staff member
  async create(restaurantId: string, dto: CreateStaffDto, currentUserId: string) {
    const actorId = this.userId(currentUserId);
    const actor = await this.access.assert(actorId, restaurantId, 'staff.manage');

    const permissions = dto.permissions ?? permissionsForRole(dto.role);
    const branches = dto.assignedBranches?.length ? dto.assignedBranches : ['ALL'];
    this.checkManagerLimits(actor, actorId, null, permissions, branches);
    await this.checkBranches(restaurantId, branches);

    const email = dto.email.toLowerCase().trim();
    let user = await this.prisma.user.findUnique({ where: { email } });

    if (!user) {
      const password = (dto.password || '').trim();
      if (password.length < 8) {
        throw new BadRequestException('Set a password of at least 8 characters for the new staff member');
      }
      user = await this.prisma.user.create({
        data: {
          email,
          name: dto.name.trim(),
          passwordHash: await bcrypt.hash(password, 10),
          phone: dto.phone?.trim() || null,
          countryCode: dto.countryCode?.trim() || '+91',
          role: 'STAFF',
        },
      });
    } else {
      const existing = await this.prisma.staffMember.findUnique({
        where: { restaurantId_userId: { restaurantId, userId: user.id } },
      });
      if (existing) {
        throw new ConflictException('This user is already a team member for this restaurant');
      }

      // Someone else's InstaDine account can't be pulled into this team (or have its details changed)
      if (!(await this.isOwnersOwnStaffAccount(user.id, actor.ownerId))) {
        throw new ConflictException(
          'This email already belongs to another InstaDine account. Use a different email for this staff member.',
        );
      }

      if (dto.name || dto.phone) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: {
            ...(dto.name ? { name: dto.name.trim() } : {}),
            ...(dto.phone ? { phone: dto.phone.trim() } : {}),
            ...(dto.countryCode ? { countryCode: dto.countryCode.trim() } : {}),
          },
        });
      }
    }

    const pin = dto.pinCode?.trim();
    const staffMember = await this.prisma.staffMember.create({
      data: {
        restaurantId,
        userId: user.id,
        role: dto.role,
        assignedBranches: branches,
        permissions,
        pinCode: pin ? await hashPin(pin) : null,
        isActive: true,
      },
      include: { user: { select: USER_FIELDS } },
    });

    return toPublicStaff(staffMember);
  }

  // 3. Update an existing staff member
  async update(id: string, dto: UpdateStaffDto, currentUserId: string) {
    const staff = await this.prisma.staffMember.findUnique({ where: { id } });
    if (!staff) {
      throw new NotFoundException('Staff member not found');
    }

    const actorId = this.userId(currentUserId);
    const actor = await this.access.assert(actorId, staff.restaurantId, 'staff.manage');
    const nextPermissions = dto.permissions ?? (dto.role ? permissionsForRole(dto.role) : undefined);
    this.checkManagerLimits(actor, actorId, staff.userId, nextPermissions, dto.assignedBranches);
    await this.checkBranches(staff.restaurantId, dto.assignedBranches);

    const newPassword = typeof dto.password === 'string' ? dto.password.trim() : '';
    const changesLogin = Boolean(dto.email) || newPassword.length > 0;
    if (changesLogin && !(await this.isOwnersOwnStaffAccount(staff.userId, actor.ownerId))) {
      throw new ForbiddenException(
        'This person also uses InstaDine elsewhere, so only they can change their email or password.',
      );
    }

    if (dto.name || dto.phone !== undefined || dto.countryCode !== undefined || changesLogin) {
      const userUpdateData: Record<string, any> = {};
      if (dto.name) userUpdateData.name = dto.name.trim();
      if (dto.phone !== undefined) userUpdateData.phone = dto.phone ? dto.phone.trim() : null;
      if (dto.countryCode !== undefined) userUpdateData.countryCode = dto.countryCode ? dto.countryCode.trim() : null;
      if (dto.email) {
        const emailLower = dto.email.trim().toLowerCase();
        const existing = await this.prisma.user.findUnique({ where: { email: emailLower } });
        if (existing && existing.id !== staff.userId) {
          throw new ConflictException('This email is already in use by another account.');
        }
        userUpdateData.email = emailLower;
      }
      if (newPassword) {
        userUpdateData.passwordHash = await bcrypt.hash(newPassword, 10);
      }
      await this.prisma.user.update({ where: { id: staff.userId }, data: userUpdateData });
    }

    const pin = dto.pinCode?.trim();
    const updated = await this.prisma.staffMember.update({
      where: { id },
      data: {
        ...(dto.role ? { role: dto.role } : {}),
        ...(dto.assignedBranches ? { assignedBranches: dto.assignedBranches } : {}),
        ...(nextPermissions ? { permissions: nextPermissions } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.clearPin ? { pinCode: null } : pin ? { pinCode: await hashPin(pin) } : {}),
      },
      include: { user: { select: USER_FIELDS } },
    });

    // Access changed (password, switched off, outlets, rights): live order updates reconnect and are checked again
    const accessChanged =
      Boolean(newPassword) ||
      dto.isActive === false ||
      Boolean(dto.assignedBranches) ||
      Boolean(nextPermissions) ||
      Boolean(dto.role);
    if (accessChanged) this.sessions?.disconnectUser(staff.userId);

    return toPublicStaff(updated);
  }

  // 4. Toggle Active / Inactive
  async toggleActive(id: string, currentUserId: string) {
    const staff = await this.prisma.staffMember.findUnique({ where: { id } });
    if (!staff) {
      throw new NotFoundException('Staff member not found');
    }

    const actorId = this.userId(currentUserId);
    const actor = await this.access.assert(actorId, staff.restaurantId, 'staff.manage');
    this.checkManagerLimits(actor, actorId, staff.userId);

    const updated = await this.prisma.staffMember.update({
      where: { id },
      data: { isActive: !staff.isActive },
      include: { user: { select: USER_FIELDS } },
    });
    // Switched off: stop live orders now (the app reconnects and is refused this restaurant's rooms)
    if (!updated.isActive) this.sessions?.disconnectUser(staff.userId);
    return toPublicStaff(updated);
  }

  // 5. Delete staff member
  async remove(id: string, currentUserId: string) {
    const staff = await this.prisma.staffMember.findUnique({ where: { id } });
    if (!staff) {
      throw new NotFoundException('Staff member not found');
    }

    const actorId = this.userId(currentUserId);
    const actor = await this.access.assert(actorId, staff.restaurantId, 'staff.manage');
    this.checkManagerLimits(actor, actorId, staff.userId);

    await this.prisma.staffMember.delete({ where: { id } });
    this.sessions?.disconnectUser(staff.userId);

    return { message: 'Staff member removed successfully' };
  }
}
