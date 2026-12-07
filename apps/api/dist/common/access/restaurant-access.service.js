"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RestaurantAccessService = void 0;
exports.hasMenuPage = hasMenuPage;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../prisma/prisma.service");
const isSuper = (user) => user.role === 'SUPER_ADMIN' || Boolean(user.isPlatformAdmin);
function hasMenuPage(perms) {
    if (!perms)
        return false;
    const pages = perms.pages;
    if (pages && typeof pages.menu === 'boolean')
        return pages.menu;
    const m = perms.menu || {};
    return Boolean(m.view && (m.create || m.edit || m.delete || m.toggleStock));
}
let RestaurantAccessService = class RestaurantAccessService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async get(user, restaurantId) {
        const u = typeof user === 'string' ? await this.loadUser(user) : user;
        const restaurant = await this.prisma.restaurant.findUnique({
            where: { id: restaurantId },
            select: { id: true, ownerId: true, isDeleted: true },
        });
        if (!restaurant || restaurant.isDeleted)
            throw new common_1.NotFoundException('Restaurant not found');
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
        if (!staff || !staff.isActive)
            throw new common_1.ForbiddenException('You do not have access to this restaurant');
        const list = Array.isArray(staff.assignedBranches) ? staff.assignedBranches : [];
        return {
            restaurantId,
            ownerId: restaurant.ownerId,
            isOwner: false,
            isSuperAdmin: false,
            permissions: staff.permissions || {},
            branches: list.length === 0 || list.includes('ALL') ? 'ALL' : list,
        };
    }
    allows(access, need, branchId) {
        const full = access.isOwner || access.isSuperAdmin;
        if (branchId && !this.allowsBranch(access, branchId))
            return false;
        if (full)
            return true;
        if (need === 'owner')
            return false;
        if (need === 'member')
            return true;
        const perms = access.permissions || {};
        if (need === 'menu')
            return hasMenuPage(perms);
        if (need === 'menu.catalog')
            return hasMenuPage(perms) && access.branches === 'ALL';
        const [module, action] = need.split('.');
        if (module === 'menu')
            return hasMenuPage(perms);
        return Boolean(perms?.[module]?.[action]);
    }
    allowsBranch(access, branchId) {
        return access.branches === 'ALL' || access.branches.includes(branchId);
    }
    async assert(user, restaurantId, need, branchId) {
        const access = await this.get(user, restaurantId);
        if (!this.allows(access, need, branchId)) {
            if (branchId && !this.allowsBranch(access, branchId)) {
                throw new common_1.ForbiddenException('You do not have access to this outlet');
            }
            if (need === 'menu.catalog' && hasMenuPage(access.permissions)) {
                throw new common_1.ForbiddenException('Only staff with access to every outlet can change the shared dish list');
            }
            throw new common_1.ForbiddenException('You do not have permission to do this');
        }
        return access;
    }
    async assertBranch(user, branchId, need) {
        const branch = await this.prisma.branch.findUnique({
            where: { id: branchId },
            select: { id: true, restaurantId: true, isDeleted: true },
        });
        if (!branch || branch.isDeleted)
            throw new common_1.NotFoundException('Branch not found');
        const access = await this.assert(user, branch.restaurantId, need, branchId);
        return { access, restaurantId: branch.restaurantId };
    }
    async loadUser(userId) {
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, role: true, isPlatformAdmin: true, isDeleted: true },
        });
        if (!user || user.isDeleted)
            throw new common_1.ForbiddenException('You do not have access to this restaurant');
        return user;
    }
};
exports.RestaurantAccessService = RestaurantAccessService;
exports.RestaurantAccessService = RestaurantAccessService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], RestaurantAccessService);
//# sourceMappingURL=restaurant-access.service.js.map