import { Module } from '@nestjs/common';
import { PublicTenantController, TenantSettingsController } from './tenant-settings.controller';
import { TenantBrandingService } from './tenant-branding.service';
import { TenantSettingsService } from './tenant-settings.service';

@Module({
  controllers: [TenantSettingsController, PublicTenantController],
  providers: [TenantSettingsService, TenantBrandingService],
  exports: [TenantSettingsService, TenantBrandingService],
})
export class TenantSettingsModule {}
