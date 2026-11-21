import { Module } from '@nestjs/common';
import { MembershipService } from './membership.service';
import { RoleProvisioningService } from './role-provisioning.service';
import { StaffController } from './staff.controller';
import { StaffService } from './staff.service';

@Module({
  controllers: [StaffController],
  providers: [MembershipService, RoleProvisioningService, StaffService],
  exports: [MembershipService, RoleProvisioningService],
})
export class AuthorizationModule {}
