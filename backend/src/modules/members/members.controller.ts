import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentAuth, RequirePermissions } from '../../common/decorators/access.decorators';
import type { AuthContext } from '../../common/types/request-context';
import { ListMembersQuery, MembersPeriodQuery } from './dto/members.dto';
import { MembersService } from './members.service';

/** The combined Customers view: each customer with their plan for a period. */
@ApiTags('members')
@ApiBearerAuth()
@Controller('members')
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @RequirePermissions('customer.view', 'subscription.view')
  @Get()
  list(@CurrentAuth() auth: AuthContext, @Query() q: ListMembersQuery) {
    return this.members.list(auth.tenantId!, q);
  }

  @RequirePermissions('customer.view', 'subscription.view')
  @Get('stats')
  stats(@CurrentAuth() auth: AuthContext, @Query() q: MembersPeriodQuery) {
    return this.members.stats(auth.tenantId!, q);
  }
}
