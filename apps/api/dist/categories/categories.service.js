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
exports.CategoriesService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const restaurant_access_service_1 = require("../common/access/restaurant-access.service");
let CategoriesService = class CategoriesService {
    prisma;
    access;
    constructor(prisma, access) {
        this.prisma = prisma;
        this.access = access;
    }
    async create(createDto, userId) {
        await this.access.assert(userId, createDto.restaurantId, 'menu.catalog');
        const restaurant = await this.prisma.restaurant.findUnique({
            where: { id: createDto.restaurantId, isDeleted: false },
        });
        if (!restaurant) {
            throw new common_1.NotFoundException('Restaurant branch not found');
        }
        let sortOrder = createDto.sortOrder;
        if (sortOrder === undefined || sortOrder === null) {
            const highestCategory = await this.prisma.category.findFirst({
                where: { restaurantId: createDto.restaurantId, isDeleted: false },
                orderBy: { sortOrder: 'desc' },
                select: { sortOrder: true },
            });
            sortOrder = highestCategory ? highestCategory.sortOrder + 1 : 0;
        }
        return this.prisma.category.create({
            data: {
                restaurantId: createDto.restaurantId,
                name: createDto.name,
                description: createDto.description,
                sortOrder,
            },
        });
    }
    async findAllByRestaurant(restaurantId, userId) {
        await this.access.assert(userId, restaurantId, 'member');
        return this.prisma.category.findMany({
            where: { restaurantId, isDeleted: false },
            orderBy: { sortOrder: 'asc' },
            include: {
                _count: {
                    select: { products: { where: { isDeleted: false } } },
                },
            },
        });
    }
    async findOneFor(id, userId) {
        const category = await this.findOne(id);
        await this.access.assert(userId, category.restaurantId, 'member');
        return category;
    }
    async findOne(id) {
        const category = await this.prisma.category.findUnique({
            where: { id, isDeleted: false },
        });
        if (!category) {
            throw new common_1.NotFoundException('Category not found');
        }
        return category;
    }
    async update(id, updateDto, userId) {
        const category = await this.findOne(id);
        await this.access.assert(userId, category.restaurantId, 'menu.catalog');
        const { restaurantId: _ignored, ...data } = updateDto;
        return this.prisma.category.update({
            where: { id },
            data,
        });
    }
    async remove(id, userId) {
        const category = await this.findOne(id);
        await this.access.assert(userId, category.restaurantId, 'menu.catalog');
        return this.prisma.category.update({
            where: { id },
            data: {
                isDeleted: true,
                deletedAt: new Date(),
                deletedBy: userId,
            },
        });
    }
};
exports.CategoriesService = CategoriesService;
exports.CategoriesService = CategoriesService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        restaurant_access_service_1.RestaurantAccessService])
], CategoriesService);
//# sourceMappingURL=categories.service.js.map