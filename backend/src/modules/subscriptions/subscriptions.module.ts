import { Module } from '@nestjs/common';
import { GoodsPlansModule } from '../goods-plans/goods-plans.module';
import { CustomerSubscriptionHistoryController, CustomerSubscriptionsController, SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';
import { MembershipController } from './membership.controller';
import { MembershipService } from './membership.service';

@Module({
  imports: [GoodsPlansModule],
  controllers: [SubscriptionsController, CustomerSubscriptionsController, CustomerSubscriptionHistoryController, MembershipController],
  providers: [SubscriptionsService, MembershipService],
  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}
