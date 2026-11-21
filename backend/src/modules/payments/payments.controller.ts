import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ClientIp, CurrentAuth, RequirePermissions } from '../../common/decorators/access.decorators';
import type { AuthContext } from '../../common/types/request-context';
import { CollectableQuery, ListPaymentsQuery, PaymentReasonDto, RecordPaymentDto } from './dto/payment.dto';
import { PaymentsService } from './payments.service';

/** Manual EMI payments: record, verify / reject, reverse (Phase 5). */
@ApiTags('payments')
@ApiBearerAuth()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @RequirePermissions('payment.view')
  @Get()
  list(@CurrentAuth() auth: AuthContext, @Query() q: ListPaymentsQuery) {
    return this.payments.list(auth.tenantId!, q);
  }

  @RequirePermissions('payment.view')
  @Get('summary')
  summary(@CurrentAuth() auth: AuthContext) {
    return this.payments.summary(auth.tenantId!);
  }

  /** Members on a running plan with the next EMI that can be paid. */
  @RequirePermissions('payment.record')
  @Get('collectable')
  collectable(@CurrentAuth() auth: AuthContext, @Query() q: CollectableQuery) {
    return this.payments.collectable(auth.tenantId!, q);
  }

  @RequirePermissions('payment.record')
  @Post()
  record(@CurrentAuth() auth: AuthContext, @Body() dto: RecordPaymentDto, @ClientIp() ip: string | null) {
    return this.payments.record(auth, dto, ip);
  }

  @RequirePermissions('payment.verify')
  @Post(':id/verify')
  @HttpCode(200)
  verify(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @ClientIp() ip: string | null) {
    return this.payments.verify(auth, id, ip);
  }

  @RequirePermissions('payment.reject')
  @Post(':id/reject')
  @HttpCode(200)
  reject(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PaymentReasonDto, @ClientIp() ip: string | null) {
    return this.payments.reject(auth, id, dto.reason, ip);
  }

  @RequirePermissions('payment.reverse')
  @Post(':id/reverse')
  @HttpCode(200)
  reverse(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PaymentReasonDto, @ClientIp() ip: string | null) {
    return this.payments.reverse(auth, id, dto.reason, ip);
  }
}
