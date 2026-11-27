import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthContext } from '../../common/types/request-context';
import { fromDbDate, IsoDate, toDbDate, todayIn } from '../../common/utils/dates';
import { PrismaService, Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { CreatePlanDto, ListPlansQuery, PlanConfigDto, SetPlanStatusDto, UpdatePlanBasicsDto } from './dto/plan.dto';
import { BonusType, evaluatePlan, PlanConfig, PlanEvaluation, PlanTerms } from './plan-engine';

/** Issues that make a configuration impossible to store (as opposed to "not ready to publish"). */
const STRUCTURAL = new Set([
  'count_invalid', 'count_mismatch', 'start_date_required', 'amount_invalid', 'due_date_invalid', 'offset_invalid',
  'default_amount_invalid', 'total_invalid', 'duration_invalid', 'bonus_invalid',
]);

export const VERSION_INCLUDE = {
  rules: { orderBy: { installmentNumber: 'asc' } },
  items: { orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.PlanVersionInclude;

export type VersionWithChildren = Prisma.PlanVersionGetPayload<{ include: typeof VERSION_INCLUDE }>;

const dec = (d: Prisma.Decimal | null | undefined, dp = 2) => (d == null ? null : d.toFixed(dp));
const isoOrNull = (d: Date | null) => (d ? fromDbDate(d) : null);

/** Rebuilds the engine config from a stored version (rules + items are authoritative). */
export function versionToConfig(v: VersionWithChildren): PlanConfig {
  const benefit = (v.maturityBenefitConfig ?? {}) as { description?: string; value?: string | null; bonusType?: BonusType | null; bonusValue?: string | null };
  return {
    totalValue: v.totalValue.toFixed(2),
    durationValue: v.durationValue,
    durationUnit: v.durationUnit,
    installmentFrequency: v.installmentFrequency,
    installmentCount: v.installmentCount,
    defaultInstallmentAmount: v.defaultInstallmentAmount.toFixed(2),
    scheduleType: v.scheduleType,
    startDate: isoOrNull(v.startDate),
    installments: v.rules.map((r) => ({
      amount: r.amount.toFixed(2),
      dueDate: v.scheduleType === 'FIXED_DATES' && v.installmentFrequency === 'CUSTOM' ? isoOrNull(r.dueDate) : null,
      offsetDays: v.scheduleType === 'FROM_ENROLLMENT' && v.installmentFrequency === 'CUSTOM' ? r.dueDateOffset : null,
    })),
    enrollmentStartDate: isoOrNull(v.enrollmentStartDate),
    enrollmentDeadline: isoOrNull(v.enrollmentDeadline),
    gracePeriodDays: v.gracePeriodDays,
    lateFeeType: v.lateFeeType,
    lateFeeValue: v.lateFeeType === 'NONE' ? null : v.lateFeeValue.toFixed(2),
    lateFeeFrequency: v.lateFeeType === 'NONE' ? null : v.lateFeeFrequency,
    lateFeeMaxAmount: dec(v.lateFeeMaxAmount),
    allowPartialPayment: v.allowPartialPayment,
    allowAdvancePayment: v.allowAdvancePayment,
    maturityBenefitType: v.maturityBenefitType,
    maturityBenefitDescription: benefit.description ?? '',
    maturityBenefitValue: benefit.value ?? null,
    items: v.items.map((i) => ({
      name: i.productNameSnapshot,
      quantity: i.quantity.toFixed(3).replace(/\.?0+$/, ''),
      unit: i.unit,
      unitValue: dec(i.unitValueSnapshot),
      productId: i.productId,
    })),
    bonusType: benefit.bonusType ?? 'NONE',
    bonusValue: benefit.bonusType && benefit.bonusType !== 'NONE' ? (benefit.bonusValue ?? null) : null,
    termsAndConditions: normalizeTerms(v.termsAndConditions),
  };
}

/** Stored terms -> { en, ta } with only non-empty lines. */
export function normalizeTerms(raw: unknown): PlanTerms {
  const t = (raw ?? {}) as Partial<Record<keyof PlanTerms, unknown>>;
  const clean = (x: unknown) => (Array.isArray(x) ? x.filter((l): l is string => typeof l === 'string' && l.trim() !== '').map((l) => l.trim()) : []);
  return { en: clean(t.en), ta: clean(t.ta) };
}

export function presentVersion(v: VersionWithChildren, anchor: IsoDate) {
  const config = versionToConfig(v);
  return {
    id: v.id,
    versionNumber: v.versionNumber,
    status: v.status,
    publishedAt: v.publishedAt,
    createdAt: v.createdAt,
    updatedAt: v.updatedAt,
    config,
    evaluation: evaluatePlan(config, anchor),
  };
}

/** Is enrollment open on `today` for this version? */
export function enrollmentOpen(v: { enrollmentStartDate: Date | null; enrollmentDeadline: Date | null }, today: IsoDate) {
  const start = isoOrNull(v.enrollmentStartDate);
  const end = isoOrNull(v.enrollmentDeadline);
  return (!start || start <= today) && (!end || today <= end);
}

/** Chit plan builder: plans, immutable versions, preview and publishing (spec 6). */
@Injectable()
export class GoodsPlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async today(tx: Tx, tenantId: string): Promise<IsoDate> {
    const s = await tx.tenantSettings.findUnique({ where: { tenantId }, select: { timezone: true } });
    return todayIn(s?.timezone ?? 'Asia/Kolkata');
  }

  /**
   * The business's master terms & conditions: one set, reused by every plan.
   * They follow the most recently saved plan that has terms; until any are stored,
   * the latest plan version with terms stands in.
   */
  async getMasterTerms(tenantId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const s = await tx.tenantSettings.findUnique({ where: { tenantId }, select: { settingsJson: true } });
      if (!s) throw new NotFoundException('Tenant settings not found');
      const stored = normalizeTerms(((s.settingsJson ?? {}) as Record<string, unknown>).masterTerms);
      if (stored.en.length || stored.ta.length) return stored;
      const versions = await tx.planVersion.findMany({ orderBy: { updatedAt: 'desc' }, take: 50, select: { termsAndConditions: true } });
      for (const v of versions) {
        const t = normalizeTerms(v.termsAndConditions);
        if (t.en.length || t.ta.length) return t;
      }
      return stored;
    });
  }

  /** A plan saved with terms makes them the master terms (the previously added plan's terms carry over to the next). */
  private async rememberMasterTerms(tx: Tx, tenantId: string, raw: unknown) {
    const terms = normalizeTerms(raw);
    if (!terms.en.length && !terms.ta.length) return;
    const s = await tx.tenantSettings.findUnique({ where: { tenantId }, select: { settingsJson: true } });
    if (!s) return;
    const json = (s.settingsJson ?? {}) as Record<string, unknown>;
    if (JSON.stringify(normalizeTerms(json.masterTerms)) === JSON.stringify(terms)) return;
    await tx.tenantSettings.update({ where: { tenantId }, data: { settingsJson: { ...json, masterTerms: terms } as unknown as Prisma.InputJsonValue } });
  }

  async setMasterTerms(auth: AuthContext, terms: PlanTerms, ip: string | null) {
    const tenantId = auth.tenantId!;
    const next = normalizeTerms(terms);
    return this.prisma.withTenant(tenantId, async (tx) => {
      const s = await tx.tenantSettings.findUnique({ where: { tenantId }, select: { settingsJson: true } });
      if (!s) throw new NotFoundException('Tenant settings not found');
      const json = (s.settingsJson ?? {}) as Record<string, unknown>;
      const before = normalizeTerms(json.masterTerms);
      await tx.tenantSettings.update({ where: { tenantId }, data: { settingsJson: { ...json, masterTerms: next } as unknown as Prisma.InputJsonValue } });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'plan.master_terms.update', entityType: 'tenant_settings', entityId: tenantId,
        oldValues: before, newValues: next, ipAddress: ip,
      });
      return next;
    });
  }

  preview(config: PlanConfigDto, anchor: IsoDate): PlanEvaluation {
    return evaluatePlan(config, anchor);
  }

  list(tenantId: string, q: ListPlansQuery) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const where: Prisma.GoodsPlanWhereInput = {
        ...(q.status ? { status: q.status } : { status: { not: 'ARCHIVED' } }),
        ...(q.search ? { OR: [{ planName: { contains: q.search, mode: 'insensitive' } }, { category: { contains: q.search, mode: 'insensitive' } }] } : {}),
      };
      const [plans, counts] = await Promise.all([
        tx.goodsPlan.findMany({
          where,
          orderBy: { updatedAt: 'desc' },
          include: {
            publishedVersion: { include: VERSION_INCLUDE },
            versions: { where: { status: 'DRAFT' }, select: { id: true, versionNumber: true } },
          },
        }),
        tx.subscription.groupBy({ by: ['planId', 'status'], _count: { _all: true } }),
      ]);
      const today = await this.today(tx, tenantId);
      return byPrice(plans).map((p) => {
        const subs = counts.filter((c) => c.planId === p.id);
        const total = subs.reduce((n, c) => n + c._count._all, 0);
        return {
          id: p.id,
          planName: p.planName,
          description: p.description,
          category: p.category,
          status: p.status,
          updatedAt: p.updatedAt,
          draftVersion: p.versions[0] ?? null,
          published: p.publishedVersion ? summary(p.publishedVersion, today) : null,
          subscriptions: {
            total,
            active: subs.filter((c) => c.status === 'ACTIVE').reduce((n, c) => n + c._count._all, 0),
            pending: subs.filter((c) => c.status === 'PENDING_APPROVAL').reduce((n, c) => n + c._count._all, 0),
            byStatus: Object.fromEntries(subs.map((c) => [c.status, c._count._all])),
          },
          /** A plan can be deleted outright only while nobody has joined it. */
          canDelete: total === 0,
        };
      });
    });
  }

  get(tenantId: string, id: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const p = await tx.goodsPlan.findUnique({
        where: { id },
        include: { versions: { orderBy: { versionNumber: 'desc' }, include: VERSION_INCLUDE } },
      });
      if (!p) throw new NotFoundException('Plan not found');
      const today = await this.today(tx, tenantId);
      const [subCounts, statusCounts] = await Promise.all([
        tx.subscription.groupBy({ by: ['planVersionId'], where: { planId: id }, _count: { _all: true } }),
        tx.subscription.groupBy({ by: ['status'], where: { planId: id }, _count: { _all: true } }),
      ]);
      const subTotal = statusCounts.reduce((n, c) => n + c._count._all, 0);
      const published = p.versions.find((v) => v.id === p.publishedVersionId);
      const draft = p.versions.find((v) => v.status === 'DRAFT');
      return {
        id: p.id,
        planName: p.planName,
        description: p.description,
        category: p.category,
        status: p.status,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        today,
        subscriptions: {
          total: subTotal,
          active: statusCounts.find((c) => c.status === 'ACTIVE')?._count._all ?? 0,
          pending: statusCounts.find((c) => c.status === 'PENDING_APPROVAL')?._count._all ?? 0,
          byStatus: Object.fromEntries(statusCounts.map((c) => [c.status, c._count._all])),
        },
        canDelete: subTotal === 0,
        published: published ? presentVersion(published, today) : null,
        draft: draft ? presentVersion(draft, today) : null,
        versions: p.versions.map((v) => ({
          id: v.id,
          versionNumber: v.versionNumber,
          status: v.status,
          publishedAt: v.publishedAt,
          createdAt: v.createdAt,
          totalValue: v.totalValue.toFixed(2),
          installmentCount: v.installmentCount,
          subscriptions: subCounts.find((c) => c.planVersionId === v.id)?._count._all ?? 0,
        })),
      };
    });
  }

  create(auth: AuthContext, dto: CreatePlanDto, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const today = await this.today(tx, tenantId);
      const evaluation = this.assertStorable(dto.config, today);
      const plan = await tx.goodsPlan.create({
        data: { tenantId, planName: dto.planName, description: dto.description || null, category: dto.category || null, createdBy: auth.userId },
      });
      const version = await this.writeVersion(tx, tenantId, plan.id, 1, dto.config, evaluation, auth.userId);
      await this.rememberMasterTerms(tx, tenantId, dto.config.termsAndConditions);
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'plan.create', entityType: 'goods_plan', entityId: plan.id,
        newValues: { planName: plan.planName, versionId: version.id }, ipAddress: ip,
      });
      return { id: plan.id, draftVersionId: version.id, evaluation };
    });
  }

  updateBasics(auth: AuthContext, id: string, dto: UpdatePlanBasicsDto, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const before = await tx.goodsPlan.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Plan not found');
      const after = await tx.goodsPlan.update({ where: { id }, data: { planName: dto.planName, description: dto.description, category: dto.category } });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'plan.update', entityType: 'goods_plan', entityId: id,
        oldValues: { planName: before.planName, description: before.description, category: before.category },
        newValues: { planName: after.planName, description: after.description, category: after.category }, ipAddress: ip,
      });
      return { id };
    });
  }

  /** Starts a new draft version, copied from the latest version (edits never touch published terms). */
  createDraft(auth: AuthContext, planId: string, config: PlanConfigDto | undefined, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const plan = await tx.goodsPlan.findUnique({ where: { id: planId }, include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1, include: VERSION_INCLUDE } } });
      if (!plan) throw new NotFoundException('Plan not found');
      if (plan.status === 'ARCHIVED') throw new BadRequestException('Archived plans cannot be edited');
      const latest = plan.versions[0];
      if (latest?.status === 'DRAFT') throw new ConflictException({ message: 'This plan already has a draft version. Edit that draft instead.', code: 'draft_exists' });
      const source = config ?? (latest ? versionToConfig(latest) : undefined);
      if (!source) throw new BadRequestException('A configuration is required');
      const today = await this.today(tx, tenantId);
      const evaluation = this.assertStorable(source, today);
      const v = await this.writeVersion(tx, tenantId, planId, (latest?.versionNumber ?? 0) + 1, source, evaluation, auth.userId);
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'plan.version.create', entityType: 'plan_version', entityId: v.id,
        newValues: { planId, versionNumber: v.versionNumber, copiedFrom: latest?.versionNumber ?? null }, ipAddress: ip,
      });
      return presentVersion(await tx.planVersion.findUniqueOrThrow({ where: { id: v.id }, include: VERSION_INCLUDE }), today);
    });
  }

  updateDraft(auth: AuthContext, planId: string, versionId: string, config: PlanConfigDto, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const v = await tx.planVersion.findFirst({ where: { id: versionId, planId } });
      if (!v) throw new NotFoundException('Plan version not found');
      if (v.status !== 'DRAFT') throw new ConflictException({ message: 'Published versions cannot be changed. Create a new version.', code: 'version_immutable' });
      const today = await this.today(tx, tenantId);
      const evaluation = this.assertStorable(config, today);
      await tx.planInstallmentRule.deleteMany({ where: { planVersionId: versionId } });
      await tx.planItem.deleteMany({ where: { planVersionId: versionId } });
      await tx.planVersion.update({ where: { id: versionId }, data: versionScalars(config) });
      await this.writeChildren(tx, tenantId, versionId, config, evaluation);
      await tx.goodsPlan.update({ where: { id: planId }, data: { updatedAt: new Date() } });
      await this.rememberMasterTerms(tx, tenantId, config.termsAndConditions);
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'plan.version.update', entityType: 'plan_version', entityId: versionId,
        newValues: { versionNumber: v.versionNumber, totalValue: config.totalValue, installmentCount: config.installmentCount }, ipAddress: ip,
      });
      return presentVersion(await tx.planVersion.findUniqueOrThrow({ where: { id: versionId }, include: VERSION_INCLUDE }), today);
    });
  }

  discardDraft(auth: AuthContext, planId: string, versionId: string, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const v = await tx.planVersion.findFirst({ where: { id: versionId, planId } });
      if (!v) throw new NotFoundException('Plan version not found');
      if (v.status !== 'DRAFT') throw new ConflictException({ message: 'Only draft versions can be discarded.', code: 'version_immutable' });
      const others = await tx.planVersion.count({ where: { planId, id: { not: versionId } } });
      if (others === 0) throw new BadRequestException('This is the only version of the plan. Archive the plan instead.');
      await tx.planVersion.delete({ where: { id: versionId } });
      await this.audit.tenant(tx, tenantId, { actorId: auth.userId, action: 'plan.version.discard', entityType: 'plan_version', entityId: versionId, oldValues: { versionNumber: v.versionNumber }, ipAddress: ip });
      return { discarded: true };
    });
  }

  /**
   * Publishes the draft: validated by the same engine as the preview, frozen by
   * the database, and becomes the version for new subscriptions. The previously
   * published version is retired (existing subscriptions keep their terms).
   */
  publish(auth: AuthContext, planId: string, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const plan = await tx.goodsPlan.findUnique({ where: { id: planId } });
      if (!plan) throw new NotFoundException('Plan not found');
      if (plan.status === 'ARCHIVED') throw new BadRequestException('Archived plans cannot be published');
      const draft = await tx.planVersion.findFirst({ where: { planId, status: 'DRAFT' }, include: VERSION_INCLUDE });
      if (!draft) throw new BadRequestException({ message: 'There is no draft version to publish.', code: 'no_draft' });
      const today = await this.today(tx, tenantId);
      const evaluation = evaluatePlan(versionToConfig(draft), today);
      if (!evaluation.valid) {
        throw new BadRequestException({ message: 'Fix the highlighted problems before publishing.', code: 'plan_invalid', details: { issues: evaluation.issues } });
      }
      if (plan.publishedVersionId) {
        await tx.planVersion.update({ where: { id: plan.publishedVersionId }, data: { status: 'RETIRED' } });
      }
      await tx.planVersion.update({ where: { id: draft.id }, data: { status: 'PUBLISHED', publishedAt: new Date(), publishedBy: auth.userId } });
      await tx.goodsPlan.update({
        where: { id: planId },
        data: { publishedVersionId: draft.id, status: plan.status === 'DRAFT' ? 'ACTIVE' : plan.status },
      });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'plan.publish', entityType: 'plan_version', entityId: draft.id,
        oldValues: { publishedVersionId: plan.publishedVersionId }, newValues: { publishedVersionId: draft.id, versionNumber: draft.versionNumber }, ipAddress: ip,
      });
      return { planId, publishedVersionId: draft.id, versionNumber: draft.versionNumber };
    });
  }

  setStatus(auth: AuthContext, planId: string, dto: SetPlanStatusDto, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const plan = await tx.goodsPlan.findUnique({ where: { id: planId } });
      if (!plan) throw new NotFoundException('Plan not found');
      if (dto.status === 'ACTIVE' && !plan.publishedVersionId) throw new BadRequestException('Publish the plan before opening it for enrollment');
      await tx.goodsPlan.update({ where: { id: planId }, data: { status: dto.status } });
      await this.audit.tenant(tx, tenantId, { actorId: auth.userId, action: 'plan.status', entityType: 'goods_plan', entityId: planId, oldValues: { status: plan.status }, newValues: { status: dto.status }, ipAddress: ip });
      return { id: planId, status: dto.status };
    });
  }

  /**
   * Permanently deletes a plan and all its versions - only while no customer has
   * ever joined it (any subscription, in any status, keeps the plan; archive it instead).
   * The database enforces the same rule (guard_plan_version_delete).
   */
  remove(auth: AuthContext, planId: string, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const plan = await tx.goodsPlan.findUnique({ where: { id: planId }, include: { versions: { select: { versionNumber: true, status: true } } } });
      if (!plan) throw new NotFoundException('Plan not found');
      const subscriptions = await tx.subscription.count({ where: { planId } });
      if (subscriptions > 0) {
        throw new ConflictException({
          message: `${subscriptions} customer subscription${subscriptions === 1 ? '' : 's'} use${subscriptions === 1 ? 's' : ''} this plan, so it cannot be deleted. Pause or archive it instead.`,
          code: 'plan_has_subscriptions',
          details: { subscriptions },
        });
      }
      await tx.$executeRaw`SELECT set_config('app.deleting_plan_id', ${planId}, true)`;
      await tx.goodsPlan.update({ where: { id: planId }, data: { publishedVersionId: null } });
      await tx.planVersion.deleteMany({ where: { planId } });
      await tx.goodsPlan.delete({ where: { id: planId } });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'plan.delete', entityType: 'goods_plan', entityId: planId,
        oldValues: { planName: plan.planName, status: plan.status, versions: plan.versions.map((v) => `v${v.versionNumber} ${v.status}`) }, ipAddress: ip,
      });
      return { deleted: true };
    });
  }

  // ---------------------------------------------------------------- public catalogue

  /** Plans a customer can join today. */
  publicList(tenantId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const today = await this.today(tx, tenantId);
      const plans = await tx.goodsPlan.findMany({
        where: { status: 'ACTIVE', publishedVersionId: { not: null } },
        orderBy: { createdAt: 'asc' },
        include: { publishedVersion: { include: VERSION_INCLUDE } },
      });
      return byPrice(plans)
        .filter((p) => p.publishedVersion && enrollmentOpen(p.publishedVersion, today))
        .map((p) => ({ id: p.id, planName: p.planName, description: p.description, category: p.category, ...summary(p.publishedVersion!, today) }));
    });
  }

  publicGet(tenantId: string, planId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const today = await this.today(tx, tenantId);
      const p = await tx.goodsPlan.findUnique({ where: { id: planId }, include: { publishedVersion: { include: VERSION_INCLUDE } } });
      if (!p || p.status !== 'ACTIVE' || !p.publishedVersion) throw new NotFoundException('Plan not available');
      const v = presentVersion(p.publishedVersion, today);
      return {
        id: p.id,
        planName: p.planName,
        description: p.description,
        category: p.category,
        today,
        enrollmentOpen: enrollmentOpen(p.publishedVersion, today),
        versionId: v.id,
        versionNumber: v.versionNumber,
        config: v.config,
        schedule: v.evaluation.schedule,
        firstDueDate: v.evaluation.firstDueDate,
        maturityDate: v.evaluation.maturityDate,
        goodsValue: v.evaluation.goodsValue,
        bonusAmount: v.evaluation.bonusAmount,
        maturityValue: v.evaluation.maturityValue,
      };
    });
  }

  // ---------------------------------------------------------------- internals

  private assertStorable(config: PlanConfig, today: IsoDate): PlanEvaluation {
    const evaluation = evaluatePlan(config, today);
    const blocking = evaluation.issues.filter((i) => i.level === 'error' && STRUCTURAL.has(i.code));
    if (blocking.length) {
      throw new BadRequestException({ message: blocking[0]!.message, code: 'plan_incomplete', details: { issues: evaluation.issues } });
    }
    return evaluation;
  }

  private async writeVersion(tx: Tx, tenantId: string, planId: string, versionNumber: number, config: PlanConfig, evaluation: PlanEvaluation, userId: string) {
    const v = await tx.planVersion.create({
      data: { tenantId, planId, versionNumber, createdBy: userId, ...versionScalars(config) },
    });
    await this.writeChildren(tx, tenantId, v.id, config, evaluation);
    return v;
  }

  private async writeChildren(tx: Tx, tenantId: string, versionId: string, config: PlanConfig, evaluation: PlanEvaluation) {
    await tx.planInstallmentRule.createMany({
      data: evaluation.schedule.map((r) => ({
        tenantId,
        planVersionId: versionId,
        installmentNumber: r.installmentNumber,
        amount: r.amount,
        ...('dueDate' in r.rule ? { dueDate: toDbDate(r.rule.dueDate) } : { dueDateRule: r.rule.unit, dueDateOffset: r.rule.offset }),
      })),
    });
    if (config.items.length) {
      await tx.planItem.createMany({
        data: config.items.map((it, i) => ({
          tenantId,
          planVersionId: versionId,
          productId: it.productId ?? null,
          productNameSnapshot: it.name,
          quantity: it.quantity,
          unit: it.unit,
          unitValueSnapshot: it.unitValue || null,
          sortOrder: i,
        })),
      });
    }
  }
}

function versionScalars(c: PlanConfig) {
  return {
    totalValue: c.totalValue,
    durationValue: c.durationValue,
    durationUnit: c.durationUnit,
    installmentFrequency: c.installmentFrequency,
    installmentCount: c.installmentCount,
    defaultInstallmentAmount: c.defaultInstallmentAmount,
    scheduleType: c.scheduleType,
    startDate: c.scheduleType === 'FIXED_DATES' && c.startDate ? toDbDate(c.startDate) : null,
    enrollmentStartDate: c.enrollmentStartDate ? toDbDate(c.enrollmentStartDate) : null,
    enrollmentDeadline: c.enrollmentDeadline ? toDbDate(c.enrollmentDeadline) : null,
    gracePeriodDays: c.gracePeriodDays,
    lateFeeType: c.lateFeeType,
    lateFeeValue: c.lateFeeType === 'NONE' ? '0' : (c.lateFeeValue ?? '0'),
    lateFeeFrequency: c.lateFeeType === 'NONE' ? 'ONE_TIME' : (c.lateFeeFrequency ?? 'ONE_TIME'),
    lateFeeMaxAmount: c.lateFeeType === 'NONE' || !c.lateFeeMaxAmount ? null : c.lateFeeMaxAmount,
    allowPartialPayment: c.allowPartialPayment,
    allowAdvancePayment: c.allowAdvancePayment,
    maturityBenefitType: c.maturityBenefitType,
    termsAndConditions: normalizeTerms(c.termsAndConditions) as unknown as Prisma.InputJsonValue,
    maturityBenefitConfig: {
      description: c.maturityBenefitDescription,
      value: c.maturityBenefitValue || null,
      bonusType: c.bonusType ?? 'NONE',
      bonusValue: c.bonusType && c.bonusType !== 'NONE' ? (c.bonusValue || null) : null,
    },
  } satisfies Partial<Prisma.PlanVersionUncheckedCreateInput>;
}

/** Card-level summary of a published version. */
/** Cheapest plan first (monthly EMI, then total value, then name). Unpublished drafts go last. */
function byPrice<T extends { planName: string; publishedVersion: VersionWithChildren | null }>(plans: T[]): T[] {
  const key = (p: T) => {
    if (!p.publishedVersion) return [Infinity, Infinity];
    const c = versionToConfig(p.publishedVersion);
    return [Number(c.defaultInstallmentAmount), Number(c.totalValue)];
  };
  const keyed = plans.map((p) => ({ p, k: key(p) }));
  keyed.sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.p.planName.localeCompare(b.p.planName));
  return keyed.map((x) => x.p);
}

function summary(v: VersionWithChildren, today: IsoDate) {
  const config = versionToConfig(v);
  const ev = evaluatePlan(config, today);
  return {
    versionId: v.id,
    versionNumber: v.versionNumber,
    totalValue: config.totalValue,
    durationValue: v.durationValue,
    durationUnit: v.durationUnit,
    installmentFrequency: v.installmentFrequency,
    installmentCount: v.installmentCount,
    defaultInstallmentAmount: config.defaultInstallmentAmount,
    scheduleType: v.scheduleType,
    firstDueDate: ev.firstDueDate,
    maturityDate: ev.maturityDate,
    enrollmentDeadline: isoOrNull(v.enrollmentDeadline),
    enrollmentOpen: enrollmentOpen(v, today),
    maturityBenefitType: v.maturityBenefitType,
    maturityBenefitDescription: config.maturityBenefitDescription,
    goodsValue: ev.goodsValue,
    bonusType: config.bonusType ?? 'NONE',
    bonusValue: config.bonusValue ?? null,
    bonusAmount: ev.bonusAmount,
    maturityValue: ev.maturityValue,
    items: config.items,
    /** Shown next to the plan on the public plan list, before the customer chooses it. */
    termsAndConditions: config.termsAndConditions,
  };
}
