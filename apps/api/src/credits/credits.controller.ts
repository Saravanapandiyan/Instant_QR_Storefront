import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  UseGuards,
  Request,
  Headers,
  HttpCode,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiExcludeEndpoint } from '@nestjs/swagger';
import { CreditsService } from './credits.service';
import { CreateCheckoutDto, PurchasePackDto, VerifySessionDto } from './dto/purchase-pack.dto';
import { AdjustCreditsDto } from './dto/adjust-credits.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SuperAdminGuard } from '../auth/guards/super-admin.guard';

@ApiTags('credits')
@Controller('credits')
export class CreditsController {
  constructor(private readonly creditsService: CreditsService) {}

  @Get('balance/:restaurantId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get live credit balance and grace buffer metrics for restaurant' })
  getBalance(@Param('restaurantId') restaurantId: string, @Request() req: any) {
    return this.creditsService.getBalance(restaurantId, req.user.id);
  }

  @Get('ledger/:restaurantId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get append-only transactional credit ledger history' })
  getLedger(
    @Param('restaurantId') restaurantId: string,
    @Query('limit') limit?: number,
    @Query('page') page?: number,
    @Request() req?: any,
  ) {
    return this.creditsService.getLedger(
      restaurantId,
      req.user.id,
      limit ? Number(limit) : 50,
      page ? Number(page) : 1,
    );
  }

  @Post('checkout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create Stripe Checkout Session for pack purchase' })
  createCheckout(@Body() dto: CreateCheckoutDto, @Request() req: any) {
    const returnUrl = this.creditsService.resolveReturnUrl(dto.returnUrl, req.headers?.origin);
    return this.creditsService.createStripeCheckoutSession(dto, req.user.id, returnUrl);
  }

  @Post('verify-session')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify completed Stripe checkout session and credit restaurant' })
  verifySession(@Body() dto: VerifySessionDto, @Request() req: any) {
    return this.creditsService.verifyAndFulfillStripeSession(dto.sessionId, req.user.id);
  }

  @Post('purchase')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Purchase a credit pack (creates a Stripe Checkout Session)' })
  purchasePack(@Body() dto: PurchasePackDto, @Request() req: any) {
    const returnUrl = this.creditsService.resolveReturnUrl(dto.returnUrl, req.headers?.origin);
    return this.creditsService.purchasePack(dto, req.user.id, returnUrl);
  }

  /** Stripe calls this (no login): verified with the webhook signing secret from the admin Stripe settings */
  @Post('stripe/webhook')
  @HttpCode(200)
  @ApiExcludeEndpoint()
  stripeWebhook(@Request() req: any, @Headers('stripe-signature') signature?: string) {
    const raw: Buffer | undefined = req.rawBody;
    if (!raw || !signature) throw new BadRequestException('Invalid webhook request');
    return this.creditsService.handleStripeWebhook(raw, signature);
  }

  @Post('adjust')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Super Admin: Manually adjust restaurant credits' })
  adjustCredits(@Body() dto: AdjustCreditsDto, @Request() req: any) {
    return this.creditsService.adjustCredits(dto, req.user.id);
  }
}
