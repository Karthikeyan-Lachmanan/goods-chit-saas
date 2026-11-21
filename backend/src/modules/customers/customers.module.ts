import { Module } from '@nestjs/common';
import { CustomerVerificationModule } from '../customer-verification/customer-verification.module';
import { TenantSettingsModule } from '../tenant-settings/tenant-settings.module';
import { CustomerAuthController } from './customer-auth.controller';
import { CustomerRegistrationService } from './customer-registration.service';
import { CustomerProfileController, CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';

@Module({
  imports: [CustomerVerificationModule, TenantSettingsModule],
  controllers: [CustomerAuthController, CustomersController, CustomerProfileController],
  providers: [CustomerRegistrationService, CustomersService],
  exports: [CustomersService],
})
export class CustomersModule {}
