import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ClientIp, CurrentAuth, CurrentTenant, RequirePermissions, TenantPublic } from '../../common/decorators/access.decorators';
import type { AuthContext, ResolvedTenant } from '../../common/types/request-context';
import { PrismaService } from '../../database/prisma.service';
import { CreatePlanDto, CreateVersionDto, ListPlansQuery, PlanTermsDto, PreviewScheduleDto, SetPlanStatusDto, UpdatePlanBasicsDto, UpdateVersionDto } from './dto/plan.dto';
import { GoodsPlansService } from './goods-plans.service';

@ApiTags('chit plans')
@ApiBearerAuth()
@Controller('goods-plans')
export class GoodsPlansController {
  constructor(
    private readonly plans: GoodsPlansService,
    private readonly prisma: PrismaService,
  ) {}

  @RequirePermissions('plan.view')
  @Get()
  list(@CurrentAuth() auth: AuthContext, @Query() q: ListPlansQuery) {
    return this.plans.list(auth.tenantId!, q);
  }

  /** Master terms & conditions shared by all plans (declared before ':id' routes). */
  @RequirePermissions('plan.view')
  @Get('master-terms')
  masterTerms(@CurrentAuth() auth: AuthContext) {
    return this.plans.getMasterTerms(auth.tenantId!);
  }

  @RequirePermissions('plan.update')
  @Put('master-terms')
  setMasterTerms(@CurrentAuth() auth: AuthContext, @Body() dto: PlanTermsDto, @ClientIp() ip: string | null) {
    return this.plans.setMasterTerms(auth, dto, ip);
  }

  /** Live schedule preview + validation for the builder. Stores nothing. */
  @RequirePermissions('plan.view')
  @Post('preview-schedule')
  @HttpCode(200)
  async preview(@CurrentAuth() auth: AuthContext, @Body() dto: PreviewScheduleDto) {
    const anchor = dto.anchorDate ?? (await this.prisma.withTenant(auth.tenantId!, (tx) => this.plans.today(tx, auth.tenantId!)));
    return this.plans.preview(dto.config, anchor);
  }

  @RequirePermissions('plan.create')
  @Post()
  create(@CurrentAuth() auth: AuthContext, @Body() dto: CreatePlanDto, @ClientIp() ip: string | null) {
    return this.plans.create(auth, dto, ip);
  }

  @RequirePermissions('plan.view')
  @Get(':id')
  get(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.plans.get(auth.tenantId!, id);
  }

  @RequirePermissions('plan.update')
  @Patch(':id')
  update(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePlanBasicsDto, @ClientIp() ip: string | null) {
    return this.plans.updateBasics(auth, id, dto, ip);
  }

  @RequirePermissions('plan.update')
  @Patch(':id/status')
  setStatus(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetPlanStatusDto, @ClientIp() ip: string | null) {
    return this.plans.setStatus(auth, id, dto, ip);
  }

  /** Permanently deletes a plan nobody has joined (409 plan_has_subscriptions otherwise). */
  @RequirePermissions('plan.update')
  @Delete(':id')
  remove(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @ClientIp() ip: string | null) {
    return this.plans.remove(auth, id, ip);
  }

  @RequirePermissions('plan.view')
  @Get(':id/versions')
  async versions(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return (await this.plans.get(auth.tenantId!, id)).versions;
  }

  /** New draft version (copy of the latest, or the supplied config). */
  @RequirePermissions('plan.update')
  @Post(':id/versions')
  createVersion(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateVersionDto, @ClientIp() ip: string | null) {
    return this.plans.createDraft(auth, id, dto.config, ip);
  }

  @RequirePermissions('plan.update')
  @Put(':id/versions/:versionId')
  updateVersion(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @Body() dto: UpdateVersionDto,
    @ClientIp() ip: string | null,
  ) {
    return this.plans.updateDraft(auth, id, versionId, dto.config, ip);
  }

  @RequirePermissions('plan.update')
  @Delete(':id/versions/:versionId')
  discard(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string, @ClientIp() ip: string | null) {
    return this.plans.discardDraft(auth, id, versionId, ip);
  }

  @RequirePermissions('plan.update')
  @Post(':id/publish')
  @HttpCode(200)
  publish(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @ClientIp() ip: string | null) {
    return this.plans.publish(auth, id, ip);
  }
}

/** Plans open for enrollment on this business's portal (spec 18.4). */
@ApiTags('public')
@Controller('public/tenant/goods-plans')
export class PublicGoodsPlansController {
  constructor(private readonly plans: GoodsPlansService) {}

  @TenantPublic()
  @Get()
  list(@CurrentTenant() tenant: ResolvedTenant) {
    return this.plans.publicList(tenant.id);
  }

  @TenantPublic()
  @Get(':id')
  get(@CurrentTenant() tenant: ResolvedTenant, @Param('id', ParseUUIDPipe) id: string) {
    return this.plans.publicGet(tenant.id, id);
  }
}
