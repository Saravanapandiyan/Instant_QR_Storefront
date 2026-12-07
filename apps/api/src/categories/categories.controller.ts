import {
    Controller,
    Get,
    Post,
    Body,
    Patch,
    Param,
    Delete,
    UseGuards,
    HttpCode,
    HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@ApiTags('Categories')
@Controller('categories')
export class CategoriesController {
    constructor(private readonly categoriesService: CategoriesService) { }

    // 1. POST /api/v1/categories (Protected)
    @Post()
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Create a new category for a restaurant branch' })
    @ApiResponse({ status: 201, description: 'Category created successfully' })
    create(@Body() createCategoryDto: CreateCategoryDto, @CurrentUser() user: any) {
        return this.categoriesService.create(createCategoryDto, user.id);
    }

    // 2. GET /api/v1/categories/restaurant/:restaurantId (members; customers use the storefront menu)
    @Get('restaurant/:restaurantId')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Get all active categories for a restaurant' })
    @ApiResponse({ status: 200, description: 'List of categories ordered by sortOrder' })
    findAllByRestaurant(@Param('restaurantId') restaurantId: string, @CurrentUser() user: any) {
        return this.categoriesService.findAllByRestaurant(restaurantId, user.id);
    }

    // 3. GET /api/v1/categories/:id (Protected)
    @Get(':id')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Get category details by ID' })
    @ApiResponse({ status: 200, description: 'Category found' })
    findOne(@Param('id') id: string, @CurrentUser() user: any) {
        return this.categoriesService.findOneFor(id, user.id);
    }

    // 4. PATCH /api/v1/categories/:id (Protected)
    @Patch(':id')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Update a category (name, description, isActive, sortOrder)' })
    @ApiResponse({ status: 200, description: 'Category updated successfully' })
    update(
        @Param('id') id: string,
        @Body() updateCategoryDto: UpdateCategoryDto,
        @CurrentUser() user: any,
    ) {
        return this.categoriesService.update(id, updateCategoryDto, user.id);
    }

    // 5. DELETE /api/v1/categories/:id (Protected - Soft delete with audit)
    @Delete(':id')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth()
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Soft delete a category' })
    @ApiResponse({ status: 200, description: 'Category soft-deleted successfully' })
    remove(@Param('id') id: string, @CurrentUser() user: any) {
        return this.categoriesService.remove(id, user.id);
    }
}
