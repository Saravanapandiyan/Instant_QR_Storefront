import { Body, Controller, Headers, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard';
import { PushService } from './push.service';

class PushTokenDto {
  @IsString()
  @MaxLength(4096)
  token!: string;
}

class WatchOrderDto extends PushTokenDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  link?: string;
}

@ApiTags('push')
@Controller('push')
export class PushController {
  constructor(private readonly push: PushService) {}

  @Post('devices')
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ limit: 20, windowMs: 60_000 })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get new-order notifications on this browser' })
  register(@CurrentUser() user: any, @Body() dto: PushTokenDto, @Headers('user-agent') userAgent?: string) {
    return this.push.registerStaffDevice(user.id, dto.token, userAgent);
  }

  // Works without a login: a shared tablet must stop getting alerts after its session ran out.
  // The device's own FCM token identifies the row, so the result is the same signed in or not.
  @Post('devices/remove')
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 20, windowMs: 60_000 })
  @ApiOperation({ summary: 'Stop notifications on this browser' })
  remove(@Body() dto: PushTokenDto) {
    return this.push.removeDeviceByToken(dto.token);
  }

  // Customers are not signed in; knowing the order id is what lets them follow it (as with order tracking)
  @Post('orders/:orderId/watch')
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 10, windowMs: 60_000 })
  @ApiOperation({ summary: 'Get a notification when this order is ready' })
  watch(@Param('orderId') orderId: string, @Body() dto: WatchOrderDto) {
    return this.push.watchOrder(orderId, dto.token, dto.link);
  }
}
