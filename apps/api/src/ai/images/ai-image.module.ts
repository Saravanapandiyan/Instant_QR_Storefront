import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { StorageModule } from '../../common/storage/storage.module';
import { OrdersModule } from '../../orders/orders.module';
import { AiImageAdminService } from './admin.service';
import { AiImageConfigService } from './ai-image-config.service';
import { AiImageJobService } from './ai-image-job.service';
import { GeminiBatchClient } from './gemini-batch.client';
import { ImageCreditsService } from './image-credits.service';
import { ImageSearchService } from './image-search.service';
import { DishVisualsService } from './dish-visuals.service';
import { ProviderRegistry } from './providers/registry';
import { ImageRouterService } from './router.service';
import { AiImageWorkerService } from './worker.service';

@Module({
  imports: [PrismaModule, StorageModule, OrdersModule],
  providers: [
    GeminiBatchClient,
    ProviderRegistry,
    AiImageConfigService,
    ImageCreditsService,
    ImageRouterService,
    AiImageWorkerService,
    AiImageJobService,
    AiImageAdminService,
    ImageSearchService,
    DishVisualsService,
  ],
  exports: [AiImageJobService, AiImageAdminService, ImageSearchService],
})
export class AiImageModule {}
