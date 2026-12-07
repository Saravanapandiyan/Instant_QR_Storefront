import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiConsumes } from '@nestjs/swagger';
import { AiService } from './ai.service';
import {
  QuickSetupDto,
  GenerateDescriptionDto,
  SearchDishImageDto,
  TranslateMenuDto,
  UpdateTranslationDto,
  BulkImportMenuDto,
  QueueImagesDto,
  RetryImagesDto,
} from './dto/ai.dto';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard';
import { SuperAdminGuard } from '../auth/guards/super-admin.guard';
import { AiImageJobService } from './images/ai-image-job.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@ApiTags('AI & Quick Setup')
@Controller('ai')
export class AiController {
  constructor(
    private readonly aiService: AiService,
    private readonly imageJobs: AiImageJobService,
  ) {}

  @Post('menu-import')
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ limit: 10, windowMs: 60_000 })
  @ApiBearerAuth()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 30 * 1024 * 1024 }, // Up to 30MB for high-res camera photos
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Extract categories, dishes, prices, descriptions, and images from menu photo/PDF' })
  @ApiResponse({ status: 200, description: 'Menu parsed and enriched successfully' })
  async parseMenu(
    @UploadedFile() file?: Express.Multer.File,
    @Body('imageBase64') imageBase64?: string,
    @Body('mimeType') mimeType?: string,
  ) {
    if (file) {
      return this.aiService.parseMenuImage(file.buffer, file.mimetype);
    }

    if (imageBase64) {
      const buffer = Buffer.from(imageBase64.replace(/^data:image\/\w+;base64,/, ''), 'base64');
      return this.aiService.parseMenuImage(buffer, mimeType || 'image/jpeg');
    }

    throw new BadRequestException('Please provide a menu image file or imageBase64 data');
  }

  @Post('generate-description')
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ limit: 30, windowMs: 60_000 })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Generate a 1-sentence mouth-watering food description via Gemini AI' })
  async generateDescription(@Body() dto: GenerateDescriptionDto) {
    const description = await this.aiService.generateDishDescription(
      dto.dishName,
      dto.categoryName,
    );
    return { success: true, description };
  }

  @Post('dish-image')
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ limit: 60, windowMs: 60_000 })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Find verified stock photo candidates for a dish' })
  async findImage(@Body() dto: SearchDishImageDto) {
    const result = await this.aiService.findDishImage(dto.dishName, dto.categoryName, dto.refresh);
    return { success: true, ...result };
  }

  @Post('dish-image/upload')
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ limit: 60, windowMs: 60_000 })
  @ApiBearerAuth()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a photo for a dish that is not saved yet' })
  async uploadImage(@UploadedFile() file?: Express.Multer.File) {
    return { success: true, imageUrl: await this.aiService.uploadDishImage(file) };
  }

  // ==========================================
  // Background AI dish photos
  // ==========================================
  @Get('image-options')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Whether AI photos are available, with limits and cost' })
  imageOptions(@CurrentUser() user: any, @Query('restaurantId') restaurantId?: string) {
    return this.imageJobs.getOptions(user.id, restaurantId);
  }

  @Get('image-jobs')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Recent AI photo jobs for one or all of your restaurants' })
  imageJobList(@CurrentUser() user: any, @Query('restaurantId') restaurantId?: string) {
    return this.imageJobs.list(user.id, restaurantId);
  }

  @Post('image-jobs')
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ limit: 10, windowMs: 60_000 })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Queue AI photos for existing dishes' })
  queueImages(@CurrentUser() user: any, @Body() dto: QueueImagesDto) {
    return this.imageJobs.queue(user.id, dto.restaurantId, dto.productIds, dto.idempotencyKey);
  }

  @Post('image-jobs/retry')
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ limit: 10, windowMs: 60_000 })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Queue failed AI photos again' })
  retryImages(@CurrentUser() user: any, @Body() dto: RetryImagesDto) {
    return this.imageJobs.retry(user.id, dto.restaurantId);
  }

  @Post('image-jobs/:id/cancel')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cancel the unfinished photos of a request and refund them' })
  cancelImageJob(@CurrentUser() user: any, @Param('id') id: string) {
    return this.imageJobs.cancel(user.id, id);
  }

  @Post('image-jobs/seen')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mark finished AI photo jobs as read' })
  markImageJobsSeen(@CurrentUser() user: any) {
    return this.imageJobs.markSeen(user.id);
  }

  @Post('quick-setup')
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ limit: 5, windowMs: 60_000 })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Execute atomic 5-minute setup (Restaurant + 100 Credits + Branch + Categories + Dishes + Staff PIN)' })
  async quickSetup(@CurrentUser() user: any, @Body() dto: QuickSetupDto) {
    return this.aiService.executeQuickSetup(user.id, dto);
  }

  @Post('bulk-import-menu')
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ limit: 10, windowMs: 60_000 })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Bulk import dishes & categories into an existing restaurant concept' })
  async bulkImport(@CurrentUser() user: any, @Body() dto: BulkImportMenuDto) {
    return this.aiService.bulkImportMenu(user.id, dto.restaurantId, dto.categories);
  }

  // ==========================================
  // Multilingual Menu Translation Endpoints
  // ==========================================
  @Get('supported-languages')
  @ApiOperation({ summary: 'Get list of supported languages with regional metadata' })
  getSupportedLanguages() {
    return this.aiService.getSupportedLanguages();
  }

  @Post('languages')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Add a custom language to the platform' })
  async addLanguage(@Body() dto: { code: string; name: string; nativeName: string; flag?: string; direction?: string }) {
    return this.aiService.addCustomLanguage(dto);
  }

  @Delete('languages/:code')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete a custom language' })
  async deleteLanguage(@Param('code') code: string) {
    return this.aiService.deleteCustomLanguage(code);
  }

  @Post('translate-menu')
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ limit: 3, windowMs: 60_000 })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Translate all dishes and categories using Gemini AI into selected regional languages' })
  async translateMenu(@Body() dto: TranslateMenuDto, @CurrentUser() user: any) {
    if (!dto.restaurantId || !dto.targetLanguages || dto.targetLanguages.length === 0) {
      throw new BadRequestException('restaurantId and targetLanguages are required');
    }
    await this.aiService.assertTranslationAccess(user.id, { restaurantId: dto.restaurantId });
    return this.aiService.translateMenu(dto.restaurantId, dto.targetLanguages);
  }

  @Put('translation/product/:productId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Manually edit or override a dish translation' })
  async updateProductTranslation(
    @Param('productId') productId: string,
    @Body() dto: UpdateTranslationDto,
    @CurrentUser() user: any,
  ) {
    await this.aiService.assertTranslationAccess(user.id, { productId });
    return this.aiService.updateProductTranslation(
      productId,
      dto.langCode,
      dto.name,
      dto.description,
    );
  }

  @Put('translation/category/:categoryId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Manually edit or override a category translation' })
  async updateCategoryTranslation(
    @Param('categoryId') categoryId: string,
    @Body() dto: UpdateTranslationDto,
    @CurrentUser() user: any,
  ) {
    await this.aiService.assertTranslationAccess(user.id, { categoryId });
    return this.aiService.updateCategoryTranslation(
      categoryId,
      dto.langCode,
      dto.name,
      dto.description,
    );
  }
}
