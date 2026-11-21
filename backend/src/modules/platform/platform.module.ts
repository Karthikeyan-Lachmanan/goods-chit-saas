import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { DomainsModule } from '../domains/domains.module';
import { PlatformController } from './platform.controller';
import { PlatformTenantsService } from './platform-tenants.service';

@Module({
  imports: [AuthorizationModule, DomainsModule],
  controllers: [PlatformController],
  providers: [PlatformTenantsService],
})
export class PlatformModule {}
