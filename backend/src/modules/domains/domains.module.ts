import { Module } from '@nestjs/common';
import { DNS_TXT_RESOLVER, DomainService, systemTxtResolver } from './domain.service';
import { TenantDomainsController } from './tenant-domains.controller';

@Module({
  controllers: [TenantDomainsController],
  providers: [DomainService, { provide: DNS_TXT_RESOLVER, useValue: systemTxtResolver }],
  exports: [DomainService],
})
export class DomainsModule {}
