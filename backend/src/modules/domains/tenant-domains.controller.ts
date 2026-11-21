import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentAuth, RequirePermissions } from '../../common/decorators/access.decorators';
import type { AuthContext } from '../../common/types/request-context';
import { DomainService } from './domain.service';

/**
 * Read-only for tenants. Domain configuration (adding custom domains, DNS
 * verification, enabling, primary selection, certificates) is managed by the
 * Super Admin under /platform/tenants/:id/domains.
 */
@ApiTags('tenant domains')
@ApiBearerAuth()
@Controller('tenant/domains')
export class TenantDomainsController {
  constructor(private readonly domains: DomainService) {}

  @RequirePermissions('tenant.settings.view')
  @Get()
  list(@CurrentAuth() auth: AuthContext) {
    return this.domains.list(auth.tenantId!);
  }
}
