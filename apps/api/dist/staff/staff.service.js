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
Object.defineProperty(exports, "__esModule", { value: true });
exports.StaffService = void 0;
const role_presets_1 = require("./role-presets");
const common_1 = require("@nestjs/common");
const bcrypt = __importStar(require("bcrypt"));
const prisma_service_1 = require("../prisma/prisma.service");
const sessions_service_1 = require("../common/sessions/sessions.service");
const restaurant_access_service_1 = require("../common/access/restaurant-access.service");
const pin_util_1 = require("./pin.util");
const USER_FIELDS = {
    id: true,
    name: true,
    email: true,
    phone: true,
    countryCode: true,
    role: true,
};
function toPublicStaff(row) {
    const { pinCode, ...rest } = row;
    return { ...rest, hasPin: Boolean(pinCode) };
}
function withinOwn(wanted, own) {
    for (const [module, actions] of Object.entries(wanted || {})) {
        if (!actions || typeof actions !== 'object')
            continue;
        for (const [action, on] of Object.entries(actions)) {
            if (on === true && own?.[module]?.[action] !== true)
                return false;
        }
    }
    return true;
}
let StaffService = class StaffService {
    prisma;
    access;
    sessions;
    constructor(prisma, access, sessions) {
        this.prisma = prisma;
        this.access = access;
        this.sessions = sessions;
    }
    userId(raw) {
        return typeof raw === 'object' && raw !== null ? raw.id : String(raw);
    }
    async isOwnersOwnStaffAccount(userId, ownerId) {
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: {
                role: true,
                isPlatformAdmin: true,
                isDeleted: true,
                staffProfiles: { select: { restaurant: { select: { ownerId: true } } } },
            },
        });
        if (!user || user.isDeleted)
            return false;
        if (user.role === 'SUPER_ADMIN' || user.isPlatformAdmin)
            return false;
        const owns = await this.prisma.restaurant.count({ where: { ownerId: userId } });
        if (owns > 0)
            return false;
        return user.staffProfiles.every((sp) => sp.restaurant.ownerId === ownerId);
    }
    checkManagerLimits(actor, actorId, targetUserId, permissions, branches) {
        if (actor.isOwner || actor.isSuperAdmin)
            return;
        if (targetUserId && targetUserId === actorId) {
            throw new common_1.ForbiddenException('Ask the restaurant owner to change your own access.');
        }
        if (permissions && !withinOwn(permissions, actor.permissions || {})) {
            throw new common_1.ForbiddenException('You can only give permissions you have yourself.');
        }
        if (branches && actor.branches !== 'ALL') {
            const wantsAll = branches.length === 0 || branches.includes('ALL');
            if (wantsAll || branches.some((b) => !actor.branches.includes(b))) {
                throw new common_1.ForbiddenException('You can only assign outlets you work at yourself.');
            }
        }
    }
    async checkBranches(restaurantId, branches) {
        if (!branches)
            return;
        const ids = branches.filter((b) => b !== 'ALL');
        if (!ids.length)
            return;
        const found = await this.prisma.branch.count({ where: { id: { in: ids }, restaurantId, isDeleted: false } });
        if (found !== new Set(ids).size)
            throw new common_1.BadRequestException('One of the chosen outlets does not belong to this restaurant');
    }
    async findByRestaurant(restaurantId, currentUserId) {
        await this.access.assert(this.userId(currentUserId), restaurantId, 'staff.view');
        const staffMembers = await this.prisma.staffMember.findMany({
            where: { restaurantId },
            include: { user: { select: USER_FIELDS } },
            orderBy: { createdAt: 'desc' },
        });
        return staffMembers.map(toPublicStaff);
    }
    async create(restaurantId, dto, currentUserId) {
        const actorId = this.userId(currentUserId);
        const actor = await this.access.assert(actorId, restaurantId, 'staff.manage');
        const permissions = dto.permissions ?? (0, role_presets_1.permissionsForRole)(dto.role);
        const branches = dto.assignedBranches?.length ? dto.assignedBranches : ['ALL'];
        this.checkManagerLimits(actor, actorId, null, permissions, branches);
        await this.checkBranches(restaurantId, branches);
        const email = dto.email.toLowerCase().trim();
        let user = await this.prisma.user.findUnique({ where: { email } });
        if (!user) {
            const password = (dto.password || '').trim();
            if (password.length < 8) {
                throw new common_1.BadRequestException('Set a password of at least 8 characters for the new staff member');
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
        }
        else {
            const existing = await this.prisma.staffMember.findUnique({
                where: { restaurantId_userId: { restaurantId, userId: user.id } },
            });
            if (existing) {
                throw new common_1.ConflictException('This user is already a team member for this restaurant');
            }
            if (!(await this.isOwnersOwnStaffAccount(user.id, actor.ownerId))) {
                throw new common_1.ConflictException('This email already belongs to another InstaDine account. Use a different email for this staff member.');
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
                pinCode: pin ? await (0, pin_util_1.hashPin)(pin) : null,
                isActive: true,
            },
            include: { user: { select: USER_FIELDS } },
        });
        return toPublicStaff(staffMember);
    }
    async update(id, dto, currentUserId) {
        const staff = await this.prisma.staffMember.findUnique({ where: { id } });
        if (!staff) {
            throw new common_1.NotFoundException('Staff member not found');
        }
        const actorId = this.userId(currentUserId);
        const actor = await this.access.assert(actorId, staff.restaurantId, 'staff.manage');
        const nextPermissions = dto.permissions ?? (dto.role ? (0, role_presets_1.permissionsForRole)(dto.role) : undefined);
        this.checkManagerLimits(actor, actorId, staff.userId, nextPermissions, dto.assignedBranches);
        await this.checkBranches(staff.restaurantId, dto.assignedBranches);
        const newPassword = typeof dto.password === 'string' ? dto.password.trim() : '';
        const changesLogin = Boolean(dto.email) || newPassword.length > 0;
        if (changesLogin && !(await this.isOwnersOwnStaffAccount(staff.userId, actor.ownerId))) {
            throw new common_1.ForbiddenException('This person also uses InstaDine elsewhere, so only they can change their email or password.');
        }
        if (dto.name || dto.phone !== undefined || dto.countryCode !== undefined || changesLogin) {
            const userUpdateData = {};
            if (dto.name)
                userUpdateData.name = dto.name.trim();
            if (dto.phone !== undefined)
                userUpdateData.phone = dto.phone ? dto.phone.trim() : null;
            if (dto.countryCode !== undefined)
                userUpdateData.countryCode = dto.countryCode ? dto.countryCode.trim() : null;
            if (dto.email) {
                const emailLower = dto.email.trim().toLowerCase();
                const existing = await this.prisma.user.findUnique({ where: { email: emailLower } });
                if (existing && existing.id !== staff.userId) {
                    throw new common_1.ConflictException('This email is already in use by another account.');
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
                ...(dto.clearPin ? { pinCode: null } : pin ? { pinCode: await (0, pin_util_1.hashPin)(pin) } : {}),
            },
            include: { user: { select: USER_FIELDS } },
        });
        const accessChanged = Boolean(newPassword) ||
            dto.isActive === false ||
            Boolean(dto.assignedBranches) ||
            Boolean(nextPermissions) ||
            Boolean(dto.role);
        if (accessChanged)
            this.sessions?.disconnectUser(staff.userId);
        return toPublicStaff(updated);
    }
    async toggleActive(id, currentUserId) {
        const staff = await this.prisma.staffMember.findUnique({ where: { id } });
        if (!staff) {
            throw new common_1.NotFoundException('Staff member not found');
        }
        const actorId = this.userId(currentUserId);
        const actor = await this.access.assert(actorId, staff.restaurantId, 'staff.manage');
        this.checkManagerLimits(actor, actorId, staff.userId);
        const updated = await this.prisma.staffMember.update({
            where: { id },
            data: { isActive: !staff.isActive },
            include: { user: { select: USER_FIELDS } },
        });
        if (!updated.isActive)
            this.sessions?.disconnectUser(staff.userId);
        return toPublicStaff(updated);
    }
    async remove(id, currentUserId) {
        const staff = await this.prisma.staffMember.findUnique({ where: { id } });
        if (!staff) {
            throw new common_1.NotFoundException('Staff member not found');
        }
        const actorId = this.userId(currentUserId);
        const actor = await this.access.assert(actorId, staff.restaurantId, 'staff.manage');
        this.checkManagerLimits(actor, actorId, staff.userId);
        await this.prisma.staffMember.delete({ where: { id } });
        this.sessions?.disconnectUser(staff.userId);
        return { message: 'Staff member removed successfully' };
    }
};
exports.StaffService = StaffService;
exports.StaffService = StaffService = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        restaurant_access_service_1.RestaurantAccessService,
        sessions_service_1.SessionsService])
], StaffService);
//# sourceMappingURL=staff.service.js.map