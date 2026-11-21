import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ClientIp, CurrentTenant, TenantPublic } from '../../common/decorators/access.decorators';
import type { ResolvedTenant } from '../../common/types/request-context';
import { MemberLookupDto, QuickJoinDto } from './dto/membership.dto';
import { MembershipService } from './membership.service';

/** Account-free customer endpoints on the business's own host: quick sign-up and "my chit" lookup. */
@ApiTags('membership (public)')
@Controller('public')
export class MembershipController {
  constructor(private readonly membership: MembershipService) {}

  /** Details + plan in one step: creates the customer and their plan application, returns the member ID. */
  @TenantPublic()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('quick-join')
  quickJoin(@CurrentTenant() tenant: ResolvedTenant, @Body() dto: QuickJoinDto, @ClientIp() ip: string | null) {
    return this.membership.quickJoin(tenant, dto, ip);
  }

  /** Member ID + mobile number -> the member's plan and payments. POST so the number stays out of URLs and logs. */
  @TenantPublic()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('member-lookup')
  @HttpCode(200)
  lookup(@CurrentTenant() tenant: ResolvedTenant, @Body() dto: MemberLookupDto) {
    return this.membership.lookup(tenant.id, dto);
  }
}
