import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ClientIp, CurrentAuth, RequirePermissions } from '../../common/decorators/access.decorators';
import type { AuthContext } from '../../common/types/request-context';
import { CreateRoleDto, CreateStaffDto, SetRolePermissionsDto, UpdateStaffDto } from './dto/staff.dto';
import { StaffService } from './staff.service';

@ApiTags('tenant staff & roles')
@ApiBearerAuth()
@Controller('tenant')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @RequirePermissions('staff.view')
  @Get('permissions')
  permissions() {
    return this.staff.listPermissions();
  }

  @RequirePermissions('staff.view')
  @Get('roles')
  roles(@CurrentAuth() auth: AuthContext) {
    return this.staff.listRoles(auth.tenantId!);
  }

  @RequirePermissions('staff.manage')
  @Post('roles')
  createRole(@CurrentAuth() auth: AuthContext, @Body() dto: CreateRoleDto, @ClientIp() ip: string | null) {
    return this.staff.createRole(auth, dto, ip);
  }

  @RequirePermissions('staff.manage')
  @Put('roles/:id/permissions')
  setPermissions(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetRolePermissionsDto,
    @ClientIp() ip: string | null,
  ) {
    return this.staff.setRolePermissions(auth, id, dto, ip);
  }

  @RequirePermissions('staff.view')
  @Get('staff')
  list(@CurrentAuth() auth: AuthContext) {
    return this.staff.listStaff(auth.tenantId!);
  }

  @RequirePermissions('staff.manage')
  @Post('staff')
  add(@CurrentAuth() auth: AuthContext, @Body() dto: CreateStaffDto, @ClientIp() ip: string | null) {
    return this.staff.addStaff(auth, dto, ip);
  }

  @RequirePermissions('staff.manage')
  @Patch('staff/:id')
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStaffDto,
    @ClientIp() ip: string | null,
  ) {
    return this.staff.updateStaff(auth, id, dto, ip);
  }
}
