import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBearerAuth,
  ApiConsumes,
} from '@nestjs/swagger';
import { BranchesService } from './branches.service';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { BulkCreateTablesDto, CreateTableDto, QrTokensDto, UpdateTableDto } from './dto/table.dto';

@ApiTags('branches')
@Controller('branches')
export class BranchesController {
  constructor(private readonly branchesService: BranchesService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new branch under a restaurant (Owner only)' })
  @ApiResponse({ status: 201, description: 'Branch created successfully.' })
  create(
    @CurrentUser() user: any,
    @Body() createDto: CreateBranchDto,
  ) {
    return this.branchesService.create(createDto, user.id);
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get all branches owned by the current user across all restaurants' })
  findMine(@CurrentUser() user: any) {
    return this.branchesService.findMine(user.id);
  }

  @Get('restaurant/:restaurantId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get all branches belonging to a specific restaurant' })
  @ApiParam({ name: 'restaurantId' })
  findByRestaurant(@Param('restaurantId') restaurantId: string, @CurrentUser() user: any) {
    return this.branchesService.findByRestaurant(restaurantId, user.id);
  }

  @Get('resolve-qr')
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 60, windowMs: 60_000 })
  @ApiOperation({ summary: 'Decrypt an encrypted QR storefront token into branchSlug, tableNumber, and session token' })
  resolveQrToken(@Query('token') token: string) {
    return this.branchesService.resolveQrToken(token);
  }

  @Post('qr-tokens')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Generate encrypted AES-256-GCM QR tokens for a branch and its tables (Owner only)' })
  generateQrTokens(
    @Body() body: QrTokensDto,
    @CurrentUser() user: any,
  ) {
    return this.branchesService.generateQrTokens(body.branchSlug, body.tableNumbers, user.id);
  }

  @Get('slug/:slug')
  @ApiOperation({ summary: 'Public storefront lookup by QR code slug (e.g. /r/:slug)' })
  @ApiParam({ name: 'slug' })
  findBySlug(@Param('slug') slug: string) {
    return this.branchesService.findBySlug(slug);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get a branch by ID' })
  @ApiParam({ name: 'id' })
  findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.branchesService.findOneFor(id, user.id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update a branch (Owner only)' })
  @ApiParam({ name: 'id' })
  update(
    @Param('id') id: string,
    @Body() updateDto: UpdateBranchDto,
    @CurrentUser() user: any,
  ) {
    return this.branchesService.update(id, updateDto, user.id);
  }

  @Post(':id/logo')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @UseInterceptors(FileInterceptor('logo', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload or replace the branch logo (field "logo")' })
  @ApiParam({ name: 'id' })
  uploadLogo(@Param('id') id: string, @UploadedFile() file: Express.Multer.File, @CurrentUser() user: any) {
    return this.branchesService.setLogo(id, user.id, file);
  }

  @Delete(':id/logo')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Remove the branch logo' })
  @ApiParam({ name: 'id' })
  removeLogo(@Param('id') id: string, @CurrentUser() user: any) {
    return this.branchesService.setLogo(id, user.id);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a branch (Owner only)' })
  @ApiParam({ name: 'id' })
  remove(@Param('id') id: string, @CurrentUser() user: any) {
    return this.branchesService.remove(id, user.id);
  }

  // Table Management Endpoints
  @Get(':branchId/tables')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get all tables and active open orders for a branch' })
  getTables(@Param('branchId') branchId: string, @CurrentUser() user: any) {
    return this.branchesService.getBranchTables(branchId, user.id);
  }

  @Post(':branchId/tables')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new table for a branch' })
  createTable(
    @Param('branchId') branchId: string,
    @Body() body: CreateTableDto,
    @CurrentUser() user: any,
  ) {
    return this.branchesService.createTable(branchId, body, user.id);
  }

  @Post(':branchId/tables/bulk')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Bulk generate tables for a branch' })
  bulkCreateTables(
    @Param('branchId') branchId: string,
    @Body() body: BulkCreateTablesDto,
    @CurrentUser() user: any,
  ) {
    return this.branchesService.bulkCreateTables(branchId, body, user.id);
  }

  @Patch(':branchId/tables/:tableId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update table properties (number, section, capacity)' })
  updateTable(
    @Param('branchId') branchId: string,
    @Param('tableId') tableId: string,
    @Body() body: UpdateTableDto,
    @CurrentUser() user: any,
  ) {
    return this.branchesService.updateTable(branchId, tableId, body, user.id);
  }

  @Delete(':branchId/tables/:tableId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Deactivate / delete a table' })
  deleteTable(@Param('branchId') branchId: string, @Param('tableId') tableId: string, @CurrentUser() user: any) {
    return this.branchesService.deleteTable(branchId, tableId, user.id);
  }
}
