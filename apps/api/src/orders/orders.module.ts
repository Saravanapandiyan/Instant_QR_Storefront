import { Module } from '@nestjs/common';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { OrdersGateway } from './orders.gateway';
import { PrismaModule } from '../prisma/prisma.module';
import { PushModule } from '../push/push.module';
import { AuthModule } from '../auth/auth.module';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationsController } from '../notifications/notifications.controller';

@Module({
  imports: [PrismaModule, PushModule, AuthModule],
  // Bell notifications live here: they use the order gateway, and orders and AI photos create them
  controllers: [OrdersController, NotificationsController],
  providers: [OrdersService, OrdersGateway, NotificationsService],
  exports: [OrdersService, OrdersGateway, NotificationsService],
})
export class OrdersModule {}

