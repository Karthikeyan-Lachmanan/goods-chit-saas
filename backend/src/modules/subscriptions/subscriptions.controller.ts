import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ClientIp, CurrentAuth, CustomerAccess, RequirePermissions } from '../../common/decorators/access.decorators';
import type { AuthContext } from '../../common/types/request-context';
import { ApplySubscriptionDto, CreateSubscriptionDto, DeliverSubscriptionDto, ListSubscriptionsQuery, SubscriptionReasonDto } from './dto/subscription.dto';
import { SubscriptionsService } from './subscriptions.service';

/** Staff subscription management (spec 18.7). */
@ApiTags('subscriptions')
@ApiBearerAuth()
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private readonly subs: SubscriptionsService) {}

  @RequirePermissions('subscription.view')
  @Get()
  list(@CurrentAuth() auth: AuthContext, @Query() q: ListSubscriptionsQuery) {
    return this.subs.list(auth.tenantId!, q);
  }

  @RequirePermissions('subscription.view')
  @Get('stats')
  stats(@CurrentAuth() auth: AuthContext) {
    return this.subs.stats(auth.tenantId!);
  }

  /** Staff enrollment: active immediately (staff act on the business's behalf). */
  @RequirePermissions('subscription.create')
  @Post()
  create(@CurrentAuth() auth: AuthContext, @Body() dto: CreateSubscriptionDto, @ClientIp() ip: string | null) {
    return this.subs.create(auth.tenantId!, {
      customerId: dto.customerId,
      planId: dto.planId,
      startDate: dto.startDate,
      idempotencyKey: dto.idempotencyKey,
      source: 'STAFF',
      actorId: auth.userId,
      termsAccepted: false,
      ip,
    });
  }

  @RequirePermissions('subscription.view')
  @Get(':id')
  get(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.subs.get(auth.tenantId!, id);
  }

  @RequirePermissions('subscription.view')
  @Get(':id/installments')
  async installments(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return (await this.subs.get(auth.tenantId!, id)).installments;
  }

  @RequirePermissions('subscription.approve')
  @Post(':id/approve')
  @HttpCode(200)
  approve(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @ClientIp() ip: string | null) {
    return this.subs.approve(auth, id, ip);
  }

  @RequirePermissions('subscription.approve')
  @Post(':id/reject')
  @HttpCode(200)
  reject(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SubscriptionReasonDto, @ClientIp() ip: string | null) {
    return this.subs.reject(auth, id, dto.reason, ip);
  }

  @RequirePermissions('subscription.amend')
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SubscriptionReasonDto, @ClientIp() ip: string | null) {
    return this.subs.cancel(auth, id, dto.reason, ip);
  }

  @RequirePermissions('subscription.amend')
  @Post(':id/close-early')
  @HttpCode(200)
  closeEarly(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SubscriptionReasonDto, @ClientIp() ip: string | null) {
    return this.subs.closeEarly(auth, id, dto.reason, ip);
  }

  @RequirePermissions('subscription.amend')
  @Post(':id/reopen')
  @HttpCode(200)
  reopen(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SubscriptionReasonDto, @ClientIp() ip: string | null) {
    return this.subs.reopen(auth, id, dto.reason, ip);
  }

  @RequirePermissions('fulfilment.manage')
  @Post(':id/deliver')
  @HttpCode(200)
  deliver(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DeliverSubscriptionDto, @ClientIp() ip: string | null) {
    return this.subs.deliver(auth, id, dto.note || null, ip);
  }

  @RequirePermissions('fulfilment.manage')
  @Post(':id/undeliver')
  @HttpCode(200)
  undeliver(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SubscriptionReasonDto, @ClientIp() ip: string | null) {
    return this.subs.undeliver(auth, id, dto.reason, ip);
  }
}

/** Subscription history on the customer record (spec 18.5). */
@ApiTags('customers')
@ApiBearerAuth()
@Controller('customers')
export class CustomerSubscriptionHistoryController {
  constructor(private readonly subs: SubscriptionsService) {}

  @RequirePermissions('customer.view', 'subscription.view')
  @Get(':id/subscriptions')
  list(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.subs.list(auth.tenantId!, { pageSize: 100, customerId: id });
  }
}

/** The signed-in customer's subscriptions (customer portal / join page). */
@ApiTags('customer portal')
@ApiBearerAuth()
@Controller()
export class CustomerSubscriptionsController {
  constructor(private readonly subs: SubscriptionsService) {}

  /** Applying requires a verified email when the business requires verification. */
  @CustomerAccess({ requireVerifiedEmail: true })
  @Post(['customer/subscriptions', 'public/subscriptions/apply'])
  apply(@CurrentAuth() auth: AuthContext, @Body() dto: ApplySubscriptionDto, @ClientIp() ip: string | null) {
    return this.subs.create(auth.tenantId!, {
      customerId: auth.customerId!,
      planId: dto.planId,
      idempotencyKey: dto.idempotencyKey,
      source: 'CUSTOMER_PORTAL',
      actorId: auth.customerId!,
      termsAccepted: dto.acceptTerms,
      ip,
    });
  }

  @CustomerAccess()
  @Get('customer/subscriptions')
  list(@CurrentAuth() auth: AuthContext) {
    return this.subs.list(auth.tenantId!, { pageSize: 100 }, auth.customerId!);
  }

  @CustomerAccess()
  @Get('customer/subscriptions/:id')
  get(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.subs.get(auth.tenantId!, id, auth.customerId!);
  }

  @CustomerAccess()
  @Post('customer/subscriptions/:id/withdraw')
  @HttpCode(200)
  withdraw(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @ClientIp() ip: string | null) {
    return this.subs.withdraw(auth.tenantId!, auth.customerId!, id, ip);
  }
}
