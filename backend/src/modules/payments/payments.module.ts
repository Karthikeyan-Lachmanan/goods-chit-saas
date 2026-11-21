import { Module } from '@nestjs/common';
import { GoodsPlansModule } from '../goods-plans/goods-plans.module';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';

@Module({
  imports: [GoodsPlansModule],
  controllers: [PaymentsController],
  providers: [PaymentsService],
})
export class PaymentsModule {}
