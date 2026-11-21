import { Module } from '@nestjs/common';
import { TenantSettingsModule } from '../tenant-settings/tenant-settings.module';
import { CustomerVerificationService } from './customer-verification.service';

@Module({
  imports: [TenantSettingsModule],
  providers: [CustomerVerificationService],
  exports: [CustomerVerificationService],
})
export class CustomerVerificationModule {}
