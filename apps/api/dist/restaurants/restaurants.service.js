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
exports.RestaurantsService = void 0;
require("multer");
const common_1 = require("@nestjs/common");
const restaurant_access_service_1 = require("../common/access/restaurant-access.service");
const prisma_service_1 = require("../prisma/prisma.service");
const storage_service_1 = require("../common/storage/storage.service");
const file_usage_1 = require("../common/storage/file-usage");
let RestaurantsService = class RestaurantsService {
    prisma;
    storageService;
    access;
    constructor(prisma, storageService, access) {
        this.prisma = prisma;
        this.storageService = storageService;
        this.access = access;
    }
    slugify(text) {
        return text
            .toLowerCase()
            .trim()
            .replace(/[^\w\s-]/g, '')
            .replace(/[\s_-]+/g, '-')
            .replace(/^-+|-+$/g, '');
    }
    async generateUniqueSlug(name) {
        const baseSlug = this.slugify(name) || 'restaurant';
        let slug = baseSlug;
        let counter = 1;
        while (await this.prisma.restaurant.findUnique({ where: { slug } })) {
            slug = `${baseSlug}-${counter}`;
            counter++;
        }
        return slug;
    }
    async create(createDto, ownerId, file) {
        let slug;
        if (createDto.slug) {
            slug = this.slugify(createDto.slug);
            const existing = await this.prisma.restaurant.findUnique({
                where: { slug },
            });
            if (existing) {
                throw new common_1.ConflictException(`Restaurant with slug "${slug}" already exists`);
            }
        }
        else {
            slug = await this.generateUniqueSlug(createDto.name);
        }
        (0, file_usage_1.assertClientLogoUrl)(createDto.logoUrl);
        let logoUrl = createDto.logoUrl;
        if (file) {
            logoUrl = await this.storageService.uploadFile(file, 'restaurants');
        }
        return this.prisma.restaurant.create({
            data: {
                name: createDto.name,
                slug,
                description: createDto.description,
                logoUrl,
                defaultCurrency: createDto.defaultCurrency || 'INR',
                paymentConfig: { serviceType: createDto.serviceType || 'DINE_IN' },
                ownerId,
            },
            include: {
                branches: true,
                _count: {
                    select: { branches: true, categories: true, products: true },
                },
            },
        });
    }
    async findMine(userId) {
        const ownedRestaurants = await this.prisma.restaurant.findMany({
            where: { ownerId: userId, isDeleted: false },
            include: {
                branches: {
                    where: { isDeleted: false },
                },
                _count: {
                    select: { branches: true, categories: true, products: true },
                },
            },
            orderBy: { createdAt: 'desc' },
        });
        const staffMemberships = await this.prisma.staffMember.findMany({
            where: { userId, isActive: true },
            include: {
                restaurant: {
                    include: {
                        branches: { where: { isDeleted: false } },
                        _count: {
                            select: { branches: true, categories: true, products: true },
                        },
                    },
                },
            },
        });
        const ownedIds = new Set(ownedRestaurants.map((r) => r.id));
        const staffRestaurants = staffMemberships
            .filter((sm) => !ownedIds.has(sm.restaurant.id) && !sm.restaurant.isDeleted)
            .map((sm) => {
            const assigned = Array.isArray(sm.assignedBranches)
                ? sm.assignedBranches
                : [];
            const isAllBranches = assigned.includes('ALL') || assigned.length === 0;
            const filteredBranches = isAllBranches
                ? sm.restaurant.branches
                : sm.restaurant.branches.filter((b) => assigned.includes(b.id));
            return {
                ...sm.restaurant,
                branches: filteredBranches,
                _staffRole: sm.role,
                _staffPermissions: sm.permissions,
                _assignedBranches: isAllBranches ? ['ALL'] : assigned,
            };
        });
        return [...ownedRestaurants, ...staffRestaurants];
    }
    async findOne(id) {
        const restaurant = await this.prisma.restaurant.findUnique({
            where: { id },
            include: {
                branches: { where: { isDeleted: false } },
                categories: { where: { isDeleted: false } },
                _count: {
                    select: { branches: true, categories: true, products: true },
                },
            },
        });
        if (!restaurant || restaurant.isDeleted) {
            throw new common_1.NotFoundException(`Restaurant with ID "${id}" not found`);
        }
        return restaurant;
    }
    async update(id, updateDto, ownerId, file) {
        const restaurant = await this.findOne(id);
        const access = await this.access.get(ownerId, id);
        const onlyLook = Object.keys(updateDto).every((k) => k === 'themeConfig') && !file;
        const canEdit = this.access.allows(access, 'restaurants.edit') ||
            (onlyLook && this.access.allows(access, 'branches.edit'));
        if (!access.isOwner && !access.isSuperAdmin && !canEdit) {
            throw new common_1.ForbiddenException('Only the restaurant owner can change these settings');
        }
        const { serviceType, ...fields } = updateDto;
        const dataToUpdate = { ...fields };
        if (serviceType) {
            dataToUpdate.paymentConfig = {
                ...(restaurant.paymentConfig || {}),
                serviceType,
            };
        }
        if (updateDto.slug) {
            const slug = this.slugify(updateDto.slug);
            const existing = await this.prisma.restaurant.findUnique({
                where: { slug },
            });
            if (existing && existing.id !== id) {
                throw new common_1.ConflictException(`Restaurant with slug "${slug}" is already in use`);
            }
            dataToUpdate.slug = slug;
        }
        (0, file_usage_1.assertClientLogoUrl)(updateDto.logoUrl, restaurant.logoUrl);
        if (file) {
            dataToUpdate.logoUrl = await this.storageService.uploadFile(file, 'restaurants');
        }
        const updated = await this.prisma.restaurant.update({
            where: { id },
            data: dataToUpdate,
            include: {
                branches: true,
                _count: {
                    select: { branches: true, categories: true, products: true },
                },
            },
        });
        if (restaurant.logoUrl && dataToUpdate.logoUrl !== undefined && dataToUpdate.logoUrl !== restaurant.logoUrl) {
            await (0, file_usage_1.deleteStoredFileIfUnused)(this.prisma, this.storageService, restaurant.logoUrl).catch(() => undefined);
        }
        return updated;
    }
    async remove(id, ownerId) {
        await this.findOne(id);
        await this.access.assert(ownerId, id, 'owner');
        const now = new Date();
        return this.prisma.$transaction(async (tx) => {
            await tx.branch.updateMany({
                where: { restaurantId: id, isDeleted: false },
                data: { isDeleted: true, deletedAt: now, deletedBy: ownerId },
            });
            return tx.restaurant.update({
                where: { id },
                data: { isDeleted: true, isActive: false, deletedAt: now, deletedBy: ownerId },
                select: { id: true, name: true, isDeleted: true },
            });
        });
    }
    async findOneFor(id, userId) {
        await this.access.assert(userId, id, 'member');
        return this.findOne(id);
    }
};
exports.RestaurantsService = RestaurantsService;
exports.RestaurantsService = RestaurantsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        storage_service_1.StorageService,
        restaurant_access_service_1.RestaurantAccessService])
], RestaurantsService);
//# sourceMappingURL=restaurants.service.js.map