import { Global, Module } from '@nestjs/common';
import { RestaurantAccessService } from './restaurant-access.service';

@Global()
@Module({
  providers: [RestaurantAccessService],
  exports: [RestaurantAccessService],
})
export class AccessModule {}
