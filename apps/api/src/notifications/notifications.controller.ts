import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { NotificationsService } from './notifications.service';

class MarkSeenDto {
  @IsString()
  @MaxLength(100)
  restaurantId!: string;
}

@ApiTags('notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Notifications for the bell in the owner portal' })
  list(@CurrentUser() user: any, @Query('restaurantId') restaurantId: string, @Query('limit') limit?: string) {
    return this.notifications.list(user.id, String(restaurantId || ''), Number(limit) || 30);
  }

  @Post('seen')
  @ApiOperation({ summary: 'Mark everything in the bell as read' })
  markSeen(@CurrentUser() user: any, @Body() dto: MarkSeenDto) {
    return this.notifications.markSeen(user.id, dto.restaurantId);
  }
}
