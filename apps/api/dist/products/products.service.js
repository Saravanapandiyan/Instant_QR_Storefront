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
exports.ProductsService = void 0;
require("multer");
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const storage_service_1 = require("../common/storage/storage.service");
const client_1 = require("@prisma/client");
const dish_image_util_1 = require("../common/storage/dish-image.util");
const ai_image_job_service_1 = require("../ai/images/ai-image-job.service");
const image_search_service_1 = require("../ai/images/image-search.service");
const restaurant_access_service_1 = require("../common/access/restaurant-access.service");
let ProductsService = class ProductsService {
    prisma;
    storageService;
    imageJobs;
    imageSearch;
    access;
    constructor(prisma, storageService, imageJobs, imageSearch, access) {
        this.prisma = prisma;
        this.storageService = storageService;
        this.imageJobs = imageJobs;
        this.imageSearch = imageSearch;
        this.access = access;
    }
    async resolveImageUrl(imageUrl) {
        if (/^https?:\/\//.test(imageUrl)) {
            return this.storageService.persistDishImageUrl(imageUrl);
        }
        if (/^(\/uploads\/)?products\/[\w.-]+$/.test(imageUrl))
            return imageUrl;
        throw new common_1.BadRequestException('Image URL is not valid');
    }
    stockCredit(imageUrl, raw) {
        if (!raw || !imageUrl || !(0, dish_image_util_1.isStockPhotoUrl)(imageUrl))
            return null;
        try {
            const { source, name, link, downloadLocation } = JSON.parse(raw);
            if (typeof name !== 'string' || typeof link !== 'string')
                return null;
            const credit = {
                source: source === 'pexels' ? 'pexels' : 'unsplash',
                name,
                link,
                downloadLocation,
            };
            void this.imageSearch.trackDownload(credit);
            return credit;
        }
        catch {
            return null;
        }
    }
    async queueAiImage(userId, restaurantId, productId) {
        try {
            return await this.imageJobs.queue(userId, restaurantId, [productId]);
        }
        catch (err) {
            return {
                jobId: null,
                queued: 0,
                skipped: [],
                message: `Dish saved, but the AI photo was not queued: ${err.message}`,
            };
        }
    }
    async create(createDto, file, userId) {
        await this.access.assert(userId, createDto.restaurantId, 'menu.catalog');
        const restaurant = await this.prisma.restaurant.findUnique({
            where: { id: createDto.restaurantId, isDeleted: false },
        });
        if (!restaurant) {
            throw new common_1.NotFoundException('Restaurant not found');
        }
        const category = await this.prisma.category.findUnique({
            where: { id: createDto.categoryId, isDeleted: false },
        });
        if (!category || category.restaurantId !== createDto.restaurantId) {
            throw new common_1.BadRequestException('Category does not exist or does not belong to this restaurant');
        }
        let imageUrl;
        if (file) {
            imageUrl = await this.storageService.uploadFile(file, 'products');
        }
        else if (createDto.imageUrl) {
            imageUrl = await this.resolveImageUrl(createDto.imageUrl);
        }
        const credit = file ? null : this.stockCredit(imageUrl, createDto.imageCredit);
        const product = await this.prisma.product.create({
            data: {
                restaurantId: createDto.restaurantId,
                categoryId: createDto.categoryId,
                name: createDto.name,
                description: createDto.description,
                basePrice: createDto.basePrice,
                imageUrl,
                imageCredit: credit ? { ...credit } : undefined,
            },
            include: {
                category: { select: { id: true, name: true } },
            },
        });
        const branches = await this.prisma.branch.findMany({
            where: { restaurantId: createDto.restaurantId, isDeleted: false },
            select: { id: true },
        });
        if (branches.length > 0) {
            await this.prisma.branchProduct.createMany({
                data: branches.map((b) => ({
                    branchId: b.id,
                    productId: product.id,
                    isAvailable: true,
                    isEnabled: true,
                })),
                skipDuplicates: true,
            });
        }
        if (createDto.generateImage === 'true' && userId) {
            const aiImage = await this.queueAiImage(userId, product.restaurantId, product.id);
            return { ...product, aiImage };
        }
        return product;
    }
    async findAllByRestaurant(userId, restaurantId, query = {}) {
        await this.access.assert(userId, restaurantId, 'member');
        const { categoryId, search, page, limit } = query;
        const where = {
            restaurantId,
            isDeleted: false,
        };
        if (categoryId) {
            where.categoryId = categoryId;
        }
        if (search && search.trim() !== '') {
            where.OR = [
                { name: { contains: search, mode: 'insensitive' } },
                { description: { contains: search, mode: 'insensitive' } },
            ];
        }
        if (page && limit) {
            const pageNum = Number(page);
            const limitNum = Number(limit);
            const skip = (pageNum - 1) * limitNum;
            const [items, total] = await Promise.all([
                this.prisma.product.findMany({
                    where,
                    skip,
                    take: limitNum,
                    orderBy: { createdAt: 'desc' },
                    include: {
                        category: { select: { id: true, name: true } },
                        branchProducts: true,
                    },
                }),
                this.prisma.product.count({ where }),
            ]);
            return {
                data: items,
                meta: {
                    total,
                    page: pageNum,
                    limit: limitNum,
                    totalPages: Math.ceil(total / limitNum),
                },
            };
        }
        return this.prisma.product.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            include: {
                category: { select: { id: true, name: true } },
                branchProducts: true,
            },
        });
    }
    async findOneFor(userId, id) {
        const product = await this.findOne(id);
        await this.access.assert(userId, product.restaurantId, 'member');
        return product;
    }
    async findOne(id) {
        const product = await this.prisma.product.findUnique({
            where: { id, isDeleted: false },
            include: {
                category: { select: { id: true, name: true } },
                branchProducts: true,
            },
        });
        if (!product) {
            throw new common_1.NotFoundException('Product not found');
        }
        return product;
    }
    async update(id, updateDto, file, userId) {
        const product = await this.findOne(id);
        await this.access.assert(userId, product.restaurantId, 'menu.catalog');
        if (updateDto.categoryId && updateDto.categoryId !== product.categoryId) {
            const category = await this.prisma.category.findUnique({
                where: { id: updateDto.categoryId, isDeleted: false },
            });
            if (!category || category.restaurantId !== product.restaurantId) {
                throw new common_1.BadRequestException('New category does not belong to this restaurant');
            }
        }
        const { imageUrl: requested, imageCredit, generateImage, restaurantId: _ignored, ...fields } = updateDto;
        let imageUrl;
        if (file) {
            imageUrl = await this.storageService.uploadFile(file, 'products');
        }
        else if (requested === '') {
            imageUrl = null;
        }
        else if (requested !== undefined && requested !== product.imageUrl) {
            imageUrl = await this.resolveImageUrl(requested);
        }
        const credit = file ? null : this.stockCredit(imageUrl, imageCredit);
        const updated = await this.prisma.product.update({
            where: { id },
            data: {
                ...fields,
                ...(imageUrl !== undefined
                    ? { imageUrl, imageCredit: credit ? { ...credit } : client_1.Prisma.DbNull }
                    : {}),
            },
            include: {
                category: { select: { id: true, name: true } },
                branchProducts: true,
            },
        });
        if (imageUrl !== undefined && product.imageUrl && product.imageUrl !== imageUrl) {
            const stillUsed = await this.prisma.product.count({ where: { imageUrl: product.imageUrl } });
            if (stillUsed === 0)
                await this.storageService.deleteFile(product.imageUrl);
        }
        if (generateImage === 'true' && userId) {
            const aiImage = await this.queueAiImage(userId, updated.restaurantId, updated.id);
            return { ...updated, aiImage };
        }
        return updated;
    }
    async remove(id, userId) {
        const product = await this.findOne(id);
        await this.access.assert(userId, product.restaurantId, 'menu.catalog');
        return this.prisma.product.update({
            where: { id },
            data: {
                isDeleted: true,
                deletedAt: new Date(),
                deletedBy: userId,
            },
        });
    }
};
exports.ProductsService = ProductsService;
exports.ProductsService = ProductsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        storage_service_1.StorageService,
        ai_image_job_service_1.AiImageJobService,
        image_search_service_1.ImageSearchService,
        restaurant_access_service_1.RestaurantAccessService])
], ProductsService);
//# sourceMappingURL=products.service.js.map