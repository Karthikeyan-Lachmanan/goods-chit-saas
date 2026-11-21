import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ClientIp, CurrentAuth, CustomerAccess, RequirePermissions } from '../../common/decorators/access.decorators';
import type { AuthContext } from '../../common/types/request-context';
import { PrismaService } from '../../database/prisma.service';
import { CUSTOMER_SELECT, CustomersService } from './customers.service';
import {
  CreateCustomerDto,
  ListCustomersQuery,
  RejectCustomerDto,
  SetCustomerStatusDto,
  UpdateCustomerDto,
  UpdateOwnProfileDto,
} from './dto/customer.dto';

/** Staff customer management (spec 18.5). */
@ApiTags('customers')
@ApiBearerAuth()
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @RequirePermissions('customer.view')
  @Get()
  list(@CurrentAuth() auth: AuthContext, @Query() q: ListCustomersQuery) {
    return this.customers.list(auth.tenantId!, q, { withPlans: auth.isSuperAdmin || auth.permissions.has('subscription.view') });
  }

  @RequirePermissions('customer.view')
  @Get('stats')
  stats(@CurrentAuth() auth: AuthContext) {
    return this.customers.stats(auth.tenantId!);
  }

  @RequirePermissions('customer.create')
  @Post()
  create(@CurrentAuth() auth: AuthContext, @Body() dto: CreateCustomerDto, @ClientIp() ip: string | null) {
    return this.customers.create(auth, dto, ip);
  }

  @RequirePermissions('customer.view')
  @Get(':id')
  get(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.get(auth.tenantId!, id);
  }

  @RequirePermissions('customer.update')
  @Patch(':id')
  update(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCustomerDto, @ClientIp() ip: string | null) {
    return this.customers.update(auth, id, dto, ip);
  }

  @RequirePermissions('customer.update')
  @Patch(':id/status')
  setStatus(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetCustomerStatusDto, @ClientIp() ip: string | null) {
    return this.customers.setStatus(auth, id, dto, ip);
  }

  @RequirePermissions('customer.approve')
  @Post(':id/approve')
  @HttpCode(200)
  approve(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @ClientIp() ip: string | null) {
    return this.customers.approve(auth, id, ip);
  }

  @RequirePermissions('customer.approve')
  @Post(':id/reject')
  @HttpCode(200)
  reject(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectCustomerDto, @ClientIp() ip: string | null) {
    return this.customers.reject(auth, id, dto.reason, ip);
  }
}

/** The signed-in customer's own profile (customer portal). */
@ApiTags('customer portal')
@ApiBearerAuth()
@Controller('customer/profile')
export class CustomerProfileController {
  constructor(
    private readonly customers: CustomersService,
    private readonly prisma: PrismaService,
  ) {}

  @CustomerAccess()
  @Get()
  get(@CurrentAuth() auth: AuthContext) {
    return this.prisma.withTenant(auth.tenantId!, (tx) => tx.customer.findUniqueOrThrow({ where: { id: auth.customerId! }, select: CUSTOMER_SELECT }));
  }

  @CustomerAccess()
  @Patch()
  update(@CurrentAuth() auth: AuthContext, @Body() dto: UpdateOwnProfileDto, @ClientIp() ip: string | null) {
    return this.customers.updateOwnProfile(auth.tenantId!, auth.customerId!, dto, ip);
  }
}
