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
exports.BranchesService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const file_usage_1 = require("../common/storage/file-usage");
const restaurant_access_service_1 = require("../common/access/restaurant-access.service");
const storage_service_1 = require("../common/storage/storage.service");
const qr_token_util_1 = require("../common/crypto/qr-token.util");
const PUBLIC_RESTAURANT_FIELDS = {
    id: true,
    name: true,
    slug: true,
    description: true,
    logoUrl: true,
    defaultCurrency: true,
    themeConfig: true,
    paymentConfig: true,
    isActive: true,
    isDeleted: true,
};
let BranchesService = class BranchesService {
    prisma;
    storage;
    access;
    constructor(prisma, storage, access) {
        this.prisma = prisma;
        this.storage = storage;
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
    async generateUniqueSlug(baseText) {
        const baseSlug = this.slugify(baseText) || 'branch';
        let slug = baseSlug;
        let counter = 1;
        while (await this.prisma.branch.findUnique({ where: { slug } })) {
            slug = `${baseSlug}-${counter}`;
            counter++;
        }
        return slug;
    }
    async create(createDto, ownerId) {
        const restaurant = await this.prisma.restaurant.findUnique({
            where: { id: createDto.restaurantId },
        });
        if (!restaurant) {
            throw new common_1.NotFoundException(`Restaurant with ID "${createDto.restaurantId}" not found`);
        }
        const access = await this.access.assert(ownerId, createDto.restaurantId, 'branches.create');
        if (access.branches !== 'ALL') {
            throw new common_1.ForbiddenException('Only staff with access to every outlet can add outlets');
        }
        let slug;
        if (createDto.slug) {
            slug = this.slugify(createDto.slug);
            const existing = await this.prisma.branch.findUnique({ where: { slug } });
            if (existing) {
                throw new common_1.ConflictException(`Branch with storefront slug "${slug}" already exists`);
            }
        }
        else {
            slug = await this.generateUniqueSlug(`${restaurant.slug}-${createDto.name}`);
        }
        if (createDto.latitude == null || createDto.longitude == null) {
            throw new common_1.BadRequestException('Branch location coordinates are required. Please select an address or use your current location.');
        }
        const branch = await this.prisma.branch.create({
            data: {
                restaurantId: createDto.restaurantId,
                name: createDto.name,
                slug,
                address: createDto.address.trim(),
                latitude: createDto.latitude,
                longitude: createDto.longitude,
                orderRadiusMeters: createDto.orderRadiusMeters ?? 100,
                geofenceEnabled: createDto.geofenceEnabled ?? true,
                phone: createDto.phone,
                countryCode: createDto.countryCode,
                currency: createDto.currency || restaurant.defaultCurrency || 'INR',
            },
            include: {
                restaurant: true,
            },
        });
        const existingProducts = await this.prisma.product.findMany({
            where: { restaurantId: createDto.restaurantId, isDeleted: false },
            select: { id: true },
        });
        if (existingProducts.length > 0) {
            await this.prisma.branchProduct.createMany({
                data: existingProducts.map((p) => ({
                    branchId: branch.id,
                    productId: p.id,
                    isAvailable: true,
                    isEnabled: true,
                })),
                skipDuplicates: true,
            });
        }
        return branch;
    }
    async findMine(userId) {
        const ownedBranches = await this.prisma.branch.findMany({
            where: {
                restaurant: {
                    ownerId: userId,
                    isDeleted: false,
                },
                isDeleted: false,
            },
            include: {
                restaurant: true,
            },
            orderBy: { createdAt: 'desc' },
        });
        const staffMemberships = await this.prisma.staffMember.findMany({
            where: { userId, isActive: true },
            include: {
                restaurant: {
                    include: {
                        branches: { where: { isDeleted: false }, include: { restaurant: true } },
                    },
                },
            },
        });
        const ownedIds = new Set(ownedBranches.map((b) => b.id));
        const staffBranches = [];
        for (const sm of staffMemberships) {
            if (sm.restaurant.isDeleted)
                continue;
            const assigned = Array.isArray(sm.assignedBranches)
                ? sm.assignedBranches
                : [];
            const isAll = assigned.includes('ALL') || assigned.length === 0;
            for (const b of sm.restaurant.branches) {
                if (!ownedIds.has(b.id)) {
                    if (isAll || assigned.includes(b.id)) {
                        staffBranches.push(b);
                        ownedIds.add(b.id);
                    }
                }
            }
        }
        return [...ownedBranches, ...staffBranches];
    }
    async findByRestaurant(restaurantId, userId) {
        const access = await this.access.assert(userId, restaurantId, 'member');
        return this.prisma.branch.findMany({
            where: {
                restaurantId,
                isDeleted: false,
                ...(access.branches === 'ALL' ? {} : { id: { in: access.branches } }),
            },
            include: {
                restaurant: true,
            },
            orderBy: { createdAt: 'asc' },
        });
    }
    async findBySlug(slug) {
        let branch = await this.prisma.branch.findUnique({
            where: { slug },
            include: {
                restaurant: { select: PUBLIC_RESTAURANT_FIELDS },
            },
        });
        if (!branch || branch.isDeleted) {
            const restaurant = await this.prisma.restaurant.findUnique({
                where: { slug },
                include: {
                    branches: {
                        where: { isActive: true, isDeleted: false },
                        include: { restaurant: { select: PUBLIC_RESTAURANT_FIELDS } },
                        take: 1,
                    },
                },
            });
            if (restaurant && restaurant.branches.length > 0) {
                branch = restaurant.branches[0];
            }
        }
        if (!branch || branch.isDeleted || branch.restaurant.isDeleted) {
            throw new common_1.NotFoundException(`Storefront "${slug}" not found`);
        }
        return {
            ...branch,
            storefrontToken: (0, qr_token_util_1.signStorefrontSession)(branch.slug),
        };
    }
    async resolveQrToken(token) {
        if (!token || !token.trim()) {
            throw new common_1.BadRequestException('QR token is required.');
        }
        const decoded = (0, qr_token_util_1.decryptQrToken)(token.trim());
        if (!decoded) {
            throw new common_1.BadRequestException('Invalid or tampered QR code.');
        }
        const branch = await this.findBySlug(decoded.s);
        return {
            branchSlug: branch.slug,
            tableNumber: decoded.t || null,
            storefrontToken: (0, qr_token_util_1.signStorefrontSession)(branch.slug, decoded.t),
        };
    }
    async generateQrTokens(branchSlug, tableNumbers, userId) {
        if (!branchSlug || !branchSlug.trim()) {
            throw new common_1.BadRequestException('branchSlug is required.');
        }
        const cleanSlug = branchSlug.trim();
        const branch = await this.prisma.branch.findUnique({ where: { slug: cleanSlug }, select: { id: true, isDeleted: true } });
        if (!branch || branch.isDeleted)
            throw new common_1.NotFoundException('Branch not found');
        await this.access.assertBranch(userId, branch.id, 'member');
        const baseToken = (0, qr_token_util_1.encryptQrToken)(cleanSlug);
        const tableTokens = {};
        if (Array.isArray(tableNumbers)) {
            for (const t of tableNumbers) {
                const key = String(t).trim();
                if (key) {
                    tableTokens[key] = (0, qr_token_util_1.encryptQrToken)(cleanSlug, key);
                }
            }
        }
        return {
            baseToken,
            tableTokens,
        };
    }
    async findOneFor(id, userId) {
        const branch = await this.findOne(id);
        await this.access.assert(userId, branch.restaurantId, 'member', branch.id);
        return branch;
    }
    async findOne(id) {
        const branch = await this.prisma.branch.findUnique({
            where: { id },
            include: {
                restaurant: true,
            },
        });
        if (!branch || branch.isDeleted) {
            throw new common_1.NotFoundException(`Branch with ID "${id}" not found`);
        }
        return branch;
    }
    async update(id, updateDto, ownerId) {
        const branch = await this.findOne(id);
        await this.access.assert(ownerId, branch.restaurantId, 'branches.edit', branch.id);
        const { restaurantId, ...restDto } = updateDto;
        const dataToUpdate = { ...restDto };
        if (updateDto.slug) {
            const slug = this.slugify(updateDto.slug);
            const existing = await this.prisma.branch.findUnique({ where: { slug } });
            if (existing && existing.id !== id) {
                throw new common_1.ConflictException(`Storefront slug "${slug}" is already in use`);
            }
            dataToUpdate.slug = slug;
        }
        return this.prisma.branch.update({
            where: { id },
            data: dataToUpdate,
            include: { restaurant: true },
        });
    }
    async setLogo(id, ownerId, file) {
        const branch = await this.findOne(id);
        await this.access.assert(ownerId, branch.restaurantId, 'branches.edit', branch.id);
        const logoUrl = file ? await this.storage.uploadFile(file, 'branches') : null;
        const updated = await this.prisma.branch.update({
            where: { id },
            data: { logoUrl },
            include: { restaurant: true },
        });
        if (branch.logoUrl && branch.logoUrl !== logoUrl) {
            await (0, file_usage_1.deleteStoredFileIfUnused)(this.prisma, this.storage, branch.logoUrl).catch(() => undefined);
        }
        return updated;
    }
    async remove(id, ownerId) {
        const branch = await this.findOne(id);
        await this.access.assert(ownerId, branch.restaurantId, 'branches.delete', branch.id);
        return this.prisma.branch.update({
            where: { id },
            data: { isDeleted: true, isActive: false, deletedAt: new Date(), deletedBy: ownerId },
        });
    }
    async getBranchTables(branchId, userId) {
        await this.access.assertBranch(userId, branchId, 'member');
        const branch = await this.prisma.branch.findUnique({
            where: { id: branchId },
            include: {
                tables: {
                    where: { isActive: true },
                    orderBy: [{ section: 'asc' }, { tableNumber: 'asc' }],
                },
            },
        });
        if (!branch) {
            throw new common_1.NotFoundException(`Branch with ID "${branchId}" not found`);
        }
        let tables = branch.tables;
        if (tables.length === 0) {
            const defaultTables = [
                { tableNumber: 'Table 1', section: 'Main Room', capacity: 2 },
                { tableNumber: 'Table 2', section: 'Main Room', capacity: 4 },
                { tableNumber: 'Table 3', section: 'Main Room', capacity: 4 },
                { tableNumber: 'Table 4', section: 'Main Room', capacity: 6 },
                { tableNumber: 'Table 5', section: 'Outdoor Patio', capacity: 4 },
                { tableNumber: 'Table 6', section: 'Outdoor Patio', capacity: 2 },
            ];
            await this.prisma.restaurantTable.createMany({
                data: defaultTables.map((t) => ({
                    branchId,
                    ...t,
                })),
                skipDuplicates: true,
            });
            tables = await this.prisma.restaurantTable.findMany({
                where: { branchId, isActive: true },
                orderBy: [{ section: 'asc' }, { tableNumber: 'asc' }],
            });
        }
        const openOrders = await this.prisma.order.findMany({
            where: {
                branchId,
                status: { in: ['PENDING', 'CONFIRMED', 'PREPARING', 'READY'] },
                tableNumber: { not: null },
            },
            include: {
                items: true,
            },
            orderBy: { createdAt: 'desc' },
        });
        return tables.map((t) => {
            const normTable = t.tableNumber.toLowerCase().replace(/[^a-z0-9]/g, '');
            const activeOrder = openOrders.find((o) => {
                if (!o.tableNumber)
                    return false;
                const normOrderTable = o.tableNumber.toLowerCase().replace(/[^a-z0-9]/g, '');
                return (normTable === normOrderTable ||
                    normTable.includes(normOrderTable) ||
                    normOrderTable.includes(normTable));
            });
            return {
                ...t,
                activeOrder: activeOrder
                    ? {
                        id: activeOrder.id,
                        orderNumber: activeOrder.orderNumber,
                        status: activeOrder.status,
                        totalAmount: Number(activeOrder.totalAmount),
                        customerName: activeOrder.customerName,
                        itemCount: activeOrder.items.reduce((sum, item) => sum + item.quantity, 0),
                        elapsedSeconds: Math.floor((Date.now() - new Date(activeOrder.createdAt).getTime()) / 1000),
                        createdAt: activeOrder.createdAt,
                    }
                    : null,
            };
        });
    }
    async createTable(branchId, data, userId) {
        await this.access.assertBranch(userId, branchId, 'branches.manageTables');
        const existing = await this.prisma.restaurantTable.findUnique({
            where: { branchId_tableNumber: { branchId, tableNumber: data.tableNumber.trim() } },
        });
        if (existing) {
            if (!existing.isActive) {
                return this.prisma.restaurantTable.update({
                    where: { id: existing.id },
                    data: {
                        isActive: true,
                        section: data.section?.trim() || existing.section,
                        capacity: data.capacity || existing.capacity,
                    },
                });
            }
            throw new common_1.ConflictException(`Table "${data.tableNumber}" already exists in this branch.`);
        }
        return this.prisma.restaurantTable.create({
            data: {
                branchId,
                tableNumber: data.tableNumber.trim(),
                section: data.section?.trim() || 'Main Room',
                capacity: data.capacity || 4,
            },
        });
    }
    async bulkCreateTables(branchId, data, userId) {
        await this.access.assertBranch(userId, branchId, 'branches.manageTables');
        const trimmedPrefix = data.prefix?.trim();
        const prefix = trimmedPrefix ? `${trimmedPrefix} ` : 'Table ';
        const section = data.section?.trim() || 'Main Room';
        const capacity = data.capacity || 4;
        const start = data.startNumber || 1;
        const count = Math.min(Math.max(data.count || 1, 1), 50);
        const created = [];
        for (let i = start; i < start + count; i++) {
            const tableNumber = `${prefix}${i}`;
            try {
                const item = await this.prisma.restaurantTable.upsert({
                    where: { branchId_tableNumber: { branchId, tableNumber } },
                    create: { branchId, tableNumber, section, capacity },
                    update: { isActive: true, section, capacity },
                });
                created.push(item);
            }
            catch (e) {
            }
        }
        return created;
    }
    async tableIn(branchId, tableId, userId) {
        await this.access.assertBranch(userId, branchId, 'branches.manageTables');
        const table = await this.prisma.restaurantTable.findUnique({ where: { id: tableId }, select: { branchId: true } });
        if (!table || table.branchId !== branchId)
            throw new common_1.NotFoundException('Table not found');
    }
    async updateTable(branchId, tableId, data, userId) {
        await this.tableIn(branchId, tableId, userId);
        return this.prisma.restaurantTable.update({
            where: { id: tableId },
            data: {
                ...(data.tableNumber ? { tableNumber: data.tableNumber.trim() } : {}),
                ...(data.section !== undefined ? { section: data.section.trim() || 'Main Room' } : {}),
                ...(data.capacity !== undefined ? { capacity: Number(data.capacity) || 4 } : {}),
                ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
            },
        });
    }
    async deleteTable(branchId, tableId, userId) {
        await this.tableIn(branchId, tableId, userId);
        return this.prisma.restaurantTable.update({
            where: { id: tableId },
            data: { isActive: false },
        });
    }
};
exports.BranchesService = BranchesService;
exports.BranchesService = BranchesService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        storage_service_1.StorageService,
        restaurant_access_service_1.RestaurantAccessService])
], BranchesService);
//# sourceMappingURL=branches.service.js.map