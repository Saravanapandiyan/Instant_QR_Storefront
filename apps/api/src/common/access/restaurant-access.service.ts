import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * One answer to "may this user touch this restaurant?", used by every owner-side request.
 *
 * - Super admins and the restaurant's owner may do everything.
 * - Active staff may do what their permissions allow, at the outlets they are assigned to.
 * - Everyone else is refused.
 *
 * Menu rule: a staff member with the Digital Menu page may do everything on the menu, but changes
 * to the shared dish list (add / edit / delete dishes and categories) need access to every outlet;
 * staff limited to some outlets only change those outlets' stock, price and visibility.
 */

export type AccessNeed =
  /** Any active member of the restaurant (owner or staff) */
  | 'member'
  /** Owner (or super admin) only */
  | 'owner'
  /** The Digital Menu page: view, stock, outlet prices */
  | 'menu'
  /** Changes to the shared dish list: needs the menu page and every outlet */
  | 'menu.catalog'
  | `${string}.${string}`;

export interface RestaurantAccess {
  restaurantId: string;
  ownerId: string;
  isOwner: boolean;
  isSuperAdmin: boolean;
  /** Staff permissions (null for owner / super admin) */
  permissions: Record<string, any> | null;
  /** 'ALL' or the outlet ids this user may work at */
  branches: 'ALL' | string[];
}

interface UserLike {
  id: string;
  role?: string | null;
  isPlatformAdmin?: boolean | null;
}

const isSuper = (user: UserLike) => user.role === 'SUPER_ADMIN' || Boolean(user.isPlatformAdmin);

/** Staff with the Digital Menu page (older profiles without page flags fall back to their menu flags) */
export function hasMenuPage(perms: Record<string, any> | null | undefined): boolean {
  if (!perms) return false;
  const pages = perms.pages;
  if (pages && typeof pages.menu === 'boolean') return pages.menu;
  const m = perms.menu || {};
  return Boolean(m.view && (m.create || m.edit || m.delete || m.toggleStock));
}

@Injectable()
export class RestaurantAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /** Who this user is for this restaurant. Throws 404 when the restaurant is gone, 403 when not a member. */
  async get(user: UserLike | string, restaurantId: string): Promise<RestaurantAccess> {
    const u = typeof user === 'string' ? await this.loadUser(user) : user;
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { id: true, ownerId: true, isDeleted: true },
    });
    if (!restaurant || restaurant.isDeleted) throw new NotFoundException('Restaurant not found');

    if (isSuper(u) || restaurant.ownerId === u.id) {
      return {
        restaurantId,
        ownerId: restaurant.ownerId,
        isOwner: restaurant.ownerId === u.id,
        isSuperAdmin: isSuper(u),
        permissions: null,
        branches: 'ALL',
      };
    }

    const staff = await this.prisma.staffMember.findUnique({
      where: { restaurantId_userId: { restaurantId, userId: u.id } },
      select: { isActive: true, permissions: true, assignedBranches: true },
    });
    if (!staff || !staff.isActive) throw new ForbiddenException('You do not have access to this restaurant');

    const list = Array.isArray(staff.assignedBranches) ? (staff.assignedBranches as string[]) : [];
    return {
      restaurantId,
      ownerId: restaurant.ownerId,
      isOwner: false,
      isSuperAdmin: false,
      permissions: (staff.permissions as Record<string, any>) || {},
      branches: list.length === 0 || list.includes('ALL') ? 'ALL' : list,
    };
  }

  /** True when the access allows `need` (and the outlet, when given) */
  allows(access: RestaurantAccess, need: AccessNeed, branchId?: string | null): boolean {
    const full = access.isOwner || access.isSuperAdmin;
    if (branchId && !this.allowsBranch(access, branchId)) return false;
    if (full) return true;
    if (need === 'owner') return false;
    if (need === 'member') return true;
    const perms = access.permissions || {};
    if (need === 'menu') return hasMenuPage(perms);
    if (need === 'menu.catalog') return hasMenuPage(perms) && access.branches === 'ALL';
    const [module, action] = need.split('.');
    if (module === 'menu') return hasMenuPage(perms); // menu page = every menu action
    return Boolean(perms?.[module]?.[action]);
  }

  allowsBranch(access: RestaurantAccess, branchId: string): boolean {
    return access.branches === 'ALL' || access.branches.includes(branchId);
  }

  /** Loads the access and throws 403 unless it allows `need` (at `branchId`, when given) */
  async assert(user: UserLike | string, restaurantId: string, need: AccessNeed, branchId?: string | null) {
    const access = await this.get(user, restaurantId);
    if (!this.allows(access, need, branchId)) {
      if (branchId && !this.allowsBranch(access, branchId)) {
        throw new ForbiddenException('You do not have access to this outlet');
      }
      if (need === 'menu.catalog' && hasMenuPage(access.permissions)) {
        throw new ForbiddenException('Only staff with access to every outlet can change the shared dish list');
      }
      throw new ForbiddenException('You do not have permission to do this');
    }
    return access;
  }

  /** Same as assert, starting from an outlet id. Returns the access plus the outlet's restaurant id. */
  async assertBranch(user: UserLike | string, branchId: string, need: AccessNeed) {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, restaurantId: true, isDeleted: true },
    });
    if (!branch || branch.isDeleted) throw new NotFoundException('Branch not found');
    const access = await this.assert(user, branch.restaurantId, need, branchId);
    return { access, restaurantId: branch.restaurantId };
  }

  private async loadUser(userId: string): Promise<UserLike> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, isPlatformAdmin: true, isDeleted: true },
    });
    if (!user || user.isDeleted) throw new ForbiddenException('You do not have access to this restaurant');
    return user;
  }
}
