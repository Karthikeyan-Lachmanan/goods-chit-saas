import { Module } from '@nestjs/common';
import { GoodsPlansController, PublicGoodsPlansController } from './goods-plans.controller';
import { GoodsPlansService } from './goods-plans.service';

@Module({
  controllers: [GoodsPlansController, PublicGoodsPlansController],
  providers: [GoodsPlansService],
  exports: [GoodsPlansService],
})
export class GoodsPlansModule {}
