import {
  Controller,
  Get,
  Patch,
  Post,
  Delete,
  Body,
  Param,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiConsumes } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { AdminSettingsService } from './admin-settings.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../auth/guards/super-admin.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard';
import { AiImageAdminService } from '../ai/images/admin.service';
import { UPLOAD_LIMITS } from '../common/storage/upload-limits';

@ApiTags('admin-settings')
@Controller()
export class AdminSettingsController {
  constructor(
    private readonly settingsService: AdminSettingsService,
    private readonly aiImages: AiImageAdminService,
  ) {}

  // AI dish photo providers
  @Get('admin/settings/ai-images')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Super Admin: AI photo settings, provider health, usage and recent jobs. Secrets are masked.' })
  getAiImageSettings() {
    return this.aiImages.overview();
  }

  @Patch('admin/settings/ai-images')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Super Admin: Update general settings, priority, provider limits and credentials' })
  updateAiImageSettings(@Body() dto: any, @CurrentUser() user: any) {
    return this.aiImages.update(dto, user?.id || 'admin');
  }

  @Get('admin/settings/ai-images/usage')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Super Admin: This month\'s usage and estimated cost per provider' })
  getAiImageUsage() {
    return this.aiImages.usage();
  }

  @Post('admin/settings/ai-images/providers/:id/test')
  @UseGuards(JwtAuthGuard, SuperAdminGuard, RateLimitGuard)
  @RateLimit({ limit: 10, windowMs: 60_000 })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Super Admin: Validate the saved credentials of a provider' })
  testAiImageProvider(@Param('id') id: string) {
    return this.aiImages.test(id);
  }

  @Post('admin/settings/ai-images/providers/:id/reset')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Super Admin: Close the circuit breaker of a provider' })
  resetAiImageProvider(@Param('id') id: string) {
    return this.aiImages.reset(id);
  }

  @Post('admin/settings/ai-images/providers/:id/samples')
  @UseGuards(JwtAuthGuard, SuperAdminGuard, RateLimitGuard)
  @RateLimit({ limit: 3, windowMs: 60_000 })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Super Admin: Generate five sample dishes with one provider (billed by the provider)' })
  sampleAiImageProvider(@Param('id') id: string) {
    return this.aiImages.samples(id);
  }

  // 1. PUBLIC ENDPOINT: Global Site Branding & Attribution
  // Consumed by Customer Storefront and Owner Portal
  @Get('platform/branding')
  @ApiOperation({ summary: 'Public: Get global platform branding, title, logos, and footer settings' })
  getPublicBranding() {
    return this.settingsService.getPublicBranding();
  }

  // 2. ADMIN ENDPOINTS: Site Branding & White-Label Configuration
  @Get('admin/settings/branding')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Super Admin: Get full branding and footer configuration' })
  getBranding() {
    return this.settingsService.getBranding();
  }

  @Patch('admin/settings/branding')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Super Admin: Update site title, logos, and footer attribution' })
  updateBranding(@Body() dto: Record<string, any>, @CurrentUser() user: any) {
    return this.settingsService.updateBranding(dto, user?.id || 'admin');
  }

  @Post('admin/settings/upload-logo')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @UseInterceptors(FileInterceptor('file', { limits: UPLOAD_LIMITS }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Super Admin: Upload branding logo or favicon image' })
  uploadLogo(@UploadedFile() file: Express.Multer.File) {
    return this.settingsService.uploadLogo(file);
  }

  @Post('admin/settings/app-icon/:app')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @UseInterceptors(FileInterceptor('file', { limits: UPLOAD_LIMITS }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Super Admin: Home-screen icon for the restaurant app (owner) or the customer storefront (customer)' })
  uploadAppIcon(
    @Param('app') app: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('background') background: string | undefined,
    @CurrentUser() user: any,
  ) {
    return this.settingsService.uploadAppIcon(app, file, background, user?.id || 'admin');
  }

  @Delete('admin/settings/app-icon/:app')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Super Admin: Go back to the built-in InstaDine home-screen icon' })
  resetAppIcon(@Param('app') app: string, @CurrentUser() user: any) {
    return this.settingsService.resetAppIcon(app, user?.id || 'admin');
  }

  // 3. ADMIN ENDPOINTS: Global Stripe Payment Gateway Settings
  @Get('admin/settings/stripe')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Super Admin: Get Stripe gateway keys (masked) and mode' })
  getStripeConfig() {
    return this.settingsService.getStripeConfig();
  }

  @Patch('admin/settings/stripe')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Super Admin: Update Stripe publishable/secret keys and mode' })
  updateStripeConfig(@Body() dto: any, @CurrentUser() user: any) {
    return this.settingsService.updateStripeConfig(dto, user?.id || 'admin');
  }

  @Post('admin/settings/stripe/test-connection')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Super Admin: Verify Stripe API connection using configured secret key' })
  testStripeConnection() {
    return this.settingsService.testStripeConnection();
  }

  // 4. ADMIN ENDPOINTS: Global Credit & Grace Buffer Configuration
  @Get('admin/settings/credits')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Super Admin: Get global credit & grace buffer settings' })
  getCreditConfig() {
    return this.settingsService.getCreditConfig();
  }

  @Patch('admin/settings/credits')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Super Admin: Enable or disable emergency grace credits' })
  updateCreditConfig(@Body() dto: any, @CurrentUser() user: any) {
    return this.settingsService.updateCreditConfig(dto, user?.id || 'admin');
  }
}
