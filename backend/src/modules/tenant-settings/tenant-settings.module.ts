import { Module } from '@nestjs/common';
import { PublicTenantController, PublicTenantLogoController, TenantSettingsController } from './tenant-settings.controller';
import { TenantLogoService } from './tenant-logo.service';
import { TenantPaymentQrService } from './tenant-payment-qr.service';
import { TenantBrandingService } from './tenant-branding.service';
import { TenantSettingsService } from './tenant-settings.service';

@Module({
  controllers: [TenantSettingsController, PublicTenantController, PublicTenantLogoController],
  providers: [TenantSettingsService, TenantBrandingService, TenantLogoService, TenantPaymentQrService],
  exports: [TenantSettingsService, TenantBrandingService, TenantLogoService],
})
export class TenantSettingsModule {}
