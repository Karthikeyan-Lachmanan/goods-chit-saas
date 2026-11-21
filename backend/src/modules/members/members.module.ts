import { Module } from '@nestjs/common';
import { GoodsPlansModule } from '../goods-plans/goods-plans.module';
import { MembersController } from './members.controller';
import { MembersService } from './members.service';

@Module({
  imports: [GoodsPlansModule],
  controllers: [MembersController],
  providers: [MembersService],
})
export class MembersModule {}
